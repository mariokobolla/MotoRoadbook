import { useState, type FormEvent } from 'react'
import { Dialog } from './Dialog'
import { categoryLabels } from '../lib/format'
import { mapsCheckUrl, validCoordinates } from '../lib/geo'
import { parseIdeaValues } from '../lib/ideaImport'
import { saveRoutepoint } from '../db/planning'
import type { Routepoint } from '../types/tour'
import { SmartGpsInput } from './SmartGpsInput'

export function RoutepointForm({ tripId, point, onClose, onSaved }: { tripId: string; point?: Routepoint; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState(() => ({
    name: point?.name ?? '', category: point?.category ?? 'sight', lat: point?.lat.toString() ?? '', lon: point?.lon.toString() ?? '',
    stayMinutes: point?.stayMinutes.toString() ?? '30', description: point?.description ?? '', wikipediaUrl: point?.wikipediaUrl ?? '',
    roadSurface: point?.roadSurface ?? 'unknown', roadConditionNote: point?.roadConditionNote ?? '',
    sourceUrl: point?.sourceUrl ?? '', sourceYear: point?.sourceYear?.toString() ?? '',
  }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const coordinates = { lat: Number(form.lat), lon: Number(form.lon) }
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const checked = parseIdeaValues([form])[0]!
      const saved: Routepoint = { ...point, ...checked, id: point?.id ?? crypto.randomUUID(), tripId, links: point?.links ?? [] }
      for (const field of ['wikipediaUrl', 'roadSurface', 'roadConditionNote', 'sourceUrl', 'sourceYear'] as const) {
        if (checked[field] === undefined || checked[field] === '') delete saved[field]
      }
      await saveRoutepoint(saved, !point)
      onSaved()
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
  }
  return <Dialog title={point ? 'Ziel bearbeiten' : 'Neues Ziel anlegen'} onClose={onClose} busy={busy}><form onSubmit={submit}>
    <fieldset className="story-fields" disabled={busy}>
      <label className="story-field">Name<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
      <label className="story-field">Kategorie<select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value as Routepoint['category'] })}>{Object.entries(categoryLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
      <SmartGpsInput disabled={busy} onCoordinates={({ lat, lon }) => setForm((current) => ({ ...current, lat: String(lat), lon: String(lon) }))} />
      <div className="story-input-grid"><label className="story-field">Breitengrad (lat)<input type="number" step="any" min="-90" max="90" required value={form.lat} onChange={(event) => setForm({ ...form, lat: event.target.value })} /></label><label className="story-field">Längengrad (lon)<input type="number" step="any" min="-180" max="180" required value={form.lon} onChange={(event) => setForm({ ...form, lon: event.target.value })} /></label></div>
      <label className="story-field">Verweildauer in Minuten<input type="number" step="any" min="0" required value={form.stayMinutes} onChange={(event) => setForm({ ...form, stayMinutes: event.target.value })} /></label>
      <label className="story-field">Warum bin ich hier / Was gibt es zu sehen?<textarea rows={4} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
      <label className="story-field">Straßenbelag<select value={form.roadSurface} onChange={(event) => setForm({ ...form, roadSurface: event.target.value as NonNullable<Routepoint['roadSurface']> })}><option value="unknown">Unbekannt</option><option value="asphalt">Asphalt</option><option value="mixed">Gemischt / schlecht</option><option value="gravel">Schotter / Offroad – Warnung!</option></select></label>
      <label className="story-field">Belag / Zustand (optional)<textarea rows={2} value={form.roadConditionNote} onChange={(event) => setForm({ ...form, roadConditionNote: event.target.value })} /></label>
      <div className="story-input-grid"><label className="story-field">Quellen-URL (optional)<input type="url" value={form.sourceUrl} onChange={(event) => setForm({ ...form, sourceUrl: event.target.value })} /></label><label className="story-field">Quellenjahr (optional)<input type="number" min="1900" max="9999" step="1" value={form.sourceYear} onChange={(event) => setForm({ ...form, sourceYear: event.target.value })} /></label></div>
      <label className="story-field">Wikipedia-URL (optional)<input type="url" value={form.wikipediaUrl} onChange={(event) => setForm({ ...form, wikipediaUrl: event.target.value })} /></label>
      {form.lat.trim() && form.lon.trim() && validCoordinates(coordinates) && <a className="external-link" target="_blank" rel="noopener noreferrer" href={mapsCheckUrl(coordinates)}>Maps-Check für diese Koordinaten</a>}
    </fieldset>
    {error && <p className="notice error" role="alert">{error}</p>}
    <div className="dialog-actions"><button className="button secondary" type="button" disabled={busy} onClick={onClose}>Abbrechen</button><button className="button primary" disabled={busy}>{busy ? 'Speichert …' : 'Ziel speichern'}</button></div>
  </form></Dialog>
}
