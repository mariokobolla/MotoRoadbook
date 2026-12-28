import { useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { Dialog } from './Dialog'
import { saveStage } from '../db/planning'
import { formatKm, stageLabels } from '../lib/format'
import { averageSpeedFromDuration } from '../lib/drivingTime'
import { addCalendarDays } from '../lib/stageCutter'
import type { Accommodation, Routepoint, Stage, Trip } from '../types/tour'

export function StageForm({ trip, stages, stage, points, accommodations, onClose, onSaved }: {
  trip: Trip; stages: Stage[]; stage?: Stage; points: Routepoint[]; accommodations: Accommodation[]; onClose: () => void; onSaved: (id: string) => void
}) {
  const [form, setForm] = useState(() => {
    const day = Math.max(0, ...stages.map((item) => item.dayNumber)) + 1
    return {
      dayNumber: stage?.dayNumber.toString() ?? day.toString(), date: stage?.date ?? addCalendarDays(trip.startDate, day - 1),
      title: stage?.title ?? '', type: stage?.type ?? 'tour', start: stage?.startAccommodationId ?? '', end: stage?.endAccommodationId ?? '',
      departureTime: stage ? stage.departureTime ?? '' : '09:00', sunsetTime: stage?.sunsetTime ?? '',
      averageSpeedKmh: stage?.averageSpeedKmh.toString() ?? '45', estimatedDistanceKm: stage?.estimatedDistanceKm.toString() ?? '0',
      kurvigerUrl: stage?.kurvigerUrl ?? '', notes: stage?.notes ?? '', routepointIds: [...(stage?.routepointIds ?? [])],
      ferryOperator: stage?.ferry?.operator ?? '', ferryRoute: stage?.ferry?.route ?? '', checkIn: stage?.ferry?.checkInTime ?? '',
      ferryDeparture: stage?.ferry?.departureTime ?? '', ticket: stage?.ferry?.ticketNumber ?? '', ferryNotes: stage?.ferry?.notes ?? '',
    }
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [duration, setDuration] = useState('')
  let calibratedSpeed: number | undefined, durationError = ''
  if (duration.trim()) {
    try { calibratedSpeed = averageSpeedFromDuration(Number(form.estimatedDistanceKm), duration) } catch (error) { durationError = error instanceof Error ? error.message : String(error) }
  }
  function move(index: number, offset: number) {
    const ids = [...form.routepointIds]
    const id = ids.splice(index, 1)[0]!
    ids.splice(index + offset, 0, id)
    setForm({ ...form, routepointIds: ids })
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const saved: Stage = {
        ...stage, id: stage?.id ?? crypto.randomUUID(), tripId: trip.id, dayNumber: Number(form.dayNumber), date: form.date,
        title: form.title, type: form.type, averageSpeedKmh: duration.trim() ? averageSpeedFromDuration(Number(form.estimatedDistanceKm), duration) : Number(form.averageSpeedKmh), estimatedDistanceKm: Number(form.estimatedDistanceKm),
        routepointIds: form.routepointIds, notes: form.notes,
      }
      delete saved.startAccommodationId; delete saved.endAccommodationId; delete saved.departureTime; delete saved.sunsetTime; delete saved.kurvigerUrl; delete saved.ferry
      if (form.start) saved.startAccommodationId = form.start
      if (form.end) saved.endAccommodationId = form.end
      if (form.departureTime) saved.departureTime = form.departureTime
      if (form.sunsetTime) saved.sunsetTime = form.sunsetTime
      if (form.kurvigerUrl.trim()) saved.kurvigerUrl = form.kurvigerUrl.trim()
      if (form.type === 'ferry') saved.ferry = {
        operator: form.ferryOperator, route: form.ferryRoute, notes: form.ferryNotes,
        ...(form.checkIn ? { checkInTime: form.checkIn } : {}), ...(form.ferryDeparture ? { departureTime: form.ferryDeparture } : {}), ...(form.ticket ? { ticketNumber: form.ticket } : {}),
      }
      await saveStage(saved, !stage)
      onSaved(saved.id)
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
  }
  return <Dialog title={stage ? 'Etappe bearbeiten' : 'Neue Etappe anlegen'} onClose={onClose} busy={busy} wide><form onSubmit={submit}><fieldset disabled={busy} className="story-fields">
    <div className="story-input-grid"><label className="story-field">Tag-Nummer<input type="number" step="1" min="1" required value={form.dayNumber} onChange={(event) => setForm({ ...form, dayNumber: event.target.value })} /></label><label className="story-field">Datum<input type="date" required value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></label></div>
    <label className="story-field">Titel<input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
    <label className="story-field">Etappentyp<select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as Stage['type'] })}>{Object.entries(stageLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
    <div className="story-input-grid">{(['start', 'end'] as const).map((field) => <label className="story-field" key={field}>{field === 'start' ? 'Start-Unterkunft' : 'Ziel-Unterkunft'}<select value={form[field]} onChange={(event) => setForm({ ...form, [field]: event.target.value })}><option value="">Noch offen</option>{accommodations.map((stay) => <option value={stay.id} key={stay.id}>{stay.name}</option>)}</select></label>)}</div>
    <div className="story-input-grid"><label className="story-field">Abfahrtszeit<input type="time" value={form.departureTime} onChange={(event) => setForm({ ...form, departureTime: event.target.value })} /></label><label className="story-field">Sonnenuntergang (Ortszeit, optional)<input type="time" value={form.sunsetTime} onChange={(event) => setForm({ ...form, sunsetTime: event.target.value })} /></label></div>
    <div className="story-input-grid"><label className="story-field">Durchschnittsgeschwindigkeit km/h<input type="number" step="any" min="0" required disabled={!!duration.trim()} value={calibratedSpeed ?? form.averageSpeedKmh} onChange={(event) => setForm({ ...form, averageSpeedKmh: event.target.value })} /></label><label className="story-field">Geschätzte Distanz km<input type="number" step="any" min="0" required disabled={!!stage?.importedTrack} value={form.estimatedDistanceKm} onChange={(event) => setForm({ ...form, estimatedDistanceKm: event.target.value })} /></label></div>
    <label className="story-field">Kurviger-Fahrzeit (HH:MM, optional)<input type="text" placeholder="05:20" value={duration} onChange={(event) => setDuration(event.target.value)} /></label>
    <p className="page-hint">Reine Fahrzeit ohne Stopps. Mit Eingabe wird der Durchschnitt aus den Kilometern berechnet und ungerundet gespeichert{calibratedSpeed !== undefined ? `: ${formatKm(calibratedSpeed)} km/h` : ''}. Leer lassen behält den manuellen Durchschnitt. Verweildauern kommen zusätzlich dazu; keine Kurviger-Segmentfahrzeiten.</p>
    {durationError && <p className="notice error" role="alert">{durationError}</p>}
    {stage?.importedTrack && <p className="notice">{stage.importedTrack.partial ? 'Die Distanz enthält berechnete und geschätzte Abschnitte.' : stage.importedTrack.distanceSource ? 'Die Distanz stammt aus einer berechneten Straßenroute.' : 'Die Distanz stammt aus einer importierten GPX-Spur.'} Für manuelle Kilometer zuerst im Planer „GPX-Spur entfernen“. Geänderte Ziele oder Unterkünfte berechnen die gespeicherte Geometrie nicht neu.</p>}
    <label className="story-field">Kurviger-URL (optional)<input type="url" value={form.kurvigerUrl} onChange={(event) => setForm({ ...form, kurvigerUrl: event.target.value })} /></label>
    <fieldset className="stage-point-picker"><legend>Ziele dieser Etappe</legend>{points.map((point) => <label key={point.id}><input type="checkbox" checked={form.routepointIds.includes(point.id)} onChange={(event) => setForm({ ...form, routepointIds: event.target.checked ? [...form.routepointIds, point.id] : form.routepointIds.filter((id) => id !== point.id) })} />{point.name}</label>)}</fieldset>
    {form.routepointIds.length > 0 && <ol className="stage-point-order" aria-label="Reihenfolge der Etappenziele">{form.routepointIds.map((id, index) => <li key={`${id}-${index}`}><span>{index + 1}. {points.find((point) => point.id === id)?.name ?? 'Fehlendes Ziel – bitte abwählen'}</span><button type="button" className="icon-button" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Etappenziel ${index + 1} nach oben`}><ArrowUp size={17} /></button><button type="button" className="icon-button" disabled={index === form.routepointIds.length - 1} onClick={() => move(index, 1)} aria-label={`Etappenziel ${index + 1} nach unten`}><ArrowDown size={17} /></button></li>)}</ol>}
    {form.type === 'ferry' && <fieldset className="story-fields ferry-fields"><legend>Fährinformationen</legend>
      <div className="story-input-grid"><label className="story-field">Fährbetreiber<input value={form.ferryOperator} onChange={(event) => setForm({ ...form, ferryOperator: event.target.value })} /></label><label className="story-field">Fährroute<input value={form.ferryRoute} onChange={(event) => setForm({ ...form, ferryRoute: event.target.value })} /></label></div>
      <div className="story-input-grid"><label className="story-field">Fähre Check-in<input type="time" value={form.checkIn} onChange={(event) => setForm({ ...form, checkIn: event.target.value })} /></label><label className="story-field">Fähre Abfahrt<input type="time" value={form.ferryDeparture} onChange={(event) => setForm({ ...form, ferryDeparture: event.target.value })} /></label></div>
      <label className="story-field">Ticket-Nummer<input value={form.ticket} onChange={(event) => setForm({ ...form, ticket: event.target.value })} /></label><label className="story-field">Fährnotizen<textarea rows={2} value={form.ferryNotes} onChange={(event) => setForm({ ...form, ferryNotes: event.target.value })} /></label>
    </fieldset>}
    {stage?.ferry && form.type !== 'ferry' && <p className="notice">Beim Speichern mit einem anderen Typ werden die bisherigen Fährdetails entfernt.</p>}
    <label className="story-field">Etappennotizen<textarea rows={4} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
    <p className="page-hint">Der Reisezeitraum wird bei Bedarf erweitert, nicht verkürzt. Bei Zieländerungen werden veraltete Story-Auswahl-IDs entfernt; vorhandene Story-Texte bleiben erhalten und sollten geprüft werden. Distanz und Unterkünfte werden nicht automatisch neu berechnet.</p>
    </fieldset>{error && <p className="notice error" role="alert">{error}</p>}<div className="dialog-actions"><button className="button secondary" type="button" disabled={busy} onClick={onClose}>Abbrechen</button><button className="button primary" disabled={busy || !!durationError}>{busy ? 'Speichert …' : 'Etappe speichern'}</button></div>
  </form></Dialog>
}
