-- Correção mensal da meta diária (%), configurável por valor
ALTER TABLE "metas_valor" ADD COLUMN "taxaCorrecaoMensal" DECIMAL(5,2) NOT NULL DEFAULT 1.2;
