import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { PaymentWorkerModule } from './payment-worker.module.js';

async function bootstrap() {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    PaymentWorkerModule,
    {
      transport: Transport.KAFKA,
      options: {
        client: {
          clientId: 'payment-worker',
          brokers: ['localhost:29092'],
        },
        consumer: {
          groupId: 'ticket-fulfillment-group',
        },
      },
    },
  );

  await app.listen();
  console.log('Payment & Fulfillment Worker is listening to Kafka...');
}
bootstrap();
