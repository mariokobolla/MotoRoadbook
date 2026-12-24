import { useState } from 'react'
import { buildBookingSearchUrl, localCalendarDate } from '../lib/booking'

export function BookingSearch({ destination, stageDate }: { destination: string; stageDate: string }) {
  const [query, setQuery] = useState(destination), [mode, setMode] = useState('stage')
  let href = '', error = ''
  try { href = buildBookingSearchUrl(query, mode === 'stage' ? stageDate : localCalendarDate()) } catch (reason) { error = reason instanceof Error ? reason.message : String(reason) }
  return <section className="route-exchange" aria-label="Booking.com-Unterkunftssuche"><h3>Unterkunft für die nächste Nacht</h3><div className="story-fields">
    <label className="story-field">Unterkunft, Ort oder Adresse<input value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    <label className="story-field">Übernachtung suchen für<select value={mode} onChange={(event) => setMode(event.target.value)}><option value="stage">Etappen-Datum ({stageDate})</option><option value="tonight">Heute Abend / Spontan</option></select></label>
  </div>{href && <a className="button secondary" href={href} target="_blank" rel="noopener noreferrer" onClick={(event) => { if (mode === 'tonight') event.currentTarget.href = buildBookingSearchUrl(query, localCalendarDate()) }}>Auf Booking.com suchen</a>}
    {error && <p className="feedback" role="alert">{error}</p>}<p className="page-hint">Ziel-Unterkunft oder Suchort · 2 Erwachsene · 1 Zimmer · 1 Nacht. Öffnet Booking.com online und übermittelt Suchort und Datum. Keine automatische Buchung.</p>
  </section>
}
