import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErroTela } from './components/ErroTela'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErroTela>
      <App />
    </ErroTela>
  </StrictMode>,
)
