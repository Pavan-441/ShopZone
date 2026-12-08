import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';

export class UpdateStoreSettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  storeName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  legalName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  gstin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  stateCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  invoicePrefix?: string;

  @IsOptional()
  @IsString()
  expiryRescueRulesJson?: string;
}

@Injectable()
export class SettingsService implements OnModuleInit {
  private readonly logger = new Logger(SettingsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    try {
      const count = await this.prisma.storeSettings.count();
      if (count === 0) {
        await this.prisma.storeSettings.create({
          data: {
            storeName: 'ShopZone',
            legalName: 'ShopZone Retail Pvt Ltd',
            gstin: '36AABCS1429B1ZS',
            stateCode: '36',
            address: '123 Commerce Street, Hyderabad, Telangana - 500081',
            phone: '+91 98765 43210',
            email: 'info@shopzone.com',
            invoicePrefix: 'ORD',
            posPrefix: 'POS',
            nextInvoiceSeq: 1,
            expiryRescueRulesJson: JSON.stringify([
              { daysLeft: 30, discountPct: 10 },
              { daysLeft: 15, discountPct: 25 },
              { daysLeft: 7, discountPct: 40 },
            ]),
          },
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Skipping store_settings seed: ${msg}`);
    }
  }

  async get() {
    const first = await this.prisma.storeSettings.findFirst();
    if (first) return first;
    return this.prisma.storeSettings.create({ data: {} });
  }

  async update(dto: UpdateStoreSettingsDto) {
    const current = await this.get();
    return this.prisma.storeSettings.update({
      where: { id: current.id },
      data: {
        ...(dto.storeName !== undefined ? { storeName: dto.storeName.trim() } : {}),
        ...(dto.legalName !== undefined ? { legalName: dto.legalName.trim() } : {}),
        ...(dto.gstin !== undefined ? { gstin: dto.gstin.trim().toUpperCase() || null } : {}),
        ...(dto.stateCode !== undefined ? { stateCode: dto.stateCode.trim() || '36' } : {}),
        ...(dto.address !== undefined ? { address: dto.address.trim() || null } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
        ...(dto.email !== undefined ? { email: dto.email.trim() || null } : {}),
        ...(dto.invoicePrefix !== undefined ? { invoicePrefix: dto.invoicePrefix.trim().toUpperCase() || 'ORD' } : {}),
        ...(dto.expiryRescueRulesJson !== undefined ? { expiryRescueRulesJson: dto.expiryRescueRulesJson } : {}),
      },
    });
  }
}
