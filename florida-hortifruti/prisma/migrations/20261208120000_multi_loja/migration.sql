-- Multi-loja (fase 1): tudo o que existe vira a "Loja 1"; o código preenche a loja nos novos registros

-- CreateTable
CREATE TABLE "lojas" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lojas_pkey" PRIMARY KEY ("id")
);

INSERT INTO "lojas" ("id", "nome") VALUES ('00000000-0000-0000-0000-000000000001', 'Loja 1');

-- DropIndex
DROP INDEX "clientes_cnpjCpf_key";

-- DropIndex
DROP INDEX "categorias_nome_key";

-- DropIndex
DROP INDEX "produtos_codigoInterno_key";

-- DropIndex
DROP INDEX "metas_abatimentos_data_key";

-- DropIndex
DROP INDEX "metas_dias_sem_meta_data_key";

-- DropIndex
DROP INDEX "categorias_despesa_nome_key";

-- DropIndex
DROP INDEX "centros_custo_nome_key";

-- DropIndex
DROP INDEX "contas_bancarias_nome_key";

-- AlterTable
ALTER TABLE "clientes" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "contatos_cliente" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "categorias" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "produtos" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "precos_cliente" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "pagamentos_pedido" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "itens_pedido" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "itens_pedido_lote" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "perdas_devolucao" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "historico_precos" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "movimentacoes_estoque" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "lotes_produto" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "movimentacoes_estoque_lote" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "fornecedores" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "compras_estoque" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "itens_compra_estoque" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "solicitacoes_alteracao_pedido" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "notificacoes_cliente" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "logs_auditoria" ADD COLUMN     "lojaId" TEXT;

-- AlterTable
ALTER TABLE "metas_valor" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "metas_abatimentos" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "metas_dias_sem_meta" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "investimentos" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "devolucoes_investimento" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "comissoes_pedido" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "comissoes_pagamentos" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "categorias_despesa" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "centros_custo" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "despesas" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "parcelas_despesa" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "contas_bancarias" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "transferencias_bancarias" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- AlterTable
ALTER TABLE "conciliacoes" ADD COLUMN     "lojaId" TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';

-- CreateTable
CREATE TABLE "usuarios_lojas" (
    "usuarioId" TEXT NOT NULL,
    "lojaId" TEXT NOT NULL,

    CONSTRAINT "usuarios_lojas_pkey" PRIMARY KEY ("usuarioId","lojaId")
);

-- CreateIndex
CREATE UNIQUE INDEX "lojas_nome_key" ON "lojas"("nome");

-- CreateIndex
CREATE INDEX "usuarios_lojas_lojaId_idx" ON "usuarios_lojas"("lojaId");

-- CreateIndex
CREATE UNIQUE INDEX "clientes_lojaId_cnpjCpf_key" ON "clientes"("lojaId", "cnpjCpf");

-- CreateIndex
CREATE INDEX "contatos_cliente_lojaId_idx" ON "contatos_cliente"("lojaId");

-- CreateIndex
CREATE UNIQUE INDEX "categorias_lojaId_nome_key" ON "categorias"("lojaId", "nome");

-- CreateIndex
CREATE UNIQUE INDEX "produtos_lojaId_codigoInterno_key" ON "produtos"("lojaId", "codigoInterno");

-- CreateIndex
CREATE INDEX "precos_cliente_lojaId_idx" ON "precos_cliente"("lojaId");

-- CreateIndex
CREATE INDEX "pedidos_lojaId_idx" ON "pedidos"("lojaId");

-- CreateIndex
CREATE INDEX "pagamentos_pedido_lojaId_idx" ON "pagamentos_pedido"("lojaId");

-- CreateIndex
CREATE INDEX "itens_pedido_lojaId_idx" ON "itens_pedido"("lojaId");

-- CreateIndex
CREATE INDEX "itens_pedido_lote_lojaId_idx" ON "itens_pedido_lote"("lojaId");

-- CreateIndex
CREATE INDEX "perdas_devolucao_lojaId_idx" ON "perdas_devolucao"("lojaId");

-- CreateIndex
CREATE INDEX "historico_precos_lojaId_idx" ON "historico_precos"("lojaId");

-- CreateIndex
CREATE INDEX "movimentacoes_estoque_lojaId_idx" ON "movimentacoes_estoque"("lojaId");

-- CreateIndex
CREATE INDEX "lotes_produto_lojaId_idx" ON "lotes_produto"("lojaId");

-- CreateIndex
CREATE INDEX "movimentacoes_estoque_lote_lojaId_idx" ON "movimentacoes_estoque_lote"("lojaId");

-- CreateIndex
CREATE INDEX "fornecedores_lojaId_idx" ON "fornecedores"("lojaId");

-- CreateIndex
CREATE INDEX "compras_estoque_lojaId_idx" ON "compras_estoque"("lojaId");

-- CreateIndex
CREATE INDEX "itens_compra_estoque_lojaId_idx" ON "itens_compra_estoque"("lojaId");

-- CreateIndex
CREATE INDEX "solicitacoes_alteracao_pedido_lojaId_idx" ON "solicitacoes_alteracao_pedido"("lojaId");

-- CreateIndex
CREATE INDEX "notificacoes_cliente_lojaId_idx" ON "notificacoes_cliente"("lojaId");

-- CreateIndex
CREATE INDEX "metas_valor_lojaId_idx" ON "metas_valor"("lojaId");

-- CreateIndex
CREATE UNIQUE INDEX "metas_abatimentos_lojaId_data_key" ON "metas_abatimentos"("lojaId", "data");

