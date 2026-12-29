import {
  IsDateString,
  IsEmail,
  IsNotEmpty,
  IsString,
  IsEnum,
  IsOptional,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Modality, ApptStatus } from '@prisma/client';

export class BookAppointmentDto {
  @IsString()
  @IsNotEmpty()
  patientId!: string;

  @IsDateString()
  @IsNotEmpty()
  date!: string;

  @IsEnum(Modality)
  @IsNotEmpty()
  modality!: Modality;
}

export class RescheduleAppointmentDto {
  @IsDateString()
  @IsNotEmpty()
  newDate!: string;
}

export class AdminUpdateAppointmentDto {
  @IsDateString()
  @IsOptional()
  date?: string;

  @IsEnum(ApptStatus)
  @IsOptional()
  status?: ApptStatus;

  @IsEnum(Modality)
  @IsOptional()
  modality?: Modality;

  @IsString()
  @IsOptional()
  privateNotes?: string;

  @IsString()
  @IsOptional()
  reason?: string;
}

export class NewPatientDto {
  @IsString()
  @IsNotEmpty()
  firstName!: string;

  @IsString()
  @IsNotEmpty()
  lastName!: string;

  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @IsString()
  @IsNotEmpty()
  phone!: string;

  @IsDateString()
  @IsNotEmpty()
  dob!: string;
}

export class PublicBookAppointmentDto {
  @IsString()
  @IsNotEmpty()
  rut!: string;

  @IsDateString()
  @IsNotEmpty()
  date!: string;

  @IsEnum(Modality)
  @IsNotEmpty()
  modality!: Modality;

  @IsString()
  @IsOptional()
  reason?: string;

  // New patient data (required if RUT not found)
  @IsOptional()
  @ValidateNested()
  @Type(() => NewPatientDto)
  newPatient?: NewPatientDto;
}
