import { Controller, Get } from '@nestjs/common';
import { PaymentWorkerService } from './payment-worker.service.js';

@Controller()
export class PaymentWorkerController {
  constructor(private readonly paymentWorkerService: PaymentWorkerService) {}

  @Get()
  getHello(): string {
    return this.paymentWorkerService.getHello();
  }
}
