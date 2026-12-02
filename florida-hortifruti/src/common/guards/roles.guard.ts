import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PapelUsuario } from '@prisma/client';
import { ROLES_KEY, SEM_SUPERVISOR_KEY } from '../decorators/roles.decorator';

// Regra do escopo: vendedor não acessa estoque/financeiro; administrativo tem
// acesso amplo mas não a configurações; administrador tem acesso total.
// Este guard roda DEPOIS do JwtAuthGuard, que já populou request.user.
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const papeisPermitidos = this.reflector.getAllAndOverride<PapelUsuario[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!papeisPermitidos || papeisPermitidos.length === 0) {
      return true; // rota sem restrição de papel
    }

    const { user } = context.switchToHttp().getRequest();
    // Revendedor que também é motorista passa nas rotas liberadas para motorista
    if (user?.motorista && papeisPermitidos.includes(PapelUsuario.MOTORISTA)) return true;
    const semSupervisor = this.reflector.getAllAndOverride<boolean>(SEM_SUPERVISOR_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    // Supervisor (Cesar) tem tudo que o administrador tem, menos as rotas @SemSupervisor
    if (
      !semSupervisor &&
      user?.papel === PapelUsuario.SUPERVISOR &&
      papeisPermitidos.includes(PapelUsuario.ADMINISTRADOR)
    )
      return true;
    return papeisPermitidos.includes(user?.papel);
  }
}
