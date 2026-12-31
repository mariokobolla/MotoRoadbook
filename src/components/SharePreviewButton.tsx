import { useState } from 'react'
import { Share2 } from 'lucide-react'
import type { Accommodation, CountryInfo, Routepoint, Stage, Trip } from '../types/tour'
import { buildSharePreviewHtml, sharePreviewFileName } from '../lib/sharePreview'
import { downloadText } from '../lib/files'

export function SharePreviewButton({ trip, stages, points, accommodations, countries }: {
  trip: Trip; stages: Stage[]; points: Routepoint[]; accommodations: Accommodation[]; countries: CountryInfo[]
}) {
  const [omitBookingNumbers, setOmitBookingNumbers] = useState(true)
  const [message, setMessage] = useState('')
  function download() {
    try {
      const html = buildSharePreviewHtml(trip, stages, points, accommodations, countries, omitBookingNumbers)
      downloadText(sharePreviewFileName(trip), html, 'text/html;charset=utf-8')
      setMessage('HTML-Vorschau erstellt und Download gestartet. Datei vor dem Teilen kurz prüfen.')
    } catch (error) { setMessage(`Vorschau konnte nicht erstellt werden: ${error instanceof Error ? error.message : String(error)}`) }
  }
  return <div className="share-preview-action">
    <button type="button" className="button secondary" onClick={download}><Share2 size={17} aria-hidden="true" />Vorschau für Mitfahrer (.html) erstellen</button>
    <label className="story-consent"><input type="checkbox" checked={omitBookingNumbers} onChange={(event) => setOmitBookingNumbers(event.target.checked)} /><span>Ohne Buchungsnummern teilen</span></label>
    <p className="feedback" role="status">{message}</p>
  </div>
}
