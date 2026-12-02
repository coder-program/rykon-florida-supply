import { Module } from '@nestjs/common';
import { ContasPagarController } from './contas-pagar.controller';
import { ContasPagarService } from './contas-pagar.service';
import { PrismaService } from '../prisma.service';
import { StorageService } from '../common/storage.service';

@Module({
  controllers: [ContasPagarController],
  providers: [ContasPagarService, PrismaService, StorageService],
})
export class ContasPagarModule {}
