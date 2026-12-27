import { Injectable } from '@nestjs/common';
import { PrismaService } from '../shared/services/prisma.service';
import { LoggerService } from '../shared/services/logger.service';
import { normalizeAvailabilityConfig } from '../appointments/domain/availability-config';

@Injectable()
export class SettingsService {
  constructor(
    private prisma: PrismaService,
    private logger: LoggerService,
  ) {}

  async findSetting(
    key: string,
    trx_trace_id: string | null,
  ): Promise<Record<string, unknown> | null> {
    this.logger.log(`Fetching setting: ${key}`, null, trx_trace_id, null);
    const setting = await this.prisma.settings.findUnique({
      where: { key },
    });

    if (!setting) {
      return null;
    }

    return JSON.parse(setting.value) as Record<string, unknown>;
  }

  async getSetting(
    key: string,
    trx_trace_id: string | null,
  ): Promise<Record<string, unknown>> {
    const setting = await this.findSetting(key, trx_trace_id);
    if (!setting) {
      throw new Error(`Setting ${key} not found`);
    }
    return setting;
  }

  async updateSetting(
    key: string,
    value: Record<string, unknown>,
    trx_trace_id: string | null,
  ): Promise<void> {
    this.logger.log(`Updating setting: ${key}`, null, trx_trace_id, null);

    if (key === 'availability') {
      // Validate the configuration contract accepted by the appointments domain.
      normalizeAvailabilityConfig(value);
    }

    const stringValue = JSON.stringify(value);

    await this.prisma.settings.upsert({
      where: { key },
      update: { value: stringValue },
      create: { key, value: stringValue },
    });
  }
}
