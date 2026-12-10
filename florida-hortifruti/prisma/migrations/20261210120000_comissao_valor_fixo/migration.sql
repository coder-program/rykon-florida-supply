-- Comissão em valor fixo (R$), no lugar do percentual
ALTER TABLE "comissoes_pedido" ADD COLUMN "valorFixo" DECIMAL(12,2);
