import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/gabarito'
import '@fontsource-variable/figtree'
import './theme'
import { App } from './App'
import './styles.css'
import './palettes.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
