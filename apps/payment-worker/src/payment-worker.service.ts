import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import * as nodemailer from 'nodemailer';
import { ProcessedEvent } from './entities/processed-event.entity.js';
import { Notification } from '@app/common';

export interface BookingConfirmedPayload {
  bookingId: string;
  userId: string;
  eventId: string;
  seatId: string;
  seatNumber: string;
  amount: string;
  confirmedAt: string;
  email?: string;
}

@Injectable()
export class PaymentWorkerService {
  private readonly logger = new Logger(PaymentWorkerService.name);

  constructor(private readonly dataSource: DataSource) {}

  async processBookingFulfillment(
    payload: BookingConfirmedPayload,
  ): Promise<void> {
    // Simulate downstream fulfillment (QR generation, PDF e-ticket, email/SMS)
    this.logger.log(
      `Generating QR & e-Ticket for Booking ${payload.bookingId} | Seat: ${payload.seatNumber} | Amount: ₹${payload.amount}`,
    );

    await new Promise((resolve) => setTimeout(resolve, 150)); // Simulated I/O

    this.logger.log(
      `Ticket successfully dispatched to User ${payload.userId} for Booking ${payload.bookingId}`,
    );
    this.logger.log(
      `[Mock email/SMS] Confirmation sent to User ${payload.userId} for Seat ${payload.seatNumber}`,
    );
  }

  private async dispatchTicketNotifications(
    payload: BookingConfirmedPayload,
  ): Promise<string | null> {
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;
    const smtpHost = process.env.SMTP_HOST;
    let previewUrl: string | null = null;
    let transporter: nodemailer.Transporter;

    if (smtpHost && smtpUser && smtpPass) {
      const smtpPort = Number(process.env.SMTP_PORT || 587);
      transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: process.env.SMTP_SECURE === 'true' || smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });
    } else {
      const testAccount = await nodemailer.createTestAccount();
      transporter = nodemailer.createTransport({
        host: 'smtp.ethereal.email',
        port: 587,
        secure: false,
        auth: {
          user: testAccount.user,
          pass: testAccount.pass,
        },
      });
      this.logger.warn(
        'SMTP credentials are not configured; using Ethereal preview mode.',
      );
    }

    const info = await transporter.sendMail({
      from:
        process.env.SMTP_FROM ||
        '"Flash Ticket Engine" <tickets@flashticket.local>',
      to: payload.email || 'user@example.com',
      subject: `Booking Confirmed! (${payload.bookingId.slice(0, 8)})`,
      html: `<h2>Your Ticket is Confirmed!</h2>
             <p><strong>Booking ID:</strong> ${payload.bookingId}</p>
             <p><strong>Seat:</strong> ${payload.seatNumber || 'Reserved'}</p>`,
    });

    if (!smtpHost || !smtpUser || !smtpPass) {
      previewUrl = nodemailer.getTestMessageUrl(info) || null;
      this.logger.log(`Preview Ticket Email in Browser: ${previewUrl}`);
    } else {
      this.logger.log(
        `Ticket email sent to ${payload.email || 'user@example.com'}`,
      );
    }
    return previewUrl;
  }

  async processExactlyOnce(
    topic: string,
    eventId: string,
    payload: BookingConfirmedPayload,
  ): Promise<void> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      await queryRunner.manager.insert(ProcessedEvent, { eventId, topic });
      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();

      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === '23505'
      ) {
        this.logger.warn(
          `Duplicate event detected (${eventId}) - skipping ticket generation.`,
        );
        return;
      }

      throw error;
    } finally {
      await queryRunner.release();
    }

    await this.processBookingFulfillment(payload);
    const previewUrl = await this.dispatchTicketNotifications(payload);

    await this.dataSource.getRepository(Notification).save([
      {
        userId: payload.userId,
        bookingId: payload.bookingId,
        channel: 'EMAIL',
        title: 'Ticket E-Mail Sent',
        message: `E-ticket dispatched for booking ${payload.bookingId}`,
        previewUrl,
      },
      {
        userId: payload.userId,
        bookingId: payload.bookingId,
        channel: 'SMS',
        title: 'SMS Confirmation Sent',
        message: `FlashTicket: Booking ${payload.bookingId.slice(0, 8)} CONFIRMED!`,
        previewUrl: null,
      },
    ]);
  }
}
