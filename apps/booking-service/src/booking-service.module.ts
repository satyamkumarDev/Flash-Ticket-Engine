import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { Redis } from 'ioredis';
import {
  Event,
  Seat,
  Booking,
  OutboxEvent,
  User,
  RefreshToken,
  Notification,
} from '@app/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { BookingServiceController } from './booking-service.controller.js';
import { BookingServiceService } from './booking-service.service.js';
import { OutboxRelayService } from './outbox-relay.service.js';
import { PaymentsController } from './payments/payments.controller.js';
import { PaymentsService } from './payments/payments.service.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { JwtStrategy } from './auth/jwt.strategy.js';
import { NotificationsController } from './notifications/notifications.controller.js';
import { NotificationsService } from './notifications/notifications.service.js';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'flash-ticket-super-secret',
      signOptions: { expiresIn: '1h' },
    }),
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: 'localhost',
      port: 5435, // Match your Docker Postgres port
      username: 'admin',
      password: 'secretpassword',
      database: 'ticket_engine',
      entities: [
        Event,
        Seat,
        Booking,
        OutboxEvent,
        User,
        RefreshToken,
        Notification,
      ],
      synchronize: true,
      autoLoadEntities: true,
    }),
    TypeOrmModule.forFeature([
      Event,
      Seat,
      Booking,
      OutboxEvent,
      User,
      RefreshToken,
      Notification,
    ]),
  ],
  controllers: [
    AuthController,
    BookingServiceController,
    PaymentsController,
    NotificationsController,
  ],
  providers: [
    AuthService,
    JwtStrategy,
    BookingServiceService,
    NotificationsService,
    PaymentsService,
    OutboxRelayService,
    {
      provide: 'REDIS_CLIENT',
      useFactory: () => new Redis({ host: 'localhost', port: 6379 }),
    },
  ],
})
export class BookingServiceModule {}
