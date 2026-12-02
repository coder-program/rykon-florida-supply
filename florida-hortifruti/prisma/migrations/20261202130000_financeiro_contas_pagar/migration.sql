-- CreateTable
CREATE TABLE "categorias_despesa" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "categorias_despesa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "centros_custo" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "centros_custo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "despesas" (
    "id" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "categoriaId" TEXT NOT NULL,
    "centroCustoId" TEXT,
    "fornecedorId" TEXT,
    "responsavel" TEXT,
    "observacao" TEXT,
    "registradoPorId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "despesas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parcelas_despesa" (
    "id" TEXT NOT NULL,
    "despesaId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "valor" DECIMAL(12,2) NOT NULL,
    "vencimento" TIMESTAMP(3) NOT NULL,
    "pagoEm" TIMESTAMP(3),
    "formaPagamento" "FormaPagamento",
    "comprovanteUrl" TEXT,
    "pagoPorId" TEXT,
    CONSTRAINT "parcelas_despesa_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categorias_despesa_nome_key" ON "categorias_despesa"("nome");
CREATE UNIQUE INDEX "centros_custo_nome_key" ON "centros_custo"("nome");
CREATE INDEX "despesas_categoriaId_idx" ON "despesas"("categoriaId");
CREATE INDEX "parcelas_despesa_despesaId_idx" ON "parcelas_despesa"("despesaId");
CREATE INDEX "parcelas_despesa_vencimento_idx" ON "parcelas_despesa"("vencimento");
CREATE INDEX "parcelas_despesa_pagoEm_idx" ON "parcelas_despesa"("pagoEm");

-- AddForeignKey
ALTER TABLE "despesas" ADD CONSTRAINT "despesas_categoriaId_fkey" FOREIGN KEY ("categoriaId") REFERENCES "categorias_despesa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "despesas" ADD CONSTRAINT "despesas_centroCustoId_fkey" FOREIGN KEY ("centroCustoId") REFERENCES "centros_custo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "despesas" ADD CONSTRAINT "despesas_fornecedorId_fkey" FOREIGN KEY ("fornecedorId") REFERENCES "fornecedores"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "despesas" ADD CONSTRAINT "despesas_registradoPorId_fkey" FOREIGN KEY ("registradoPorId") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "parcelas_despesa" ADD CONSTRAINT "parcelas_despesa_despesaId_fkey" FOREIGN KEY ("despesaId") REFERENCES "despesas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "parcelas_despesa" ADD CONSTRAINT "parcelas_despesa_pagoPorId_fkey" FOREIGN KEY ("pagoPorId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Categorias e centros de custo iniciais (podem ser editados na tela)
INSERT INTO "categorias_despesa" ("id", "nome") VALUES
  (gen_random_uuid()::text, 'Aluguel'),
  (gen_random_uuid()::text, 'Combustível'),
  (gen_random_uuid()::text, 'Manutenção de veículos'),
  (gen_random_uuid()::text, 'Salários'),
  (gen_random_uuid()::text, 'Energia, água e internet'),
  (gen_random_uuid()::text, 'Impostos e taxas'),
  (gen_random_uuid()::text, 'Outros');
INSERT INTO "centros_custo" ("id", "nome") VALUES
  (gen_random_uuid()::text, 'Administrativo'),
  (gen_random_uuid()::text, 'Comercial'),
  (gen_random_uuid()::text, 'Logística');
