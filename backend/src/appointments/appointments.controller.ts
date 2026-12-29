import {
  Controller,
  Post,
  Get,
  Put,
  Param,
  Body,
  Req,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
  Query,
} from '@nestjs/common';
import { AppointmentsService } from './appointments.service';
import {
  BookAppointmentDto,
  AdminUpdateAppointmentDto,
  PublicBookAppointmentDto,
} from './dto/appointment.dto';

import { Roles } from '../auth/roles.decorator';
import { RequestWithTrace } from '../shared/middlewares/trace-id.middleware';
import {
  AppointmentNotFoundError,
  AppointmentValidationError,
  SlotUnavailableError,
} from './domain/appointment.errors';

@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @Get('available')
  @Roles('PUBLIC')
  async getAvailableSlots(
    @Query('date') date: string | undefined,
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @Req() req: RequestWithTrace,
  ) {
    try {
      return await this.appointmentsService.getAvailability(
        { date, from, to },
        req.trx_trace_id || null,
      );
    } catch (error: unknown) {
      this.handleError(error);
    }
  }

  @Get()
  @Roles('ADMIN')
  async findAll(@Req() req: RequestWithTrace) {
    return this.appointmentsService.findAll(req.trx_trace_id || null);
  }

  @Post('public-book')
  @Roles('PUBLIC')
  async publicBook(
    @Body() dto: PublicBookAppointmentDto,
    @Req() req: RequestWithTrace,
  ) {
    try {
      return await this.appointmentsService.publicBookAppointment(
        dto,
        req.trx_trace_id || null,
      );
    } catch (error: unknown) {
      this.handleError(error);
    }
  }

  @Post('book')
  @Roles('PATIENT', 'ADMIN')
  async book(@Body() dto: BookAppointmentDto, @Req() req: RequestWithTrace) {
    try {
      return await this.appointmentsService.bookAppointment(
        dto,
        req.trx_trace_id || null,
      );
    } catch (error: unknown) {
      this.handleError(error);
    }
  }

  @Put(':id/cancel')
  @Roles('PATIENT', 'ADMIN')
  async cancel(@Param('id') id: string, @Req() req: RequestWithTrace) {
    try {
      return await this.appointmentsService.cancelAppointment(
        id,
        req.trx_trace_id || null,
      );
    } catch (error: unknown) {
      this.handleError(error);
    }
  }

  @Put(':id/admin')
  @Roles('ADMIN')
  async adminUpdate(
    @Param('id') id: string,
    @Body() dto: AdminUpdateAppointmentDto,
    @Req() req: RequestWithTrace,
  ) {
    try {
      return await this.appointmentsService.adminUpdateAppointment(
        id,
        dto,
        req.trx_trace_id || null,
      );
    } catch (error: unknown) {
      this.handleError(error);
    }
  }

  private handleError(error: unknown): never {
    if (error instanceof AppointmentNotFoundError) {
      throw new NotFoundException(error.message);
    }
    if (error instanceof SlotUnavailableError) {
      throw new ConflictException(error.message);
    }
    if (error instanceof AppointmentValidationError) {
      throw new BadRequestException(error.message);
    }
    throw new InternalServerErrorException(
      'No se pudo procesar la solicitud de agendamiento',
    );
  }
}
