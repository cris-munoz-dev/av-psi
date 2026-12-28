import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  InternalServerErrorException,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { Roles } from '../auth/roles.decorator';
import { RequestWithTrace } from '../shared/middlewares/trace-id.middleware';
import {
  HolidayConflictError,
  HolidayNotFoundError,
  HolidayValidationError,
} from './domain/holiday.errors';
import {
  CreateHolidayDto,
  ListHolidaysQueryDto,
  SyncHolidaysDto,
  UpdateHolidayDto,
} from './dto/holiday.dto';
import { HolidaysService } from './holidays.service';

@Controller('holidays')
export class HolidaysController {
  constructor(private readonly holidaysService: HolidaysService) {}

  @Get()
  @Roles('ADMIN')
  async list(
    @Query() query: ListHolidaysQueryDto,
    @Req() req: RequestWithTrace,
  ) {
    try {
      return await this.holidaysService.listHolidays(
        query,
        req.trx_trace_id || null,
      );
    } catch (error: unknown) {
      this.handleError(error);
    }
  }

  @Post('sync')
  @Roles('ADMIN')
  async sync(@Body() dto: SyncHolidaysDto, @Req() req: RequestWithTrace) {
    try {
      return await this.holidaysService.syncCalculatedHolidays(
        dto.year,
        req.trx_trace_id || null,
      );
    } catch (error: unknown) {
      this.handleError(error);
    }
  }

  @Post()
  @Roles('ADMIN')
  async create(@Body() dto: CreateHolidayDto, @Req() req: RequestWithTrace) {
    try {
      return await this.holidaysService.createHoliday(
        dto,
        req.trx_trace_id || null,
      );
    } catch (error: unknown) {
      this.handleError(error);
    }
  }

  @Put(':id')
  @Roles('ADMIN')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateHolidayDto,
    @Req() req: RequestWithTrace,
  ) {
    try {
      return await this.holidaysService.updateHoliday(
        id,
        dto,
        req.trx_trace_id || null,
      );
    } catch (error: unknown) {
      this.handleError(error);
    }
  }

  @Delete(':id')
  @Roles('ADMIN')
  async remove(@Param('id') id: string, @Req() req: RequestWithTrace) {
    try {
      await this.holidaysService.deleteHoliday(id, req.trx_trace_id || null);
      return { success: true };
    } catch (error: unknown) {
      this.handleError(error);
    }
  }

  private handleError(error: unknown): never {
    if (error instanceof HolidayNotFoundError) {
      throw new NotFoundException(error.message);
    }
    if (error instanceof HolidayConflictError) {
      throw new ConflictException(error.message);
    }
    if (error instanceof HolidayValidationError) {
      throw new BadRequestException(error.message);
    }
    throw new InternalServerErrorException(
      'No se pudo procesar la solicitud de feriados',
    );
  }
}
