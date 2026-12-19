import { Body, Controller, Post } from '@nestjs/common';
import { BookingServiceService } from './booking-service.service.js';
import { ConfirmBookingDto } from './dto/confirm-booking.dto.js';

@Controller('bookings')
export class BookingServiceController {
  constructor(private readonly bookingService: BookingServiceService) {}

  @Post('confirm')
  confirmBooking(@Body() dto: ConfirmBookingDto) {
    return this.bookingService.confirmBooking(dto);
  }
}
