import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  OneToMany,
} from 'typeorm';
import type { Relation } from 'typeorm';
import { Booking } from './booking.entity.js';
import { Seat } from './seat.entity.js';

@Entity('events')
export class Event {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column()
  venue: string;

  @Column({ type: 'timestamp' })
  eventDate: Date;

  @Column({ type: 'int' })
  totalSeats: number;

  @CreateDateColumn()
  createdAt: Date;

  @OneToMany(() => Seat, (seat) => seat.event)
  seats: Relation<Seat[]>;

  @OneToMany(() => Booking, (booking) => booking.event)
  bookings: Relation<Booking[]>;
}
