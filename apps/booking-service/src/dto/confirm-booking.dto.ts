export class ConfirmBookingDto {
  userId: string;
  seatId: string;
  idempotencyKey: string; // e.g., "txn-user1-seatA1-001"
}