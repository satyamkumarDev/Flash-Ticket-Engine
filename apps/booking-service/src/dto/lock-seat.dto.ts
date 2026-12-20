import { IsUUID } from 'class-validator';

export class LockSeatDto {
  @IsUUID()
  seatId: string;
}
