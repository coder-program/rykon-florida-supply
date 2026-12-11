-- Foto do comprovante do pagamento recebido na entrega (motorista comercial)
ALTER TABLE "pagamentos_pedido" ADD COLUMN IF NOT EXISTS "comprovanteUrl" TEXT;
