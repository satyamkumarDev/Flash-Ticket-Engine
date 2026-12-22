import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import {
  Booking,
  BookingStatus,
  OutboxEvent,
  Seat,
  SeatStatus,
  User,
} from '@app/common';
import {
  CreatePaymentIntentDto,
  PaymentWebhookDto,
} from './dto/payment.dto.js';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(private readonly dataSource: DataSource) {}

  async createPaymentIntent(dto: CreatePaymentIntentDto, userId: string) {
    const booking = await this.dataSource
      .getRepository(Booking)
      .findOne({ where: { id: dto.bookingId } });

    if (!booking) {
      throw new NotFoundException(`Booking ${dto.bookingId} not found`);
    }
    if (booking.userId !== userId) {
      throw new BadRequestException(
        'Payment intent can only be created for the authenticated user',
      );
    }
    if (booking.status !== BookingStatus.PENDING) {
      throw new BadRequestException(
        `Cannot create payment intent: booking is already ${booking.status}`,
      );
    }

    const seat = await this.dataSource
      .getRepository(Seat)
      .findOne({ where: { id: booking.seatId } });

    if (
      !seat ||
      seat.status !== SeatStatus.LOCKED ||
      !seat.lockExpiresAt ||
      seat.lockExpiresAt < new Date()
    ) {
      throw new BadRequestException(
        'Seat lock has expired. Please re-select your seat.',
      );
    }

    const bookingAmount = Number(booking.amount);
    if (dto.amount !== bookingAmount) {
      throw new BadRequestException(
        `Payment amount must match the booking amount of ${bookingAmount}`,
      );
    }

    const paymentIntentId = `pi_mock_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    this.logger.log(
      `Created PaymentIntent ${paymentIntentId} for Booking ${booking.id}`,
    );

    return {
      paymentIntentId,
      bookingId: booking.id,
      amount: bookingAmount,
      currency: 'INR',
      expiresAt: seat.lockExpiresAt,
      status: 'requires_payment_method',
    };
  }

  async handleWebhook(dto: PaymentWebhookDto) {
    const existing = await this.dataSource
      .getRepository(Booking)
      .findOne({ where: { idempotencyKey: dto.paymentIntentId } });

    if (existing?.status === BookingStatus.CONFIRMED) {
      this.logger.log(
        `Idempotent webhook hit for ${dto.paymentIntentId} - returning 200 OK`,
      );
      return {
        received: true,
        status: 'ALREADY_CONFIRMED',
        bookingId: existing.id,
      };
    }

    if (dto.event === 'payment.failed') {
      this.logger.warn(
        `Payment failed for booking ${dto.bookingId} (${dto.paymentIntentId})`,
      );
      return { received: true, status: 'PAYMENT_FAILED' };
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const booking = await queryRunner.manager.findOne(Booking, {
        where: { id: dto.bookingId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!booking) {
        throw new NotFoundException('Booking not found');
      }
      if (booking.status === BookingStatus.CONFIRMED) {
        await queryRunner.commitTransaction();
        return {
          received: true,
          status: 'ALREADY_CONFIRMED',
          bookingId: booking.id,
        };
      }
      if (
        booking.status === BookingStatus.EXPIRED ||
        booking.status !== BookingStatus.PENDING
      ) {
        throw new BadRequestException(`Booking is already ${booking.status}`);
      }

      const seat = await queryRunner.manager.findOne(Seat, {
        where: { id: booking.seatId },
        lock: { mode: 'pessimistic_write' },
      });

      if (
        !seat ||
        seat.status !== SeatStatus.LOCKED ||
        !seat.lockExpiresAt ||
        seat.lockExpiresAt < new Date()
      ) {
        throw new BadRequestException(
          'Seat lock has expired or is no longer locked',
        );
      }

      booking.status = BookingStatus.CONFIRMED;
      booking.idempotencyKey = dto.paymentIntentId;
      await queryRunner.manager.save(booking);

      seat.status = SeatStatus.BOOKED;
      seat.lockedByUserId = null;
      seat.lockExpiresAt = null;
      seat.version += 1;
      await queryRunner.manager.save(seat);

      const bookingUser = await queryRunner.manager.findOne(User, {
        where: { id: booking.userId },
      });

      const outboxEvent = queryRunner.manager.create(OutboxEvent, {
        topic: 'booking.confirmed',
        payload: {
          bookingId: booking.id,
          userId: booking.userId,
          eventId: booking.eventId,
          seatId: seat.id,
          seatNumber: seat.seatNumber,
          amount: booking.amount,
          paymentIntentId: dto.paymentIntentId,
          email: bookingUser?.email,
          confirmedAt: new Date().toISOString(),
        },
        processed: false,
      });
      await queryRunner.manager.save(outboxEvent);

      await queryRunner.commitTransaction();
      this.logger.log(
        `Webhook confirmed Booking ${booking.id} via ${dto.paymentIntentId}`,
      );

      return { received: true, status: 'CONFIRMED', bookingId: booking.id };
    } catch (error) {
      await queryRunner.rollbackTransaction();

      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === '23505'
      ) {
        const concurrentBooking = await this.dataSource
          .getRepository(Booking)
          .findOne({ where: { idempotencyKey: dto.paymentIntentId } });

        if (concurrentBooking?.status === BookingStatus.CONFIRMED) {
          return {
            received: true,
            status: 'ALREADY_CONFIRMED',
            bookingId: concurrentBooking.id,
          };
        }
      }

      throw error;
    } finally {
      await queryRunner.release();
    }
  }
}
