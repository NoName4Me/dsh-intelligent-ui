import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@dsh-iui/core/styles.css'
import '@dsh-iui/pack-bi/styles.css'
import '@dsh-iui/pack-devops/styles.css'
import './playground.css'
import { App } from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
