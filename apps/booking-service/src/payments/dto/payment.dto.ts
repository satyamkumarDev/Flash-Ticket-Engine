import { IsIn, IsNumber, IsPositive, IsString, IsUUID } from 'class-validator';

export class CreatePaymentIntentDto {
  @IsUUID()
  bookingId: string;

  @IsNumber()
  @IsPositive()
  amount: number;
}

export class PaymentWebhookDto {
  @IsString()
  paymentIntentId: string;

  @IsUUID()
  bookingId: string;

  @IsIn(['payment.succeeded', 'payment.failed'])
  event: 'payment.succeeded' | 'payment.failed';
}
