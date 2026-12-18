import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Event, Seat, Booking, OutboxEvent } from '@app/common';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: 'localhost',
      port: 5432,
      username: 'admin',
      password: 'password123',
      database: 'ticket_engine',
      entities: [Event, Seat, Booking, OutboxEvent],
      synchronize: true,
      autoLoadEntities: true
    }),
    TypeOrmModule.forFeature([Event, Seat, Booking, OutboxEvent]),
  ],
})
export class AppModule {}
