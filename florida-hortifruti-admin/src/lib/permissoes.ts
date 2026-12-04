// Visão geral = TV do salão: só Dashboard e Metas, sem nenhuma ação de cadastro
export const ROTAS_VISAO_GERAL = ['/', '/metas']

// Comissões: só administrador e administrativo/financeiro (o supervisor não vê)
export function veComissoes(papel: string | undefined) {
  return papel === 'ADMINISTRADOR' || papel === 'ADMINISTRATIVO'
}

// Contato com clientes: escritório (administrador e financeiro) só consulta, não marca
export function soConsultaContatos(papel: string | undefined) {
  return papel === 'ADMINISTRADOR' || papel === 'ADMINISTRATIVO'
}

// Telas liberadas para o papel; null = sem restrição de tela (admin/administrativo/supervisor)
export function rotasPermitidas(papel: string | undefined): string[] | null {
  if (papel === 'VISAO_GERAL') return ROTAS_VISAO_GERAL
  return null
}
