import { lazy, Suspense, useState } from 'react'
import type { Routepoint } from '../types/tour'

const LocationAdjustModal = lazy(() => import('./LocationAdjustModal'))

export function PositionAdjustButton({ point }: { point: Routepoint }) {
  const [open, setOpen] = useState(false), [message, setMessage] = useState('')
  return <>
    <button type="button" className="button secondary small position-adjust-button" aria-label={`Position justieren: ${point.name}`} onClick={() => { setMessage(''); setOpen(true) }}>Position justieren</button>
    {message && <p className="feedback" role="status">{message}</p>}
    {open && <Suspense fallback={<p role="status">Positionswerkzeug wird geöffnet …</p>}><LocationAdjustModal point={point} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); setMessage('Zielposition lokal gespeichert. Rückgängig ist in dieser Sitzung möglich. GPX, Etappen-km und Unterkünfte bitte prüfen.') }} /></Suspense>}
  </>
}
