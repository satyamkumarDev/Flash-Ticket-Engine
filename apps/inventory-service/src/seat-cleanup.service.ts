import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { Booking, BookingStatus, Seat, SeatStatus } from '@app/common';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from './redis.provider.js';

@Injectable()
export class SeatCleanupService {
  private readonly logger = new Logger(SeatCleanupService.name);

  constructor(
    private readonly dataSource: DataSource,
    @Inject(REDIS_CLIENT)
    private readonly redis: Redis,
  ) {}

  @Cron(CronExpression.EVERY_10_SECONDS)
  async releaseExpiredLocks(): Promise<void> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    let transactionCommitted = false;

    try {
      const now = new Date();

      const expiredSeats = await queryRunner.manager
        .createQueryBuilder(Seat, 'seat')
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .where('seat.status = :status', { status: SeatStatus.LOCKED })
        .andWhere('seat.lockExpiresAt < :now', { now })
        .limit(100)
        .getMany();

      if (expiredSeats.length === 0) {
        await queryRunner.commitTransaction();
        return;
      }

      const seatIds = expiredSeats.map((seat) => seat.id);

      await queryRunner.manager
        .createQueryBuilder()
        .update(Seat)
        .set({
          status: SeatStatus.AVAILABLE,
          lockedByUserId: null,
          lockExpiresAt: null,
          version: () => 'version + 1',
        })
        .whereInIds(seatIds)
        .execute();

      await queryRunner.manager
        .createQueryBuilder()
        .update(Booking)
        .set({ status: BookingStatus.EXPIRED })
        .where('seatId IN (:...seatIds)', { seatIds })
        .andWhere('status = :pendingStatus', {
          pendingStatus: BookingStatus.PENDING,
        })
        .execute();

      await queryRunner.commitTransaction();
      transactionCommitted = true;

      try {
        await this.redis.del(
          ...expiredSeats.map((seat) => `lock:seat:${seat.id}`),
        );
      } catch (error) {
        this.logger.error(
          'Seats released in PostgreSQL but Redis lock cleanup failed',
          error instanceof Error ? error.stack : undefined,
        );
      }

      this.logger.log(`Released ${expiredSeats.length} expired seat lock(s).`);
    } catch (error) {
      if (!transactionCommitted) {
        await queryRunner.rollbackTransaction();
      }
      this.logger.error(
        'Failed to release expired seat locks',
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      await queryRunner.release();
    }
  }
}