-- CreateIndex
CREATE UNIQUE INDEX "metas_dias_sem_meta_lojaId_data_key" ON "metas_dias_sem_meta"("lojaId", "data");

-- CreateIndex
CREATE INDEX "investimentos_lojaId_idx" ON "investimentos"("lojaId");

-- CreateIndex
CREATE INDEX "devolucoes_investimento_lojaId_idx" ON "devolucoes_investimento"("lojaId");

-- CreateIndex
CREATE INDEX "comissoes_pedido_lojaId_idx" ON "comissoes_pedido"("lojaId");

-- CreateIndex
CREATE INDEX "comissoes_pagamentos_lojaId_idx" ON "comissoes_pagamentos"("lojaId");

-- CreateIndex
CREATE UNIQUE INDEX "categorias_despesa_lojaId_nome_key" ON "categorias_despesa"("lojaId", "nome");

-- CreateIndex
CREATE UNIQUE INDEX "centros_custo_lojaId_nome_key" ON "centros_custo"("lojaId", "nome");

-- CreateIndex
CREATE INDEX "despesas_lojaId_idx" ON "despesas"("lojaId");

-- CreateIndex
CREATE INDEX "parcelas_despesa_lojaId_idx" ON "parcelas_despesa"("lojaId");

-- CreateIndex
CREATE UNIQUE INDEX "contas_bancarias_lojaId_nome_key" ON "contas_bancarias"("lojaId", "nome");

-- CreateIndex
CREATE INDEX "transferencias_bancarias_lojaId_idx" ON "transferencias_bancarias"("lojaId");

-- CreateIndex
CREATE INDEX "conciliacoes_lojaId_idx" ON "conciliacoes"("lojaId");

-- AddForeignKey
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contatos_cliente" ADD CONSTRAINT "contatos_cliente_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categorias" ADD CONSTRAINT "categorias_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "produtos" ADD CONSTRAINT "produtos_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "precos_cliente" ADD CONSTRAINT "precos_cliente_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagamentos_pedido" ADD CONSTRAINT "pagamentos_pedido_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "itens_pedido" ADD CONSTRAINT "itens_pedido_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "itens_pedido_lote" ADD CONSTRAINT "itens_pedido_lote_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "perdas_devolucao" ADD CONSTRAINT "perdas_devolucao_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "historico_precos" ADD CONSTRAINT "historico_precos_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lotes_produto" ADD CONSTRAINT "lotes_produto_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacoes_estoque_lote" ADD CONSTRAINT "movimentacoes_estoque_lote_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fornecedores" ADD CONSTRAINT "fornecedores_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compras_estoque" ADD CONSTRAINT "compras_estoque_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "itens_compra_estoque" ADD CONSTRAINT "itens_compra_estoque_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitacoes_alteracao_pedido" ADD CONSTRAINT "solicitacoes_alteracao_pedido_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificacoes_cliente" ADD CONSTRAINT "notificacoes_cliente_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metas_valor" ADD CONSTRAINT "metas_valor_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metas_abatimentos" ADD CONSTRAINT "metas_abatimentos_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metas_dias_sem_meta" ADD CONSTRAINT "metas_dias_sem_meta_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "investimentos" ADD CONSTRAINT "investimentos_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devolucoes_investimento" ADD CONSTRAINT "devolucoes_investimento_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comissoes_pedido" ADD CONSTRAINT "comissoes_pedido_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comissoes_pagamentos" ADD CONSTRAINT "comissoes_pagamentos_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categorias_despesa" ADD CONSTRAINT "categorias_despesa_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "centros_custo" ADD CONSTRAINT "centros_custo_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "despesas" ADD CONSTRAINT "despesas_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parcelas_despesa" ADD CONSTRAINT "parcelas_despesa_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contas_bancarias" ADD CONSTRAINT "contas_bancarias_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transferencias_bancarias" ADD CONSTRAINT "transferencias_bancarias_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conciliacoes" ADD CONSTRAINT "conciliacoes_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuarios_lojas" ADD CONSTRAINT "usuarios_lojas_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuarios_lojas" ADD CONSTRAINT "usuarios_lojas_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Log de auditoria (inclui as devoluções) também é por loja
UPDATE "logs_auditoria" SET "lojaId" = '00000000-0000-0000-0000-000000000001' WHERE "lojaId" IS NULL;
CREATE INDEX "logs_auditoria_lojaId_idx" ON "logs_auditoria"("lojaId");

-- Toda a equipe atual trabalha na Loja 1
INSERT INTO "usuarios_lojas" ("usuarioId", "lojaId") SELECT "id", '00000000-0000-0000-0000-000000000001' FROM "usuarios";

-- Daqui em diante a loja vem do código; vazio falha na chave estrangeira
ALTER TABLE "clientes" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "contatos_cliente" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "categorias" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "produtos" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "precos_cliente" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "pedidos" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "pagamentos_pedido" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "itens_pedido" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "itens_pedido_lote" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "perdas_devolucao" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "historico_precos" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "movimentacoes_estoque" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "lotes_produto" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "movimentacoes_estoque_lote" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "fornecedores" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "compras_estoque" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "itens_compra_estoque" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "solicitacoes_alteracao_pedido" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "notificacoes_cliente" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "metas_valor" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "metas_abatimentos" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "metas_dias_sem_meta" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "investimentos" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "devolucoes_investimento" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "comissoes_pedido" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "comissoes_pagamentos" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "categorias_despesa" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "centros_custo" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "despesas" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "parcelas_despesa" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "contas_bancarias" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "transferencias_bancarias" ALTER COLUMN "lojaId" SET DEFAULT '';
ALTER TABLE "conciliacoes" ALTER COLUMN "lojaId" SET DEFAULT '';
