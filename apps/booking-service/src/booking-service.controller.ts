import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from './auth/jwt-auth.guard.js';
import { BookingServiceService } from './booking-service.service.js';
import { ConfirmBookingDto } from './dto/confirm-booking.dto.js';
import { LockSeatDto } from './dto/lock-seat.dto.js';

@Controller('bookings')
export class BookingServiceController {
  constructor(private readonly bookingService: BookingServiceService) {}

  @Post('confirm')
  @UseGuards(JwtAuthGuard)
  confirmBooking(
    @Req() request: Request & { user: { userId: string } },
    @Body() dto: ConfirmBookingDto,
  ) {
    return this.bookingService.confirmBooking({
      ...dto,
      userId: request.user.userId,
    });
  }

  @Post('lock')
  @UseGuards(JwtAuthGuard)
  lockSeat(
    @Req() request: Request & { user: { userId: string } },
    @Body() dto: LockSeatDto,
  ) {
    return this.bookingService.lockSeat({
      userId: request.user.userId,
      seatId: dto.seatId,
    });
  }

  @Get('my')
  @UseGuards(JwtAuthGuard)
  getMyBookings(@Req() request: Request & { user: { userId: string } }) {
    return this.bookingService.findByUser(request.user.userId);
  }
}
