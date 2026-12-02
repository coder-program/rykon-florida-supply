import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PapelUsuario, Prisma, StatusConviteCliente, TipoEntidadeEndereco } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma.service';
import { EnderecosService } from '../enderecos/enderecos.service';
import { clienteParaRevendedor } from '../common/papeis';
import { CreateClienteDto, CreateContatoClienteDto, UpdateClienteDto } from './dto/cliente.dto';
import { dataEfetiva, hojeEmBrasilia } from '../common/data-efetiva';

type UsuarioLogado = { id: string; papel: PapelUsuario };

// Revendedor enxerga os clientes dele e os da Flórida; a equipe da Flórida, só os da Flórida
function filtroDono(usuario?: UsuarioLogado): Prisma.ClienteWhereInput {
  if (!usuario) return {};
  return usuario.papel === PapelUsuario.REVENDEDOR
    ? { OR: [{ revendedorId: usuario.id }, { revendedorId: null }] }
    : { revendedorId: null };
}

@Injectable()
export class ClientesService {
  constructor(
    private prisma: PrismaService,
    private enderecosService: EnderecosService,
  ) {}

  private async criarOuAtualizarEnderecoCliente(clienteId: string, dto: Partial<any> | undefined) {
    if (!dto || (!dto.cidadeId && !dto.logradouro && !dto.endereco)) return;

    const enderecoPayload = dto.endereco ?? dto;
    if (!enderecoPayload?.cidadeId && !enderecoPayload?.logradouro) return;

    await this.enderecosService.create(TipoEntidadeEndereco.CLIENTE, clienteId, {
      ...enderecoPayload,
      principal: enderecoPayload.principal ?? true,
    });
  }

