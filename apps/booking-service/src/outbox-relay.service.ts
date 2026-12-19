import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Repository } from 'typeorm';
import { Kafka, Producer } from 'kafkajs';
import { OutboxEvent } from '@app/common';

@Injectable()
export class OutboxRelayService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxRelayService.name);
  private producer: Producer;
  private isProcessing = false;

  constructor(
    @InjectRepository(OutboxEvent)
    private readonly outboxRepo: Repository<OutboxEvent>,
  ) {
    const kafka = new Kafka({
      clientId: 'booking-outbox-relay',
      brokers: ['localhost:29092'],
    });
    this.producer = kafka.producer();
  }

  async onModuleInit() {
    await this.producer.connect();
    this.logger.log('Connected Outbox Relay Producer to Kafka');
  }

  async onModuleDestroy() {
    await this.producer.disconnect();
  }

  @Cron(CronExpression.EVERY_5_SECONDS)
  async relayOutboxEvents() {
    if (this.isProcessing) return; // Prevent overlapping cron runs
    this.isProcessing = true;

    try {
      // Hits your composite index: @Index(['processed', 'createdAt'])
      const pendingEvents = await this.outboxRepo.find({
        where: { processed: false },
        order: { createdAt: 'ASC' },
        take: 50,
      });

      if (pendingEvents.length === 0) return;

      for (const event of pendingEvents) {
        await this.producer.send({
          topic: event.topic,
          messages: [
            {
              key: event.payload.bookingId ?? event.id,
              value: JSON.stringify(event.payload),
            },
          ],
        });

        await this.outboxRepo.update(event.id, { processed: true });
        this.logger.log(`Relayed OutboxEvent ${event.id} to topic [${event.topic}]`);
      }
    } catch (error) {
      this.logger.error('Failed to relay outbox events to Kafka', error);
    } finally {
      this.isProcessing = false;
    }
  }
}
