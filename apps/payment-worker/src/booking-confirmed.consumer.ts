import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Kafka, Consumer } from 'kafkajs';
import { PaymentWorkerService } from './payment-worker.service.js';
import type { BookingConfirmedPayload } from './payment-worker.service.js';

@Injectable()
export class BookingConfirmedConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BookingConfirmedConsumer.name);
  private readonly consumer: Consumer;

  constructor(private readonly paymentWorkerService: PaymentWorkerService) {
    const kafka = new Kafka({
      clientId: 'flash-ticket-notification-consumer',
      brokers: [process.env.KAFKA_BROKER || 'localhost:29092'],
    });
    this.consumer = kafka.consumer({
      groupId: 'notification-service-group',
    });
  }

  async onModuleInit(): Promise<void> {
    await this.consumer.connect();
    await this.consumer.subscribe({
      topic: 'booking.confirmed',
      fromBeginning: true,
    });

    await this.consumer.run({
      eachMessage: async ({ topic, message }) => {
        if (!message.value) {
          return;
        }

        const payload = JSON.parse(
          message.value.toString(),
        ) as BookingConfirmedPayload;
        const eventId = payload.bookingId || payload.eventId;

        await this.paymentWorkerService.processExactlyOnce(
          topic,
          eventId,
          payload,
        );
      },
    });

    this.logger.log('Kafka Consumer listening on topic: booking.confirmed');
  }

  async onModuleDestroy(): Promise<void> {
    await this.consumer.disconnect();
  }
}
