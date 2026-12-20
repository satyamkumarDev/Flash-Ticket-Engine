import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { InventoryServiceService } from './inventory-service.service.js';
import { CreateEventDto } from './dto/create-event.dto.js';

@Controller()
export class InventoryServiceController {
  constructor(private readonly inventoryService: InventoryServiceService) {}

  @Get('events')
  getEvents() {
    return this.inventoryService.getEvents();
  }

  @Post('events')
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
  lockSeat(@Param('seatId') seatId: string, @Body('userId') userId: string) {
    return this.inventoryService.lockSeat(seatId, userId);
  }
}
