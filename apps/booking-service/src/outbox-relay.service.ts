import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { Kafka, Producer } from 'kafkajs';
import { OutboxEvent } from '@app/common';

@Injectable()
export class OutboxRelayService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxRelayService.name);
  private readonly producer: Producer;
  private isProcessing = false;

  constructor(private readonly dataSource: DataSource) {
    const kafka = new Kafka({
      clientId: 'booking-outbox-relay',
      brokers: [process.env.KAFKA_BROKER || 'localhost:29092'],
    });
    this.producer = kafka.producer();
  }

  async onModuleInit(): Promise<void> {
    await this.producer.connect();
    this.logger.log('Connected Outbox Relay Producer to Kafka');
  }

  async onModuleDestroy(): Promise<void> {
    await this.producer.disconnect();
  }

  @Cron(CronExpression.EVERY_5_SECONDS)
  async relayOutboxEvents(): Promise<void> {
    if (this.isProcessing) {
      return;
    }

    this.isProcessing = true;
    const queryRunner = this.dataSource.createQueryRunner();

    try {
      await queryRunner.connect();
      await queryRunner.startTransaction();

      const pendingEvents = await queryRunner.manager
        .createQueryBuilder(OutboxEvent, 'event')
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .where('event.processed = :processed', { processed: false })
        .orderBy('event.createdAt', 'ASC')
        .limit(50)
        .getMany();

      if (pendingEvents.length === 0) {
        await queryRunner.commitTransaction();
        return;
      }

      for (const event of pendingEvents) {
        try {
          await this.producer.send({
            topic: event.topic,
            messages: [
              {
                key: event.payload.bookingId ?? event.id,
                value: JSON.stringify(event.payload),
              },
            ],
          });

          event.processed = true;
        } catch (error) {
          this.logger.warn(
            `Failed to relay outbox event ${event.id}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
      }

      const processedEvents = pendingEvents.filter(
        (event) => event.processed,
      );
      if (processedEvents.length > 0) {
        await queryRunner.manager.save(processedEvents);
      }

      await queryRunner.commitTransaction();

      if (processedEvents.length > 0) {
        this.logger.log(
          `Relayed ${processedEvents.length} outbox event(s) to Kafka`,
        );
      }
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(
        'Failed to relay outbox events to Kafka',
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      await queryRunner.release();
      this.isProcessing = false;
    }
  }
}
