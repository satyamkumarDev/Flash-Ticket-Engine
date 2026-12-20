import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { NotificationsService } from './notifications.service.js';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('my')
  @UseGuards(JwtAuthGuard)
  getMyNotifications(@Req() request: Request & { user: { userId: string } }) {
    return this.notificationsService.findByUser(request.user.userId);
  }
}
