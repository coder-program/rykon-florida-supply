import { SetMetadata } from '@nestjs/common';
import { PapelUsuario } from '@prisma/client';

export const ROLES_KEY = 'roles';

// Uso: @Roles(PapelUsuario.ADMINISTRADOR, PapelUsuario.ADMINISTRATIVO)
export const Roles = (...papeis: PapelUsuario[]) => SetMetadata(ROLES_KEY, papeis);

export const SEM_SUPERVISOR_KEY = 'semSupervisor';

// O supervisor normalmente passa onde o administrador passa; aqui não (ex.: comissões)
export const SemSupervisor = () => SetMetadata(SEM_SUPERVISOR_KEY, true);
