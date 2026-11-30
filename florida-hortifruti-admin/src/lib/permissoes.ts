// Visão geral = TV do salão: só Dashboard e Metas, sem nenhuma ação de cadastro
export const ROTAS_VISAO_GERAL = ['/', '/metas']

// Telas liberadas para o papel; null = sem restrição de tela (admin/administrativo/supervisor)
export function rotasPermitidas(papel: string | undefined): string[] | null {
  if (papel === 'VISAO_GERAL') return ROTAS_VISAO_GERAL
  return null
}
