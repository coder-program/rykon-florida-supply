-- Dias e horários de funcionamento do estabelecimento do cliente
ALTER TABLE "clientes" ADD COLUMN "horarioFuncionamento" JSONB NOT NULL DEFAULT '[]';
