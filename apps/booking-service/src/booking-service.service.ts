import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Redis } from 'ioredis';
import {
  Booking,
  BookingStatus,
  OutboxEvent,
  Seat,
  SeatStatus,
} from '@app/common';
import { ConfirmBookingDto } from './dto/confirm-booking.dto.js';

@Injectable()
export class BookingServiceService {
  constructor(
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    private readonly dataSource: DataSource,
    @Inject('REDIS_CLIENT')
    private readonly redis: Redis,
  ) {}

  async confirmBooking(dto: ConfirmBookingDto) {
    // 1. Idempotency Check: If client retried with same key, return existing booking
    const existingBooking = await this.bookingRepo.findOne({
      where: { idempotencyKey: dto.idempotencyKey },
    });
    if (existingBooking) {
      return {
        message: 'Booking already confirmed (idempotent replay)',
        booking: existingBooking,
      };
    }

    // 2. Single Atomic ACID Transaction
    const confirmedBooking = await this.dataSource.transaction(async (manager) => {
      // Fetch seat to verify existence and read eventId + price
      const seat = await manager.findOne(Seat, { where: { id: dto.seatId } });
      if (!seat) {
        throw new NotFoundException(`Seat ${dto.seatId} not found`);
      }

      // Guardrail Update: Only book if LOCKED by THIS user and NOT expired
      const updateResult = await manager
        .createQueryBuilder()
        .update(Seat)
        .set({
          status: SeatStatus.BOOKED,
          lockedByUserId: null,
          lockExpiresAt: null,
          version: () => 'version + 1',
        })
        .where('id = :seatId', { seatId: dto.seatId })
        .andWhere('status = :status', { status: SeatStatus.LOCKED })
        .andWhere('lockedByUserId = :userId', { userId: dto.userId })
        .andWhere('lockExpiresAt > NOW()')
        .execute();

      if (updateResult.affected === 0) {
        throw new ConflictException(
          'Seat lock expired or belongs to another user. Refund required.',
        );
      }

      // Insert permanent Booking record
      const booking = manager.create(Booking, {
        userId: dto.userId,
        eventId: seat.eventId,
        seatId: seat.id,
        idempotencyKey: dto.idempotencyKey,
        amount: seat.price,
        status: BookingStatus.CONFIRMED,
      });
      const savedBooking = await manager.save(booking);

      // Insert OutboxEvent in the EXACT SAME transaction (Zero dual-write loss)
      const outbox = manager.create(OutboxEvent, {
        topic: 'booking.confirmed',
        processed: false,
        payload: {
          bookingId: savedBooking.id,
          userId: savedBooking.userId,
          eventId: savedBooking.eventId,
          seatId: savedBooking.seatId,
          seatNumber: seat.seatNumber,
          amount: savedBooking.amount,
          confirmedAt: new Date().toISOString(),
        },
      });
      await manager.save(outbox);

      return savedBooking;
    });

    // 3. Clean up Redis lock key now that PostgreSQL permanently owns the BOOKED state
    await this.redis.del(`lock:seat:${dto.seatId}`);

    return {
      message: 'Booking confirmed successfully',
      booking: confirmedBooking,
    };
  }
}
