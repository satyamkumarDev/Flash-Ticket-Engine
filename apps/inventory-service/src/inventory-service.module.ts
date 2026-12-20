import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Event, Seat, Booking, OutboxEvent } from '@app/common';
import { InventoryServiceController } from './inventory-service.controller.js';
import { InventoryServiceService } from './inventory-service.service.js';
import { RedisProvider } from './redis.provider.js';
import { ScheduleModule } from '@nestjs/schedule';
import { SeatCleanupService } from './seat-cleanup.service.js';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: 'localhost',
      port: 5435,
      username: 'admin',
      password: 'secretpassword',
      database: 'ticket_engine',
      entities: [Event, Seat, Booking, OutboxEvent],
      synchronize: true,
      autoLoadEntities: true,
    }),
    TypeOrmModule.forFeature([Event, Seat, Booking, OutboxEvent]),
  ],
  controllers: [InventoryServiceController],
  providers: [InventoryServiceService, SeatCleanupService, RedisProvider],
})
export class InventoryServiceModule {}
