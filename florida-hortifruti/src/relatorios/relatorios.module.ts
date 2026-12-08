import { Module } from '@nestjs/common';
import { RelatoriosService } from './relatorios.service';
import { RelatoriosController } from './relatorios.controller';
import { PorLojaController } from './por-loja.controller';
import { PorLojaService } from './por-loja.service';
import { ContasPagarService } from '../contas-pagar/contas-pagar.service';
import { StorageService } from '../common/storage.service';
import { PrismaService } from '../prisma.service';

@Module({
  providers: [RelatoriosService, PorLojaService, ContasPagarService, StorageService, PrismaService],
  controllers: [PorLojaController, RelatoriosController],
})
export class RelatoriosModule {}
