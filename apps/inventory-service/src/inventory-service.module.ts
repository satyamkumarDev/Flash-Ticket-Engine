import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Event, Seat, Booking, OutboxEvent } from '@app/common';
// Keep whatever controller/service imports are already at the top of your file

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: 'localhost',
      port: 5432,
      username: 'admin',
      password: 'secretpassword',
      database: 'ticket_engine',
      entities: [Event, Seat, Booking, OutboxEvent],
      synchronize: true,
      autoLoadEntities: true,
    }),
    TypeOrmModule.forFeature([Event, Seat, Booking, OutboxEvent]),
  ],
  // Keep your existing controllers: [...] and providers: [...] lines untouched
})
export class InventoryServiceModule {}
