// Visão geral = TV do salão: só Dashboard e Metas, sem nenhuma ação de cadastro
export const ROTAS_VISAO_GERAL = ['/', '/metas']

// Comissões: administrador, administrativo/financeiro e supervisor
export function veComissoes(papel: string | undefined) {
  return papel === 'ADMINISTRADOR' || papel === 'ADMINISTRATIVO' || papel === 'SUPERVISOR'
}

// Abas do Financeiro: o escritório vê todas; o supervisor, recebimentos e comissões
export function podeAbaFinanceiro(papel: string | undefined, aba: string) {
  if (papel === 'ADMINISTRADOR' || papel === 'ADMINISTRATIVO') return true
  return aba === 'receber' || (papel === 'SUPERVISOR' && aba === 'comissoes')
}

// Contato com clientes: só o supervisor
export function veContatos(papel: string | undefined) {
  return papel === 'SUPERVISOR'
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