  private isUniqueCnpjCpfError(error: unknown) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
    if (error.code !== 'P2002') return false;
    const target = error.meta?.target;
    if (Array.isArray(target)) return target.includes('cnpjCpf');
    return String(target ?? '').includes('cnpjCpf');
  }

  // cnpjCpf é @unique: cliente sem documento recebe um placeholder único
  // (senão o segundo cliente sem CPF/CNPJ colide com o primeiro).
  private gerarPlaceholderDoc() {
    return `SEM-DOC-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  // O placeholder é detalhe interno: para a tela, cliente sem documento tem cnpjCpf null.
  private semPlaceholderDoc<T extends { cnpjCpf: string }>(cliente: T) {
    return {
      ...cliente,
      cnpjCpf: cliente.cnpjCpf.startsWith('SEM-DOC-') ? null : cliente.cnpjCpf,
    };
  }

  visivelPara<T extends { revendedorId: string | null; enderecos?: { cidade?: any }[] }>(
    cliente: T,
    usuario?: UsuarioLogado,
  ) {
    return usuario?.papel === PapelUsuario.REVENDEDOR
      ? clienteParaRevendedor(cliente, usuario.id)
      : cliente;
  }

  async create(dto: CreateClienteDto, usuario?: UsuarioLogado) {
    const { endereco, ...dadosCliente } = dto as any;

    let cliente;
    try {
      cliente = await this.prisma.cliente.create({
        data: {
          ...dadosCliente,
          cnpjCpf: dadosCliente.cnpjCpf || this.gerarPlaceholderDoc(),
          revendedorId: usuario?.papel === PapelUsuario.REVENDEDOR ? usuario.id : null,
        },
      });
    } catch (error) {
      if (this.isUniqueCnpjCpfError(error)) {
        throw new ConflictException('Já existe cliente cadastrado com este CPF/CNPJ');
      }
      throw error;
    }

    if (endereco) {
      await this.criarOuAtualizarEnderecoCliente(cliente.id, endereco);
    }

    return this.findOne(cliente.id);
  }

  async findAll(incluirInativos = false, usuario?: UsuarioLogado) {
    const clientes = await this.prisma.cliente.findMany({
      where: { ...filtroDono(usuario), ...(incluirInativos ? {} : { ativo: true }) },
      orderBy: [{ ativo: 'desc' }, { razaoSocialOuNome: 'asc' }],
    });

    return Promise.all(
      clientes.map(async (cliente) =>
        this.visivelPara(
          {
            ...this.semPlaceholderDoc(cliente),
            enderecos: await this.enderecosService.findByEntidade(
              TipoEntidadeEndereco.CLIENTE,
              cliente.id,
            ),
          },
          usuario,
        ),
      ),
    );
  }

  async search(termo: string, usuario?: UsuarioLogado) {
    const clientes = await this.prisma.cliente.findMany({
      where: {
        AND: [filtroDono(usuario)],
        ativo: true,
        OR: [
          { razaoSocialOuNome: { contains: termo, mode: 'insensitive' } },
          { nomeFantasia: { contains: termo, mode: 'insensitive' } },
          // Documento e telefone do cliente da Flórida não podem ser testados pela busca
          {
            ...(usuario?.papel === PapelUsuario.REVENDEDOR ? { revendedorId: usuario.id } : {}),
            OR: [{ cnpjCpf: { contains: termo } }, { telefone: { contains: termo } }],
          },
        ],
      },
    });

    return Promise.all(
      clientes.map(async (cliente) =>
        this.visivelPara(
          {
            ...this.semPlaceholderDoc(cliente),
            enderecos: await this.enderecosService.findByEntidade(
              TipoEntidadeEndereco.CLIENTE,
              cliente.id,
            ),
          },
          usuario,
        ),
      ),
    );
  }

  // Revendedor abre os clientes da Flórida, mas só edita os dele;
  // a equipe da Flórida não mexe nos do revendedor
  async garantirAcesso(id: string, usuario: UsuarioLogado, opts: { leitura?: boolean } = {}) {
    const cliente = await this.prisma.cliente.findUnique({
      where: { id },
      select: { revendedorId: true },
    });
    if (!cliente) throw new NotFoundException('Cliente não encontrado');
    const permitido =
      usuario.papel === PapelUsuario.REVENDEDOR
        ? cliente.revendedorId === usuario.id || (!!opts.leitura && cliente.revendedorId === null)
        : cliente.revendedorId === null;
    if (!permitido) throw new ForbiddenException('Você não tem acesso a este cliente');
  }

  async findOne(id: string) {
    const cliente = await this.prisma.cliente.findUnique({ where: { id } });
    if (!cliente) throw new NotFoundException('Cliente não encontrado');

    const enderecos = await this.enderecosService.findByEntidade(TipoEntidadeEndereco.CLIENTE, id);
    return { ...this.semPlaceholderDoc(cliente), enderecos };
  }

  async update(id: string, dto: UpdateClienteDto) {
    const atual = await this.findOne(id);

    const { endereco, ...dadosCliente } = dto as any;
    if (dadosCliente.cnpjCpf !== undefined && !dadosCliente.cnpjCpf) {
      // Documento apagado (ou continua vazio): mantém/gera placeholder único.
      if (atual.cnpjCpf === null) delete dadosCliente.cnpjCpf;
      else dadosCliente.cnpjCpf = this.gerarPlaceholderDoc();
    }
    let clienteAtualizado;
    try {
      clienteAtualizado = await this.prisma.cliente.update({
        where: { id },
        data: dadosCliente,
      });
    } catch (error) {
      if (this.isUniqueCnpjCpfError(error)) {
        throw new ConflictException('Já existe cliente cadastrado com este CPF/CNPJ');
      }
      throw error;
    }

    if (endereco) {
      await this.criarOuAtualizarEnderecoCliente(id, endereco);
    }

    return this.findOne(clienteAtualizado.id);
  }

  listarContatos(clienteId: string) {
    return this.prisma.contatoCliente.findMany({
      where: { clienteId },
      include: { usuario: { select: { nome: true } } },
      orderBy: [{ data: 'desc' }, { criadoEm: 'desc' }],
    });
  }

  registrarContato(clienteId: string, dto: CreateContatoClienteDto, usuarioId: string) {
    return this.prisma.contatoCliente.create({
      data: {
        clienteId,
        usuarioId,
        tipo: dto.tipo,
        resumo: dto.resumo?.trim() ?? '',
        ...(dto.data ? { data: dataEfetiva(dto.data, 'Data do contato') } : {}),
        proximoContato: dto.proximoContato
          ? new Date(`${dto.proximoContato}T12:00:00-03:00`)
          : null,
      },
      include: { usuario: { select: { nome: true } } },
    });
  }

  // Último contato de cada cliente: a lista mostra quando foi e quando é o próximo
  ultimosContatos() {
    return this.prisma.contatoCliente.findMany({
      distinct: ['clienteId'],
      orderBy: [{ clienteId: 'asc' }, { data: 'desc' }, { criadoEm: 'desc' }],
      select: { clienteId: true, data: true, tipo: true, proximoContato: true },
    });
  }

  // Calendário de contatos (gestão de contato): clientes da Flórida, os contatos do mês e o
  // último contato de cada um. Vendedor só vê os contatos que ele mesmo registrou.
  async contatosDoMes(mes: string | undefined, usuario: UsuarioLogado) {
    const ref = mes ?? hojeEmBrasilia().slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ref)) throw new BadRequestException('Mês inválido');
    const [ano, m] = ref.split('-').map(Number);
    const seguinte = m === 12 ? `${ano + 1}-01` : `${ano}-${String(m + 1).padStart(2, '0')}`;
    const doUsuario = usuario.papel === PapelUsuario.VENDEDOR ? { usuarioId: usuario.id } : {};

    const [clientes, contatos, ultimos] = await Promise.all([
      this.prisma.cliente.findMany({
        where: { revendedorId: null, ativo: true },
        select: { id: true, razaoSocialOuNome: true, nomeFantasia: true },
        orderBy: { razaoSocialOuNome: 'asc' },
      }),
      this.prisma.contatoCliente.findMany({
        where: {
          ...doUsuario,
          data: {
            gte: new Date(`${ref}-01T00:00:00-03:00`),
            lt: new Date(`${seguinte}-01T00:00:00-03:00`),
          },
        },
        select: { id: true, clienteId: true, data: true, tipo: true, usuarioId: true },
        orderBy: { data: 'asc' },
      }),
      this.prisma.contatoCliente.groupBy({
        by: ['clienteId'],
        where: doUsuario,
        _max: { data: true },
      }),
    ]);

    const ultimo = new Map(ultimos.map((u) => [u.clienteId, u._max.data]));
    return {
      mes: ref,
      clientes: clientes.map((c) => ({ ...c, ultimoContato: ultimo.get(c.id) ?? null })),
      contatos,
    };
  }

  // Desmarcar um dia no calendário; vendedor só apaga o que ele registrou
  async removerContato(contatoId: string, usuario: UsuarioLogado) {
    const contato = await this.prisma.contatoCliente.findUnique({ where: { id: contatoId } });
    if (!contato) throw new NotFoundException('Contato não encontrado');
    if (usuario.papel === PapelUsuario.VENDEDOR && contato.usuarioId !== usuario.id) {
      throw new ForbiddenException('Você só pode remover os seus contatos');
    }
    return this.prisma.contatoCliente.delete({ where: { id: contatoId } });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.cliente.update({ where: { id }, data: { ativo: false } });
  }

  async reativar(id: string) {
    await this.findOne(id);
    return this.prisma.cliente.update({ where: { id }, data: { ativo: true } });
  }

  async ativarAcesso(id: string, emailInformado?: string) {
    const cliente = await this.findOne(id);
    const email = (emailInformado ?? cliente.email)?.trim().toLowerCase();
    if (!email) {
      throw new BadRequestException('Informe o e-mail que o cliente vai usar para entrar');
    }
    if (email !== cliente.email) {
      await this.prisma.cliente.update({ where: { id }, data: { email } });
    }
    if (cliente.statusConvite === StatusConviteCliente.ATIVO && cliente.usuarioId) {
      throw new BadRequestException('Este cliente já possui acesso ativo');
    }

    const token = randomUUID();
    const expira = new Date(Date.now() + 48 * 60 * 60 * 1000);
    const atualizado = await this.prisma.cliente.update({
      where: { id },
      data: {
        email,
        tokenConvite: token,
        tokenConviteExpiraEm: expira,
        statusConvite: StatusConviteCliente.CONVITE_ENVIADO,
      },
    });

    const base =
      process.env.PWA_CLIENTE_PUBLIC_URL || process.env.PWA_PUBLIC_URL || 'http://localhost:5201';
    return {
      ...atualizado,
      linkConvite: `${base.replace(/\/$/, '')}/definir-senha?token=${token}`,
    };
  }

  async findByUsuarioId(usuarioId: string) {
    const cliente = await this.prisma.cliente.findUnique({ where: { usuarioId } });
    if (!cliente) throw new NotFoundException('Cliente não vinculado a este usuário');
    return this.findOne(cliente.id);
  }
}
