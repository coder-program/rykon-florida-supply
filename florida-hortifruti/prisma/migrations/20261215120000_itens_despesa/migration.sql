-- Itens da conta a pagar por categoria (fatura do cartão detalhada)
CREATE TABLE "itens_despesa" (
    "id" TEXT NOT NULL,
    "despesaId" TEXT NOT NULL,
    "categoriaId" TEXT NOT NULL,
    "descricao" TEXT,
    "valor" DECIMAL(12,2) NOT NULL,
    "lojaId" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "itens_despesa_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "itens_despesa_lojaId_idx" ON "itens_despesa"("lojaId");
CREATE INDEX "itens_despesa_despesaId_idx" ON "itens_despesa"("despesaId");

ALTER TABLE "itens_despesa" ADD CONSTRAINT "itens_despesa_despesaId_fkey" FOREIGN KEY ("despesaId") REFERENCES "despesas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "itens_despesa" ADD CONSTRAINT "itens_despesa_categoriaId_fkey" FOREIGN KEY ("categoriaId") REFERENCES "categorias_despesa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "itens_despesa" ADD CONSTRAINT "itens_despesa_lojaId_fkey" FOREIGN KEY ("lojaId") REFERENCES "lojas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
