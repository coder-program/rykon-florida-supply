-- Controle de comissões dos representantes (só administrador e financeiro)

-- CreateTable
CREATE TABLE "comissoes_pedido" (
    "id" TEXT NOT NULL,
    "pedidoId" TEXT NOT NULL,
    "representanteId" TEXT NOT NULL,
    "percentual" DECIMAL(5,2) NOT NULL,
    "pagamentoId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "comissoes_pedido_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comissoes_pagamentos" (
    "id" TEXT NOT NULL,
    "representanteId" TEXT NOT NULL,
    "valorTotal" DECIMAL(12,2) NOT NULL,
    "data" TIMESTAMP(3) NOT NULL,
    "formaPagamento" "FormaPagamento" NOT NULL,
    "observacoes" TEXT,
    "registradoPorId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "estornadoEm" TIMESTAMP(3),
    "estornadoPorId" TEXT,
    "motivoEstorno" TEXT,

    CONSTRAINT "comissoes_pagamentos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comissoes_pagamento_itens" (
    "id" TEXT NOT NULL,
    "pagamentoId" TEXT NOT NULL,
    "comissaoId" TEXT,
    "pedidoNumero" INTEGER NOT NULL,
    "valorVenda" DECIMAL(10,2) NOT NULL,
    "percentual" DECIMAL(5,2) NOT NULL,
    "valor" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "comissoes_pagamento_itens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "comissoes_pedido_pedidoId_key" ON "comissoes_pedido"("pedidoId");

-- CreateIndex
CREATE INDEX "comissoes_pedido_representanteId_idx" ON "comissoes_pedido"("representanteId");

-- CreateIndex
CREATE INDEX "comissoes_pedido_pagamentoId_idx" ON "comissoes_pedido"("pagamentoId");

-- CreateIndex
CREATE INDEX "comissoes_pagamentos_representanteId_idx" ON "comissoes_pagamentos"("representanteId");

-- CreateIndex
CREATE INDEX "comissoes_pagamento_itens_pagamentoId_idx" ON "comissoes_pagamento_itens"("pagamentoId");

-- AddForeignKey
ALTER TABLE "comissoes_pedido" ADD CONSTRAINT "comissoes_pedido_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "pedidos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comissoes_pedido" ADD CONSTRAINT "comissoes_pedido_representanteId_fkey" FOREIGN KEY ("representanteId") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comissoes_pedido" ADD CONSTRAINT "comissoes_pedido_pagamentoId_fkey" FOREIGN KEY ("pagamentoId") REFERENCES "comissoes_pagamentos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comissoes_pagamentos" ADD CONSTRAINT "comissoes_pagamentos_representanteId_fkey" FOREIGN KEY ("representanteId") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comissoes_pagamento_itens" ADD CONSTRAINT "comissoes_pagamento_itens_pagamentoId_fkey" FOREIGN KEY ("pagamentoId") REFERENCES "comissoes_pagamentos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comissoes_pagamento_itens" ADD CONSTRAINT "comissoes_pagamento_itens_comissaoId_fkey" FOREIGN KEY ("comissaoId") REFERENCES "comissoes_pedido"("id") ON DELETE SET NULL ON UPDATE CASCADE;
