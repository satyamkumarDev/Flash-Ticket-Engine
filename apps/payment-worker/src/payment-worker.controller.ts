import { Controller, Logger } from '@nestjs/common';
import {
  EventPattern,
  KafkaContext,
  Payload,
} from '@nestjs/microservices';
import type { BookingConfirmedPayload } from './payment-worker.service.js';
import { PaymentWorkerService } from './payment-worker.service.js';

@Controller()
export class PaymentWorkerController {
  private readonly logger = new Logger(PaymentWorkerController.name);

  constructor(private readonly paymentWorkerService: PaymentWorkerService) {}

  @EventPattern('booking.confirmed')
  async handleBookingConfirmed(
    @Payload() message: BookingConfirmedPayload,
    ...args: unknown[]
  ) {
    const context = args[0] as KafkaContext | undefined;
    const topic = context?.getTopic();
    const partition = context?.getPartition();
    const offset = context?.getMessage().offset;

    this.logger.log(
      `[Kafka Event Received] Topic: ${topic} | Partition: ${partition} | Offset: ${offset}`,
    );

    await this.paymentWorkerService.processBookingFulfillment(message);
  }
}
