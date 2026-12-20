import { Test, TestingModule } from '@nestjs/testing';
import { PaymentWorkerController } from './payment-worker.controller.js';
import { PaymentWorkerService } from './payment-worker.service.js';

describe('PaymentWorkerController', () => {
  let paymentWorkerController: PaymentWorkerController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [PaymentWorkerController],
      providers: [PaymentWorkerService],
    }).compile();

    paymentWorkerController = app.get<PaymentWorkerController>(
      PaymentWorkerController,
    );
  });

  describe('root', () => {
    it('should handle confirmed booking events', () => {
      const context = {
        getTopic: () => 'booking.confirmed',
        getPartition: () => 0,
        getMessage: () => ({ offset: '123' }),
      };

      return expect(
        paymentWorkerController.handleBookingConfirmed(
          {
            bookingId: 'booking-1',
            eventId: 'event-1',
            seatId: 'seat-1',
            seatNumber: 'A1',
            userId: 'user-1',
            amount: '100',
            confirmedAt: '2026-12-20T00:00:00Z',
          },
          context as never,
        ),
      ).resolves.toBeUndefined();
    });
  });
});
