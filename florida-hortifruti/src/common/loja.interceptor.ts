import {
  CallHandler,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { PapelUsuario } from '@prisma/client';
import { Observable, from, switchMap } from 'rxjs';
import { PrismaService } from '../prisma.service';
import { ContextoLoja, comContextoLoja, semLoja } from './loja-contexto';

export const CABECALHO_LOJA = 'x-loja-id';
const CACHE_MS = 60_000;
const cache = new Map<string, { lojaIds: string[]; ate: number }>();

/** Esquece as lojas guardadas (de um usuário, ou de todos) depois de mudar acessos ou lojas */
export function limparCacheLojas(usuarioId?: string) {
  if (usuarioId) cache.delete(usuarioId);
  else cache.clear();
}

/** Lojas ativas que o usuário acessa: administrador todas; cliente a do cadastro; equipe as vinculadas */
export async function lojasDoUsuario(
  prisma: PrismaService,
  usuarioId: string,
  papel: string,
): Promise<string[]> {
  const guardado = cache.get(usuarioId);
  if (guardado && guardado.ate > Date.now()) return guardado.lojaIds;

  // Consulta de permissões: antes de existir loja na requisição
  const lojaIds = await semLoja(async () => {
    if (papel === PapelUsuario.ADMINISTRADOR) {
      const lojas = await prisma.loja.findMany({
        where: { ativo: true },
        select: { id: true },
        orderBy: { criadoEm: 'asc' },
      });
      return lojas.map((l) => l.id);
    }
    if (papel === PapelUsuario.CLIENTE) {
      const cliente = await prisma.cliente.findFirst({
        where: { usuarioId, loja: { ativo: true } },
        select: { lojaId: true },
      });
      return cliente ? [cliente.lojaId] : [];
    }
    const vinculos = await prisma.usuarioLoja.findMany({
      where: { usuarioId, loja: { ativo: true } },
      select: { lojaId: true },
      orderBy: { loja: { criadoEm: 'asc' } },
    });
    return vinculos.map((v) => v.lojaId);
  });
  cache.set(usuarioId, { lojaIds, ate: Date.now() + CACHE_MS });
  return lojaIds;
}

/**
 * Define a loja de cada requisição autenticada: as lojas do usuário (administrador: todas;
 * cliente: a do cadastro dele) e a escolhida no cabeçalho x-loja-id ("todas" ou ausente =
 * todas as dele, só leitura quando forem mais de uma). Rotas sem login ficam sem contexto.
 */
@Injectable()
export class LojaInterceptor implements NestInterceptor {
  constructor(private prisma: PrismaService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest();
    if (!req.user?.id) return next.handle();

    return from(this.contexto(req)).pipe(
      switchMap(
        (ctx) => new Observable((sub) => comContextoLoja(ctx, () => next.handle().subscribe(sub))),
      ),
    );
  }

  async contexto(req: any): Promise<ContextoLoja> {
    const lojaIds = await this.lojasDoUsuario(req.user.id, req.user.papel);
    if (lojaIds.length === 0) throw new ForbiddenException('Usuário sem acesso a nenhuma loja');

    const pedida = String(req.headers?.[CABECALHO_LOJA] ?? '').trim();
    if (pedida && pedida !== 'todas') {
      if (!lojaIds.includes(pedida)) throw new ForbiddenException('Sem acesso a esta loja');
      return { lojaIds: [pedida], lojaAtual: pedida };
    }
    return { lojaIds, lojaAtual: lojaIds.length === 1 ? lojaIds[0] : null };
  }

  lojasDoUsuario(usuarioId: string, papel: string) {
    return lojasDoUsuario(this.prisma, usuarioId, papel);
  }
}
