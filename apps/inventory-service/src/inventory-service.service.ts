import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Redis } from 'ioredis';
import { Event, Seat, SeatStatus } from '@app/common';
import { CreateEventDto } from './dto/create-event.dto.js';
import { REDIS_CLIENT } from './redis.provider.js';

@Injectable()
export class InventoryServiceService {
  constructor(
    @InjectRepository(Event)
    private readonly eventRepo: Repository<Event>,
    @InjectRepository(Seat)
    private readonly seatRepo: Repository<Seat>,
    private readonly dataSource: DataSource,
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
  ) {}

  async createEventWithSeats(dto: CreateEventDto): Promise<Event> {
    return this.dataSource.transaction(async (manager) => {
      const event = manager.create(Event, {
        name: dto.name,
        venue: dto.venue,
        eventDate: new Date(dto.eventDate),
        totalSeats: dto.rows * dto.seatsPerRow,
      });
      const savedEvent = await manager.save(event);

      const seats: Seat[] = [];
      for (let row = 0; row < dto.rows; row += 1) {
        const rowLabel = String.fromCharCode(65 + row);
        for (
          let seatNumber = 1;
          seatNumber <= dto.seatsPerRow;
          seatNumber += 1
        ) {
          seats.push(
            manager.create(Seat, {
              eventId: savedEvent.id,
              seatNumber: `${rowLabel}${seatNumber}`,
              price: dto.basePrice,
              status: SeatStatus.AVAILABLE,
              lockedByUserId: null,
              lockExpiresAt: null,
            }),
          );
        }
      }

      await manager.save(seats);
      return savedEvent;
    });
  }

  getAvailableSeats(eventId: string): Promise<Seat[]> {
    return this.seatRepo.find({
      where: {
        eventId,
        status: SeatStatus.AVAILABLE,
      },
      order: { seatNumber: 'ASC' },
    });
  }

  getEvents(): Promise<Event[]> {
    return this.eventRepo.find({
      order: { eventDate: 'ASC' },
    });
  }

  async getSeatsByEvent(eventId: string): Promise<Seat[]> {
    const seats = await this.seatRepo.find({
      where: { eventId },
    });
    return seats.sort((first, second) =>
      first.seatNumber.localeCompare(second.seatNumber, undefined, {
        numeric: true,
        sensitivity: 'base',
      }),
    );
  }

  async lockSeat(seatId: string, userId: string) {
    const lockKey = `lock:seat:${seatId}`;
    const ttlSeconds = 300; // 5 minutes

    // 1. Layer 1: Atomic Redis Gatekeeper (SET NX EX)
    const acquired = await this.redis.set(
      lockKey,
      userId,
      'EX',
      ttlSeconds,
      'NX',
    );
    if (!acquired) {
      throw new ConflictException('Seat is currently locked by another user.');
    }

    try {
      // 2. Layer 2: Atomic Conditional Update in PostgreSQL
      const lockExpiresAt = new Date(Date.now() + ttlSeconds * 1000);

      const result = await this.seatRepo
        .createQueryBuilder()
        .update(Seat)
        .set({
          status: SeatStatus.LOCKED,
          lockedByUserId: userId,
          lockExpiresAt,
          version: () => 'version + 1',
        })
        .where('id = :seatId', { seatId })
        .andWhere('status = :status', { status: SeatStatus.AVAILABLE })
        .execute();

      // If 0 rows updated, the seat didn't exist or was already LOCKED/BOOKED in DB
      if (result.affected === 0) {
        await this.redis.del(lockKey);
        const exists = await this.seatRepo.findOne({ where: { id: seatId } });
        if (!exists) {
          throw new NotFoundException(`Seat ${seatId} not found`);
        }
        throw new ConflictException('Seat is no longer available.');
      }

      return {
        message: 'Seat locked successfully',
        seatId,
        lockedByUserId: userId,
        lockExpiresAt,
      };
    } catch (error) {
      // Release Redis lock if DB write throws an unexpected error
      await this.redis.del(lockKey);
      throw error;
    }
  }
}
