import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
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
  private readonly logger = new Logger(BookingServiceService.name);

  constructor(
    @InjectRepository(Booking)
    private readonly bookingRepo: Repository<Booking>,
    private readonly dataSource: DataSource,
    @Inject('REDIS_CLIENT')
    private readonly redis: Redis,
  ) {}

  findByUser(userId: string): Promise<Booking[]> {
    return this.bookingRepo.find({
      where: {
        userId,
        status: BookingStatus.CONFIRMED,
      },
      relations: { seat: true, event: true },
      order: { createdAt: 'DESC' },
    });
  }

  async lockSeat(dto: { userId: string; seatId: string }) {
    const ttlSeconds = 300;
    const lockExpiresAt = new Date(Date.now() + ttlSeconds * 1000);

    const booking = await this.dataSource.transaction(async (manager) => {
      const seat = await manager.findOne(Seat, {
        where: { id: dto.seatId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!seat) {
        throw new NotFoundException(`Seat ${dto.seatId} not found`);
      }
      if (seat.status !== SeatStatus.AVAILABLE) {
        throw new ConflictException('Seat is no longer available');
      }

      await manager.update(
        Seat,
        { id: dto.seatId, status: SeatStatus.AVAILABLE },
        {
          status: SeatStatus.LOCKED,
          lockedByUserId: dto.userId,
          lockExpiresAt,
          version: seat.version + 1,
        },
      );

      return manager.save(
        manager.create(Booking, {
          userId: dto.userId,
          eventId: seat.eventId,
          seatId: seat.id,
          idempotencyKey: null,
          amount: seat.price,
          status: BookingStatus.PENDING,
        }),
      );
    });

    await this.redis.set(
      `lock:seat:${dto.seatId}`,
      dto.userId,
      'EX',
      ttlSeconds,
    );

    return {
      id: booking.id,
      bookingId: booking.id,
      seatId: dto.seatId,
      lockExpiresAt,
      expiresAt: lockExpiresAt,
      status: BookingStatus.PENDING,
    };
  }

  async confirmBooking(dto: ConfirmBookingDto) {
    // Fast path for a retry after the original transaction committed.
    const existingBooking = await this.bookingRepo.findOne({
      where: { idempotencyKey: dto.idempotencyKey },
    });
    if (existingBooking?.status === BookingStatus.CONFIRMED) {
      this.logger.log(
        `Idempotent hit for key ${dto.idempotencyKey} - returning existing booking ${existingBooking.id}`,
      );
      return {
        status: 'ALREADY_CONFIRMED',
        booking: existingBooking,
      };
    }
    if (existingBooking) {
      throw new ConflictException(
        'A booking with this idempotency key is not confirmed.',
      );
    }

    let confirmedBooking: Booking;
    try {
      // Single Atomic ACID Transaction
      confirmedBooking = await this.dataSource.transaction(async (manager) => {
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
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === '23505'
      ) {
        const concurrentBooking = await this.bookingRepo.findOne({
          where: { idempotencyKey: dto.idempotencyKey },
        });
        if (concurrentBooking?.status === BookingStatus.CONFIRMED) {
          this.logger.log(
            `Concurrent idempotent hit for key ${dto.idempotencyKey} - returning existing booking ${concurrentBooking.id}`,
          );
          return {
            status: 'ALREADY_CONFIRMED',
            booking: concurrentBooking,
          };
        }
      }
      throw error;
    }

    // 3. Clean up Redis lock key now that PostgreSQL permanently owns the BOOKED state
    await this.redis.del(`lock:seat:${dto.seatId}`);

    return {
      message: 'Booking confirmed successfully',
      booking: confirmedBooking,
    };
  }
}
