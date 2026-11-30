import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ErroTela } from './ErroTela'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function Quebra(): never {
  throw new Error("Failed to execute 'removeChild' on 'Node'")
}

it('mostra o erro e recarrega em vez de deixar a tela em branco', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const reload = vi.fn()
  vi.stubGlobal('location', { ...window.location, reload })
  render(
    <ErroTela>
      <Quebra />
    </ErroTela>,
  )
  expect(screen.getByText('Algo deu errado nesta tela')).toBeTruthy()
  expect(screen.getByText(/removeChild/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Recarregar' }))
  expect(reload).toHaveBeenCalled()
  vi.unstubAllGlobals()
})

it('sem erro mostra o conteúdo', () => {
  render(
    <ErroTela>
      <p>ok</p>
    </ErroTela>,
  )
  expect(screen.getByText('ok')).toBeTruthy()
})
