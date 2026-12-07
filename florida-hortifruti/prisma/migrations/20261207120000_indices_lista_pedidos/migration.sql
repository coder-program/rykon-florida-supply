-- CreateIndex
CREATE INDEX "pedidos_data_criadoEm_idx" ON "pedidos"("data", "criadoEm");

-- CreateIndex
CREATE INDEX "pedidos_status_data_idx" ON "pedidos"("status", "data");

-- CreateIndex
CREATE INDEX "pedidos_vendedorId_data_idx" ON "pedidos"("vendedorId", "data");
