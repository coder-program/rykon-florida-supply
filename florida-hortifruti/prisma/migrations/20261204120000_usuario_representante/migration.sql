-- Representante comercial: só quem está marcado no cadastro recebe comissão
ALTER TABLE "usuarios" ADD COLUMN "representante" BOOLEAN NOT NULL DEFAULT false;

-- Quem já tem comissão vinculada continua como representante
UPDATE "usuarios" SET "representante" = true
WHERE "id" IN (SELECT DISTINCT "representanteId" FROM "comissoes_pedido");
