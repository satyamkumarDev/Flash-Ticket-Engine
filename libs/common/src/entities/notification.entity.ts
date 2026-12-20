import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

@Entity('notifications')
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('uuid')
  userId: string;

  @Column('uuid')
  bookingId: string;

  @Column({ type: 'varchar' })
  channel: 'EMAIL' | 'SMS';

  @Column()
  title: string;

  @Column({ type: 'text' })
  message: string;

  @Column({ type: 'varchar', nullable: true })
  previewUrl: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
