import { App, type OctoApi } from '@octo/ui'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@octo/ui/styles.css'

declare global {
  interface Window {
    octo: OctoApi
  }
}

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App api={window.octo} />
    </StrictMode>,
  )
}
