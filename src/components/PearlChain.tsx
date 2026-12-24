import { lazy, Suspense, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Check, Save, Scissors, WandSparkles } from 'lucide-react'
import type { PearlChainPlan, Routepoint, Stage, StageCuttingOptions, Trip } from '../types/tour'
import { estimatedRoadKm, mapsCheckUrl, nearestNeighbor, validCoordinates } from '../lib/geo'
import { addCalendarDays, automaticCuts, previewDays } from '../lib/stageCutter'
import { formatDate, formatKm as km, formatMinutes } from '../lib/format'
import { formatArrivalTime } from '../lib/sunset'
import { adoptPearlChain, savePearlChain } from '../db/planning'
import { ConfirmDialog } from './Dialog'
import type { GuardianPosition } from '../lib/tourGuardian'
import { PositionAdjustButton } from './PositionAdjustButton'

const RouteMap = lazy(() => import('./RouteMap'))

const defaultOptions: StageCuttingOptions = {
  mode: 'distance', maxKm: 200, maxDrivingMinutes: 240, averageSpeedKmh: 45,
  departureTime: '09:00', sunsetTime: '18:43', sunsetBufferMinutes: 30,
}

export function PearlChain({ trip, points, stages, onPlan, gpsPosition }: { trip: Trip; points: Routepoint[]; stages: Stage[]; onPlan: (id?: string) => void; gpsPosition?: GuardianPosition }) {
  const [plan, setPlan] = useState<PearlChainPlan>(() => trip.pearlChain ?? {
    pointIds: points.map((point) => point.id), cutAfterPointIds: [], options: { ...defaultOptions },
  })
  const [dirty, setDirty] = useState(!trip.pearlChain)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState<Stage[] | null>(null)
  const [adoptedId, setAdoptedId] = useState('')
  const ordered = useMemo(() => {
    const byId = new Map(points.map((point) => [point.id, point]))
    return plan.pointIds.flatMap((id) => { const point = byId.get(id); return point ? [point] : [] })
  }, [points, plan.pointIds])
  const preview = useMemo(() => {
    try {
      if (ordered.length !== plan.pointIds.length) throw new Error('Ein ausgewähltes Ziel fehlt inzwischen. Auswahl korrigieren oder die Perlenkette erneut öffnen.')
      return { days: previewDays(ordered, plan.cutAfterPointIds, plan.options), error: '' }
    } catch (reason) { return { days: [], error: reason instanceof Error ? reason.message : String(reason) } }
  }, [ordered, plan])
  const startId = plan.startPointId ?? plan.pointIds[0] ?? ''
  function update(next: PearlChainPlan, feedback = '') {
    setPlan(next)
    setDirty(true)
    setError('')
    setMessage(feedback)
  }
  function changeOrder(ids: string[]) {
    const next = { ...plan, pointIds: ids, cutAfterPointIds: [] }
    if (ids.length) next.startPointId = ids[0]!
    else delete next.startPointId
    if (next.endPointId && (!ids.includes(next.endPointId) || next.endPointId === ids[0])) delete next.endPointId
    update(next, 'Reihenfolge / Auswahl geändert. Schnittmarken zurückgesetzt; danach erneut in Tage schneiden.')
  }
  function togglePoint(id: string) {
    if (plan.pointIds.includes(id)) changeOrder(plan.pointIds.filter((value) => value !== id))
    else {
      const ids = [...plan.pointIds]
      ids.splice(plan.endPointId ? Math.max(0, ids.length - 1) : ids.length, 0, id)
      changeOrder(ids)
    }
  }
  function endpoint(id: string, field: 'startPointId' | 'endPointId') {
    const ids = plan.pointIds.filter((value) => value !== id)
    if (id) {
      if (field === 'startPointId') ids.unshift(id)
      else ids.push(id)
    }
    const next = { ...plan, pointIds: id ? ids : plan.pointIds, cutAfterPointIds: [] }
    if (id) next[field] = id
    else delete next[field]
    update(next, 'Start / Ziel aktualisiert. Schnittmarken zurückgesetzt.')
  }
  function canMove(index: number, target: number) {
    const fixed = [startId, plan.endPointId]
    return target >= 0 && target < ordered.length && !fixed.includes(ordered[index]?.id) && !fixed.includes(ordered[target]?.id)
  }
  function move(index: number, target: number) {
    const ids = [...plan.pointIds]
    const id = ids.splice(index, 1)[0]!
    ids.splice(target, 0, id)
    changeOrder(ids)
  }
  function sort() {
    try {
      if (ordered.length !== plan.pointIds.length) throw new Error('Ein ausgewähltes Ziel fehlt. Bitte die Auswahl korrigieren.')
      changeOrder(nearestNeighbor(ordered, startId || undefined, plan.endPointId).map((point) => point.id))
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
  }
  function cutAutomatically() {
    try {
      if (preview.error) throw new Error(preview.error)
      update({ ...plan, cutAfterPointIds: automaticCuts(ordered, plan.options) }, 'Automatische Schnittmarken gesetzt. Lange Einzelverbindungen bleiben erhalten und werden bei Überschreitung gewarnt.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
  }
  async function save() {
    setBusy(true); setError('')
    try { await savePearlChain(trip.id, plan); setDirty(false); setMessage('Perlenkette einschließlich Richtwerten und Schnittmarken auf diesem Gerät gespeichert.') } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
  }
  async function adopt(expected: Stage[], confirmed: boolean) {
    setBusy(true); setError('')
    try {
      const created = await adoptPearlChain(trip.id, plan, expected, confirmed)
      setConfirmation(null); setDirty(false); setAdoptedId(created[0]!.id)
      setMessage(`${created.length} Etappen mit verketteten Platzhalter-Unterkünften gespeichert. Frühere Unterkünfte und Buchungen bleiben erhalten.`)
    } finally { setBusy(false) }
  }
  const totalKm = preview.days.reduce((sum, day) => sum + day.distanceKm, 0)
  return <div className="pearl-workspace">
    <fieldset disabled={busy} className="pearl-controls">
      <div className="manager-toolbar"><button className="button secondary" onClick={() => { void save() }} disabled={!!preview.error}><Save size={17} aria-hidden="true" />Perlenkette speichern</button><span className="draft-state">{dirty ? 'Ungespeicherte Planung' : <><Check size={15} aria-hidden="true" />Auf diesem Gerät gespeichert</>}</span></div>
      <p className="feedback" role="status">{message}</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <details className="panel pearl-selection"><summary>Ziele auswählen · {ordered.length} von {points.length}</summary><div className="manager-toolbar"><button className="button secondary small" onClick={() => {
        const ids = points.map((point) => point.id)
        const next: PearlChainPlan = { pointIds: ids, cutAfterPointIds: [], options: plan.options }
        if (ids[0]) next.startPointId = ids[0]
        update(next, 'Alle Ziele ausgewählt. Start, Ziel und Schnitte bitte neu planen.')
      }}>Alle Ziele auswählen</button><button className="button secondary small" onClick={() => changeOrder([])}>Auswahl leeren</button></div><div className="pearl-checkboxes">{points.map((point) => <label key={point.id}><input type="checkbox" checked={plan.pointIds.includes(point.id)} onChange={() => togglePoint(point.id)} />{point.name}</label>)}</div></details>
      <div className="pearl-layout">
        <div className="pearl-map"><Suspense fallback={<p className="page-hint" role="status">Karte wird geöffnet …</p>}><RouteMap points={ordered} {...(gpsPosition ? { gpsPosition } : {})} /></Suspense></div>
        <section className="panel pearl-list-panel" aria-label="Sortierbare Perlenkette"><div className="section-title"><h2>Deine Perlenkette</h2><span className="badge">{km(totalKm)} km geschätzt</span></div>
          <div className="story-input-grid">
            <label className="story-field">Startpunkt<select disabled={!ordered.length} value={startId} onChange={(event) => endpoint(event.target.value, 'startPointId')}>{!ordered.length && <option value="">Zuerst Ziele auswählen</option>}{ordered.map((point) => <option key={point.id} value={point.id} disabled={point.id === plan.endPointId}>{point.name}</option>)}</select></label>
            <label className="story-field">Fester Zielpunkt (optional)<select value={plan.endPointId ?? ''} disabled={ordered.length < 2} onChange={(event) => endpoint(event.target.value, 'endPointId')}><option value="">Kein festes Ziel</option>{ordered.map((point) => <option key={point.id} value={point.id} disabled={point.id === startId}>{point.name}</option>)}</select></label>
          </div>
          <button className="button secondary chain-sort" disabled={ordered.length < 2} onClick={sort}><WandSparkles size={17} aria-hidden="true" />Perlenkette geografisch sortieren</button>
          <p className="page-hint">Nearest Neighbor: jeweils das geografisch nächste freie Ziel. Start und festes Ziel bleiben erhalten; keine Garantie für die kürzeste oder tatsächlich befahrbare Route.</p>
          {!ordered.length && <p className="empty-state">Oben Ziele auswählen oder zuerst im Ziele-Pool anlegen / importieren.</p>}
          <ol className="pearl-list">{ordered.map((point, index) => {
            const previous = ordered[index - 1]
            const legKm = previous && validCoordinates(previous) && validCoordinates(point) ? estimatedRoadKm(previous, point) : undefined
            const cut = plan.cutAfterPointIds.includes(point.id)
            return <li key={point.id}>{previous && <div className="pearl-leg">{legKm === undefined ? 'Verbindung nicht schätzbar: GPS prüfen.' : `↳ ca. ${km(legKm)} km Straße · ${plan.options.averageSpeedKmh > 0 ? formatMinutes(legKm / plan.options.averageSpeedKmh * 60) : 'Geschwindigkeit fehlt'} Fahrzeit`}</div>}<div className="pearl-point"><span className="pearl-number">{index + 1}</span><div className="pearl-point-copy"><strong>{point.name}</strong><small>lat {point.lat}, lon {point.lon} · {point.stayMinutes} Min. Aufenthalt</small>{validCoordinates(point) && <a className="external-link" target="_blank" rel="noopener noreferrer" href={mapsCheckUrl(point)}>Maps-Check</a>}<PositionAdjustButton point={point} /></div><div className="pearl-move"><button className="icon-button" disabled={!canMove(index, index - 1)} aria-label={`${point.name} nach oben`} onClick={() => move(index, index - 1)}><ArrowUp size={17} /></button><button className="icon-button" disabled={!canMove(index, index + 1)} aria-label={`${point.name} nach unten`} onClick={() => move(index, index + 1)}><ArrowDown size={17} /></button></div></div>{index < ordered.length - 1 && <button className={`cut-button ${cut ? 'is-cut' : ''}`} aria-pressed={cut} aria-label={cut ? `Schnitt nach ${point.name} entfernen` : `Hier neuen Tag schneiden nach ${point.name}`} onClick={() => update({ ...plan, cutAfterPointIds: cut ? plan.cutAfterPointIds.filter((id) => id !== point.id) : [...plan.cutAfterPointIds, point.id] }, 'Manuelle Schnittmarken geändert.')}><Scissors size={15} aria-hidden="true" />{cut ? 'Tag endet hier · Schnitt entfernen' : 'Hier neuen Tag schneiden'}</button>}</li>
          })}</ol>
        </section>
      </div>
      <section className="panel cutter-panel"><div className="section-title"><div><span className="eyebrow">ETAPPEN-SCHNEIDER</span><h2>In Tage schneiden</h2></div></div>
        <div className="cutter-options">
          <label className="story-field">Schnitt-Richtwert<select value={plan.options.mode} onChange={(event) => update({ ...plan, options: { ...plan.options, mode: event.target.value as StageCuttingOptions['mode'] } })}><option value="distance">Maximale Kilometer pro Tag</option><option value="drivingTime">Maximale reine Fahrzeit pro Tag</option></select></label>
          {plan.options.mode === 'distance' ? <label className="story-field">Max. km pro Tag<input type="number" step="any" min="1" value={plan.options.maxKm} onChange={(event) => update({ ...plan, options: { ...plan.options, maxKm: Number(event.target.value) } })} /></label> : <label className="story-field">Max. Fahrzeit in Minuten<input type="number" min="1" step="any" value={plan.options.maxDrivingMinutes} onChange={(event) => update({ ...plan, options: { ...plan.options, maxDrivingMinutes: Number(event.target.value) } })} /></label>}
          <label className="story-field">Angenommene km/h<input type="number" min="1" step="any" value={plan.options.averageSpeedKmh} onChange={(event) => update({ ...plan, options: { ...plan.options, averageSpeedKmh: Number(event.target.value) } })} /></label>
          <label className="story-field">Tägliche Abfahrtszeit<input type="time" value={plan.options.departureTime} onChange={(event) => update({ ...plan, options: { ...plan.options, departureTime: event.target.value } })} /></label>
          <label className="story-field">Sonnenuntergang (Ortszeit-Richtwert)<input type="time" value={plan.options.sunsetTime} onChange={(event) => update({ ...plan, options: { ...plan.options, sunsetTime: event.target.value } })} /></label>
          <label className="story-field">Wunsch-Puffer vor Sonnenuntergang (Min.)<input type="number" min="0" step="any" value={plan.options.sunsetBufferMinutes} onChange={(event) => update({ ...plan, options: { ...plan.options, sunsetBufferMinutes: Number(event.target.value) } })} /></label>
        </div>
        <p className="page-hint">Sonnenuntergang ist ein manuell zu prüfender Ortszeit-Richtwert für alle Tage, keine astronomische Berechnung. Die Ankunft enthält Fahrzeit und Aufenthalte, aber keine Grenzen, Fähren, Staus oder Zeitzonenwechsel. Unter 30 Min. Tageslicht wird unabhängig vom Wunsch-Puffer immer gewarnt. Nach Änderungen der Richtwerte ggf. neu automatisch schneiden.</p>
        {preview.error && <p className="notice error" role="alert">{preview.error}</p>}
        <button className="button secondary" disabled={!ordered.length || !!preview.error} onClick={cutAutomatically}><Scissors size={17} aria-hidden="true" />Automatisch in Tage schneiden</button>
        <p className="page-hint">Luftlinie × 1,35 ist nur eine grobe Straßen-Schätzung. Mehr Zwischenpunkte verbessern die Planung; Gebirge, Wasser und unpassierbare Grenzen werden nicht erkannt. Eine zu lange Einzelverbindung kann nicht geteilt werden: weitere Zwischenziele ergänzen.</p>
        <p className="page-hint">Ein Schnitt beendet den Tag am vorherigen Punkt. Die Verbindung zum nächsten Punkt zählt zum Folgetag. Der Grenzpunkt wird zur Start-Unterkunft des Folgetags, sein Aufenthalt jedoch nur einmal gezählt. Deshalb kann Tag 1 bei einem Schnitt direkt nach dem Start 0 km haben. Echte Unterkunftswege fehlen in der Schätzung.</p>
        <div className="day-preview-grid" aria-label="Vorschau der Tagesetappen">{preview.days.map((day) => <article className={`day-preview ${day.warnings.length ? 'has-warning' : ''}`} key={day.dayNumber}><h3>Tag {day.dayNumber} <span>{formatDate(addCalendarDays(trip.startDate, day.dayNumber - 1))}</span></h3><strong>{day.start.name} → {day.end.name}</strong><p>ca. {km(day.distanceKm)} km · {formatMinutes(day.drivingMinutes)} Fahrt · {formatMinutes(day.stopMinutes)} Stopps</p><p>Ankunft {formatArrivalTime(day.arrivalMinutes)} · Sonnenuntergang {plan.options.sunsetTime}</p><p>{day.daylightBufferMinutes} Min. Tageslicht-Puffer</p>{day.warnings.length > 0 && <ul role="alert">{day.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}</article>)}</div>
        <div className="story-actions"><button className="button primary" disabled={!preview.days.length || !!preview.error} onClick={() => {
          if (stages.length) setConfirmation(stages)
          else void adopt(stages, false).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)))
        }}><Scissors size={17} aria-hidden="true" />Als Etappen in Reise übernehmen</button>{adoptedId && <button className="button secondary" onClick={() => onPlan(adoptedId)}>Zuletzt erzeugte Etappen ansehen</button>}</div>
      </section>
    </fieldset>
    {confirmation && <ConfirmDialog title="Vorhandene Etappen ersetzen?" confirmLabel="Etappen jetzt ersetzen" onClose={() => setConfirmation(null)} onConfirm={() => adopt(confirmation, true)}><p>Alle {confirmation.length} bisherigen Etappen einschließlich ihrer Polarsteps-Entwürfe werden endgültig durch {preview.days.length} neue Tage ersetzt. Bitte vorher ein JSON-Backup exportieren. Ziele, bisherige Unterkünfte und Buchungen werden nicht gelöscht.</p><p>Die neuen Unterkünfte sind ungebuchte Platzhalter am jeweiligen Tagesziel. Ende Tag N und Start Tag N+1 verwenden dieselbe Unterkunfts-ID.</p></ConfirmDialog>}
  </div>
}
