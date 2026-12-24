import { useId, useRef, useState } from 'react'
import { parseCoordinateInput } from '../lib/gpsParse'
import type { Coordinates } from '../lib/geo'

export function SmartGpsInput({ onCoordinates, disabled = false, onValidityChange }: { onCoordinates: (coordinates: Coordinates) => void; disabled?: boolean; onValidityChange?: (valid: boolean) => void }) {
  const hint = useId()
  const field = useRef<HTMLTextAreaElement>(null)
  const [input, setInput] = useState(''), [error, setError] = useState(''), [message, setMessage] = useState('')
  const [reading, setReading] = useState(false)
  function apply(value: string) {
    setInput(value); setMessage('')
    const position = parseCoordinateInput(value)
    const valid = !value.trim() || !!position
    field.current?.setCustomValidity(valid ? '' : 'Bitte gültige GPS-Koordinaten einfügen oder dieses Feld leeren.')
    onValidityChange?.(valid)
    if (!position) {
      setError(value.trim() ? 'Keine gültigen Koordinaten erkannt. Bitte lat, lon mit Dezimalpunkt oder eine vollständige Google-Maps-URL verwenden.' : '')
      return
    }
    setError(''); onCoordinates(position)
    setMessage(`GPS übernommen: ${position.lat}, ${position.lon}. Noch nicht gespeichert.`)
  }
  async function paste() {
    setReading(true); setError(''); setMessage('')
    try {
      if (!navigator.clipboard?.readText) throw new Error('Dieser Browser bietet keinen Zugriff auf die Zwischenablage. Bitte manuell in das GPS-Feld einfügen.')
      apply(await navigator.clipboard.readText())
    } catch (error) {
      setError(`Zwischenablage konnte nicht gelesen werden: ${error instanceof Error ? error.message : String(error)}. Manuelles Einfügen bleibt möglich.`)
    } finally { setReading(false) }
  }
  return <div className="smart-gps">
    <label className="story-field">Smart GPS Paste<textarea ref={field} rows={2} value={input} disabled={disabled || reading} aria-describedby={hint} aria-invalid={!!error} placeholder="42.700098, 22.327012 oder Google-Maps-URL" onChange={(event) => apply(event.target.value)} /></label>
    <p id={hint} className="page-hint">Breite zuerst, dann Länge; Komma, Semikolon, Leerzeichen oder neue Zeile als Trenner. Google-Maps-@-Werte bezeichnen den Kartenausschnitt, nicht zwingend den POI. Kurzlinks zuerst in Maps öffnen; keine automatische Online-Auflösung.</p>
    <button className="button secondary small" type="button" disabled={disabled || reading} onClick={() => { void paste() }}>{reading ? 'Liest Zwischenablage …' : 'Aus Zwischenablage einfügen'}</button>
    {error && <p className="notice error" role="alert">{error}</p>}
    <p className="feedback" role="status">{message}</p>
  </div>
}
