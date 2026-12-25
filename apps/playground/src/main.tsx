import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@dsh-iui/core/styles.css'
import '@dsh-iui/viz/styles.css'
import '@dsh-iui/pack-bi/styles.css'
import '@dsh-iui/pack-devops/styles.css'
import '@dsh-iui/pack-finance/styles.css'
import '@dsh-iui/pack-product/styles.css'
import '@dsh-iui/pack-amc/styles.css'
import './playground.css'
import { App } from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
