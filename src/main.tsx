import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { AppErrorBoundary, StartupError } from './components/AppErrorBoundary'
import { db } from './db/database'
import './index.css'

const root = createRoot(document.getElementById('root')!)
db.open().then(() => {
  root.render(<StrictMode><AppErrorBoundary><App /></AppErrorBoundary></StrictMode>)
}).catch((error: unknown) => {
  console.error('MotoRoadbook-Datenbank konnte nicht geöffnet werden.', error)
  root.render(<StartupError message={error instanceof Error ? error.message : String(error)} />)
})
