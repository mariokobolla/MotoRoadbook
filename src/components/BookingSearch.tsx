import { useState } from 'react'
import { buildBookingSearchUrl, buildGoogleHotelsUrl, cleanBookingDestination, localCalendarDate } from '../lib/booking'
import { copyToClipboard } from '../lib/clipboard'

export function BookingSearch({ destination, stageDate }: { destination: string; stageDate: string }) {
  const [query, setQuery] = useState(() => cleanBookingDestination(destination)), [mode, setMode] = useState('stage')
  const [message, setMessage] = useState(''), [copyError, setCopyError] = useState('')
  let href = '', hotelsHref = '', error = ''
  try { hotelsHref = buildGoogleHotelsUrl(query); href = buildBookingSearchUrl(query, mode === 'stage' ? stageDate : localCalendarDate()) } catch (reason) { error = reason instanceof Error ? reason.message : String(reason) }
  return <section className="route-exchange" aria-label="Booking.com-Unterkunftssuche"><h3>Unterkunft für die nächste Nacht</h3><div className="story-fields">
    <label className="story-field">Unterkunft, Ort oder Adresse<input value={query} onChange={(event) => { setQuery(event.target.value); setMessage(''); setCopyError('') }} /></label>
    <label className="story-field">Übernachtung suchen für<select value={mode} onChange={(event) => setMode(event.target.value)}><option value="stage">Etappen-Datum ({stageDate})</option><option value="tonight">Heute Abend / Spontan</option></select></label>
  </div><div className="point-actions">{href && <a className="button secondary" href={href} target="_blank" rel="noopener noreferrer" onClick={(event) => { if (mode === 'tonight') event.currentTarget.href = buildBookingSearchUrl(query, localCalendarDate()) }}>Auf Booking.com suchen</a>}
    {hotelsHref && <a className="button secondary" href={hotelsHref} target="_blank" rel="noopener noreferrer">Google Hotels öffnen</a>}
    <button type="button" className="button secondary" disabled={!hotelsHref} onClick={() => {
      setMessage(''); setCopyError('')
      void copyToClipboard(cleanBookingDestination(query)).then(() => setMessage('Suchort kopiert.')).catch((error: unknown) => setCopyError(`Kopieren fehlgeschlagen: ${String(error)}. Suchort oben markieren und manuell kopieren.`))
    }}>Suchort kopieren</button></div>
    {error && <p className="feedback" role="alert">{error}</p>}{copyError && <p className="feedback" role="alert">{copyError}</p>}<p className="feedback" role="status">{message}</p>
    <p className="notice">Link gedrückt halten → Im Browser öffnen, falls die Booking-App alte Daten zeigt. Alternativ Google Hotels nutzen oder den Suchort in die App kopieren.</p>
    <p className="page-hint">Booking: 2 Erwachsene · 1 Zimmer · 1 Nacht. Externe Links übermitteln Suchort (Booking zusätzlich Datum); Google Hotels übernimmt hier keine Daten-/Personenauswahl. Keine automatische Buchung.</p>
  </section>
}
