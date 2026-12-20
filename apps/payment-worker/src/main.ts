import { NestFactory } from '@nestjs/core';
import { PaymentWorkerModule } from './payment-worker.module.js';

async function bootstrap() {
  const app = await NestFactory.create(PaymentWorkerModule);
  await app.init();
  console.log('Payment & Fulfillment Worker is listening to Kafka...');
}
bootstrap();
