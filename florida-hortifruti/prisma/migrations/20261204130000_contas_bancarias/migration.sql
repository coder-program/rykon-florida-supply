-- CreateTable
CREATE TABLE "contas_bancarias" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "banco" TEXT,
    "saldoInicial" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "dataSaldoInicial" TIMESTAMP(3) NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "contas_bancarias_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "contas_bancarias_nome_key" ON "contas_bancarias"("nome");

-- CreateTable
CREATE TABLE "transferencias_bancarias" (
    "id" TEXT NOT NULL,
    "origemId" TEXT NOT NULL,
    "destinoId" TEXT NOT NULL,
    "valor" DECIMAL(12,2) NOT NULL,
    "data" TIMESTAMP(3) NOT NULL,
    "descricao" TEXT,
    "registradoPorId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "estornadoEm" TIMESTAMP(3),
    "estornadoPorId" TEXT,
    "motivoEstorno" TEXT,
    CONSTRAINT "transferencias_bancarias_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "transferencias_bancarias_data_idx" ON "transferencias_bancarias"("data");
ALTER TABLE "transferencias_bancarias" ADD CONSTRAINT "transferencias_bancarias_origemId_fkey" FOREIGN KEY ("origemId") REFERENCES "contas_bancarias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "transferencias_bancarias" ADD CONSTRAINT "transferencias_bancarias_destinoId_fkey" FOREIGN KEY ("destinoId") REFERENCES "contas_bancarias"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "conciliacoes" (
    "id" TEXT NOT NULL,
    "fonte" TEXT NOT NULL,
    "registroId" TEXT NOT NULL,
    "conciliadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "conciliadoPorId" TEXT NOT NULL,
    CONSTRAINT "conciliacoes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "conciliacoes_fonte_registroId_key" ON "conciliacoes"("fonte", "registroId");

-- Conta bancária em cada recebimento e pagamento (opcional: lançamentos antigos ficam sem conta)
ALTER TABLE "pagamentos_pedido" ADD COLUMN "contaBancariaId" TEXT;
ALTER TABLE "compras_estoque" ADD COLUMN "contaBancariaId" TEXT;
ALTER TABLE "investimentos" ADD COLUMN "contaBancariaId" TEXT;
ALTER TABLE "devolucoes_investimento" ADD COLUMN "contaBancariaId" TEXT;
ALTER TABLE "comissoes_pagamentos" ADD COLUMN "contaBancariaId" TEXT;
ALTER TABLE "parcelas_despesa" ADD COLUMN "contaBancariaId" TEXT;
ALTER TABLE "pagamentos_pedido" ADD CONSTRAINT "pagamentos_pedido_contaBancariaId_fkey" FOREIGN KEY ("contaBancariaId") REFERENCES "contas_bancarias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "compras_estoque" ADD CONSTRAINT "compras_estoque_contaBancariaId_fkey" FOREIGN KEY ("contaBancariaId") REFERENCES "contas_bancarias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "investimentos" ADD CONSTRAINT "investimentos_contaBancariaId_fkey" FOREIGN KEY ("contaBancariaId") REFERENCES "contas_bancarias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "devolucoes_investimento" ADD CONSTRAINT "devolucoes_investimento_contaBancariaId_fkey" FOREIGN KEY ("contaBancariaId") REFERENCES "contas_bancarias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "comissoes_pagamentos" ADD CONSTRAINT "comissoes_pagamentos_contaBancariaId_fkey" FOREIGN KEY ("contaBancariaId") REFERENCES "contas_bancarias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "parcelas_despesa" ADD CONSTRAINT "parcelas_despesa_contaBancariaId_fkey" FOREIGN KEY ("contaBancariaId") REFERENCES "contas_bancarias"("id") ON DELETE SET NULL ON UPDATE CASCADE;
