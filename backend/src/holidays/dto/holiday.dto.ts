import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { HOLIDAY_TYPES, HolidayType } from '../domain/holiday';

export class CreateHolidayDto {
  @IsString()
  @IsNotEmpty()
  date!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsIn([...HOLIDAY_TYPES])
  @IsOptional()
  type?: HolidayType;

  @IsBoolean()
  @IsOptional()
  active?: boolean;
}

export class UpdateHolidayDto {
  @IsString()
  @IsOptional()
  date?: string;

  @IsString()
  @IsOptional()
  name?: string;

  @IsIn([...HOLIDAY_TYPES])
  @IsOptional()
  type?: HolidayType;

  @IsBoolean()
  @IsOptional()
  active?: boolean;
}

export class SyncHolidaysDto {
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;
}

export class ListHolidaysQueryDto {
  @IsString()
  @IsOptional()
  from?: string;

  @IsString()
  @IsOptional()
  to?: string;

  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  @IsOptional()
  year?: number;
}
