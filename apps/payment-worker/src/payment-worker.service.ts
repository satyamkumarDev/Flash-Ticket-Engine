import { Injectable, Logger } from '@nestjs/common';

export interface BookingConfirmedPayload {
  bookingId: string;
  userId: string;
  eventId: string;
  seatId: string;
  seatNumber: string;
  amount: string;
  confirmedAt: string;
}

@Injectable()
export class PaymentWorkerService {
  private readonly logger = new Logger(PaymentWorkerService.name);
  // In production, store processed bookingIds in Redis (SET NX) or a processed_events table
  private readonly processedBookings = new Set<string>();

  async processBookingFulfillment(payload: BookingConfirmedPayload): Promise<void> {
    // 1. Idempotent Consumer Check (guards against Kafka at-least-once redelivery)
    if (this.processedBookings.has(payload.bookingId)) {
      this.logger.warn(
        `Duplicate Kafka event ignored for Booking ${payload.bookingId}`,
      );
      return;
    }

    // 2. Simulate downstream fulfillment (QR generation, PDF e-ticket, email/SMS)
    this.logger.log(
      `Generating QR & e-Ticket for Booking ${payload.bookingId} | Seat: ${payload.seatNumber} | Amount: ₹${payload.amount}`,
    );

    await new Promise((resolve) => setTimeout(resolve, 150)); // Simulated I/O

    // 3. Mark as processed
    this.processedBookings.add(payload.bookingId);
    this.logger.log(
      `Ticket successfully dispatched to User ${payload.userId} for Booking ${payload.bookingId}`,
    );
  }
}
