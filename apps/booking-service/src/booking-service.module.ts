import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { Redis } from 'ioredis';
import { Event, Seat, Booking, OutboxEvent } from '@app/common';
import { BookingServiceController } from './booking-service.controller.js';
import { BookingServiceService } from './booking-service.service.js';
import { OutboxRelayService } from './outbox-relay.service.js';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: 'localhost',
      port: 5435, // Match your Docker Postgres port
      username: 'admin',
      password: 'secretpassword',
      database: 'ticket_engine',
      entities: [Event, Seat, Booking, OutboxEvent],
      synchronize: true,
      autoLoadEntities: true,
    }),
    TypeOrmModule.forFeature([Event, Seat, Booking, OutboxEvent]),
  ],
  controllers: [BookingServiceController],
  providers: [
    BookingServiceService,
    OutboxRelayService,
    {
      provide: 'REDIS_CLIENT',
      useFactory: () => new Redis({ host: 'localhost', port: 6379 }),
    },
  ],
})
export class BookingServiceModule {}