import { Module } from '@nestjs/common';
import { ComissoesController } from './comissoes.controller';
import { ComissoesService } from './comissoes.service';
import { PrismaService } from '../prisma.service';

@Module({
  controllers: [ComissoesController],
  providers: [ComissoesService, PrismaService],
})
export class ComissoesModule {}
