import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { LojaInterceptor } from './common/loja.interceptor';
import { PrismaService } from './prisma.service';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from './auth/auth.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { ClientesModule } from './clientes/clientes.module';
import { ProdutosModule } from './produtos/produtos.module';
import { PedidosModule } from './pedidos/pedidos.module';
import { EstoqueModule } from './estoque/estoque.module';
import { EtiquetasModule } from './etiquetas/etiquetas.module';
import { RelatoriosModule } from './relatorios/relatorios.module';
import { FinanceiroModule } from './financeiro/financeiro.module';
import { LocalidadesModule } from './localidades/localidades.module';
import { EnderecosModule } from './enderecos/enderecos.module';
import { MotoristaModule } from './motorista/motorista.module';
import { PortalClienteModule } from './portal-cliente/portal-cliente.module';
import { DevolucoesModule } from './devolucoes/devolucoes.module';
import { MetasModule } from './metas/metas.module';
import { FornecedoresModule } from './fornecedores/fornecedores.module';
import { InvestimentosModule } from './investimentos/investimentos.module';
import { EntregasModule } from './entregas/entregas.module';
import { ComissoesModule } from './comissoes/comissoes.module';
import { ContasPagarModule } from './contas-pagar/contas-pagar.module';
import { LojasModule } from './lojas/lojas.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    AuthModule,
    UsuariosModule,
    ClientesModule,
    ProdutosModule,
    PedidosModule,
    EstoqueModule,
    EtiquetasModule,
    RelatoriosModule,
    FinanceiroModule,
    LocalidadesModule,
    EnderecosModule,
    MotoristaModule,
    PortalClienteModule,
    DevolucoesModule,
    MetasModule,
    FornecedoresModule,
    InvestimentosModule,
    EntregasModule,
    ComissoesModule,
    ContasPagarModule,
    LojasModule,
  ],
  // Loja de cada requisição (isolamento entre lojas)
  providers: [PrismaService, { provide: APP_INTERCEPTOR, useClass: LojaInterceptor }],
})
export class AppModule {}
