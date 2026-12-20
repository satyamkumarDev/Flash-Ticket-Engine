import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { BookingServiceModule } from './booking-service.module.js';

async function bootstrap() {
  const app = await NestFactory.create(BookingServiceModule);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableCors();
  await app.listen(process.env.PORT ?? 3001);
}
bootstrap();
