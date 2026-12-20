import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { PaymentWorkerService } from './payment-worker.service.js';
import { ProcessedEvent } from './entities/processed-event.entity.js';
import { BookingConfirmedConsumer } from './booking-confirmed.consumer.js';
import { Notification } from '@app/common';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: 'localhost',
      port: 5435,
      username: 'admin',
      password: 'secretpassword',
      database: 'ticket_engine',
      entities: [ProcessedEvent, Notification],
      synchronize: true,
    }),
  ],
  providers: [PaymentWorkerService, BookingConfirmedConsumer],
})
export class PaymentWorkerModule {}
