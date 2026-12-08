import { PrismaClient, PapelUsuario } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const senhaHash = await bcrypt.hash('admin123', 10);
  // Mesmo id da migration multi_loja (o seed usa o PrismaClient puro, sem o filtro de loja)
  const loja = await prisma.loja.upsert({
    where: { id: '00000000-0000-0000-0000-000000000001' },
    update: {},
    create: { id: '00000000-0000-0000-0000-000000000001', nome: 'Loja 1' },
  });
  const lojaId = loja.id;

  const admin = await prisma.usuario.upsert({
    where: { email: 'admin@floridahortifruti.com.br' },
    update: {},
    create: {
      nome: 'Administrador',
      email: 'admin@floridahortifruti.com.br',
      senhaHash,
      papel: PapelUsuario.ADMINISTRADOR,
    },
  });

  console.log('Usuário administrador criado:', admin.email, '(senha: admin123 - troque depois)');

  const motorista = await prisma.usuario.upsert({
    where: { email: 'motorista@floridahortifruti.com.br' },
    update: {},
    create: {
      nome: 'Motorista',
      email: 'motorista@floridahortifruti.com.br',
      senhaHash,
      papel: PapelUsuario.MOTORISTA,
    },
  });
  console.log('Usuário motorista criado:', motorista.email, '(senha: admin123)');
  await prisma.usuarioLoja.createMany({
    data: [admin, motorista].map((u) => ({ usuarioId: u.id, lojaId })),
    skipDuplicates: true,
  });

  const morango = await prisma.categoria.upsert({
    where: { lojaId_nome: { lojaId, nome: 'Morango' } },
    update: {},
    create: { lojaId, nome: 'Morango' },
  });

  await prisma.produto.createMany({
    data: [
      {
        codigoInterno: 'B2',
        nome: 'Caixa de Morango B2',
        unidadeVenda: 'CAIXA',
        lojaId,
        categoriaId: morango.id,
        precoSugerido: 23.0,
        custo: 15.0,
      },
      {
        codigoInterno: 'B3',
        nome: 'Caixa de Morango B3',
        unidadeVenda: 'CAIXA',
        lojaId,
        categoriaId: morango.id,
        precoSugerido: 21.0,
        custo: 13.5,
      },
      {
        codigoInterno: 'B3H',
        nome: 'Caixa de Morango B3 Hidropônico',
        unidadeVenda: 'CAIXA',
        lojaId,
        categoriaId: morango.id,
        precoSugerido: 25.0,
        custo: 17.0,
      },
      {
        codigoInterno: 'PREM',
        nome: 'Morango Premium',
        unidadeVenda: 'CAIXA',
        lojaId,
        categoriaId: morango.id,
        precoSugerido: 30.0,
        custo: 20.0,
      },
    ],
    skipDuplicates: true,
  });

  console.log('Produtos de exemplo criados.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
