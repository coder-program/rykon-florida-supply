import { Component, type ReactNode } from 'react'

// Erro na tela não pode virar página em branco: mostra o motivo e um botão para recarregar
// (o rascunho do pedido fica salvo no aparelho)
export class ErroTela extends Component<{ children: ReactNode }, { erro: Error | null }> {
  state = { erro: null as Error | null }

  static getDerivedStateFromError(erro: Error) {
    return { erro }
  }

  render() {
    if (!this.state.erro) return this.props.children
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gray-50 p-6 text-center">
        <p className="text-lg font-semibold text-gray-900">Algo deu errado nesta tela</p>
        <p className="max-w-sm text-sm text-gray-600">
          Seu pedido em andamento continua salvo. Toque em recarregar para continuar. Se repetir,
          envie um print desta tela para o suporte.
        </p>
        <p className="max-w-sm break-all rounded-lg bg-white px-3 py-2 font-mono text-xs text-red-600">
          {this.state.erro.message}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-xl bg-green-600 px-5 py-3 font-semibold text-white"
        >
          Recarregar
        </button>
      </div>
    )
  }
}
