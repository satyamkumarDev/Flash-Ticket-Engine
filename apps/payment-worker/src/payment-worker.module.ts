import { Module } from '@nestjs/common';
import { PaymentWorkerController } from './payment-worker.controller.js';
import { PaymentWorkerService } from './payment-worker.service.js';

@Module({
  imports: [],
  controllers: [PaymentWorkerController],
  providers: [PaymentWorkerService],
})
export class PaymentWorkerModule {}
