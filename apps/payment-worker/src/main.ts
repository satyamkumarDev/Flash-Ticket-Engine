import { NestFactory } from '@nestjs/core';
import { PaymentWorkerModule } from './payment-worker.module.js';

async function bootstrap() {
  const app = await NestFactory.create(PaymentWorkerModule);
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
