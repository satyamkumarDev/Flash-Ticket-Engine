import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { InventoryServiceService } from './inventory-service.service.js';
import { CreateEventDto } from './dto/create-event.dto.js';
import { JwtAuthGuard } from './auth/jwt-auth.guard.js';

@Controller()
export class InventoryServiceController {
  constructor(private readonly inventoryService: InventoryServiceService) {}

  @Get('events')
  getEvents() {
    return this.inventoryService.getEvents();
  }

  @Post('events')
  @UseGuards(JwtAuthGuard)
  createEvent(@Body() dto: CreateEventDto) {
    return this.inventoryService.createEventWithSeats(dto);
  }

  @Get('events/:id/seats')
  getAvailableSeats(@Param('id') id: string) {
    return this.inventoryService.getAvailableSeats(id);
  }

  @Get('seats/event/:eventId')
  getSeatsByEvent(@Param('eventId') eventId: string) {
    return this.inventoryService.getSeatsByEvent(eventId);
  }

  @Post('seats/:seatId/lock')
  @UseGuards(JwtAuthGuard)
  lockSeat(
    @Req() request: Request & { user: { userId: string } },
    @Param('seatId') seatId: string,
  ) {
    return this.inventoryService.lockSeat(seatId, request.user.userId);
  }
}
