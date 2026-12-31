import { lazy, Suspense, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowDown, ArrowUp, Check, GripVertical, LoaderCircle, Save, Scissors, WandSparkles } from 'lucide-react'
import type { PearlChainPlan, ResearchNote, Routepoint, Stage, StageCuttingOptions, StreetRoutingProfileId, Trip } from '../types/tour'
import { estimatedRoadKm, insertCheapest, isRoutepointDimmed, mapsCheckUrl, movePointAfter, nearestNeighbor, sortPointsAlongCorridor, validCoordinates } from '../lib/geo'
import { addCalendarDays, automaticCuts, expandRoundtrip, previewDays, reversePearlChain } from '../lib/stageCutter'
import { formatDate, formatKm as km, formatMinutes } from '../lib/format'
import { formatArrivalTime, timeMinutes } from '../lib/sunset'
import { adoptPearlChain, savePearlChain, saveRoutepoint, saveRoutepointStatus } from '../db/planning'
import { ConfirmDialog } from './Dialog'
import type { GuardianPosition } from '../lib/tourGuardian'
import { PositionAdjustButton } from './PositionAdjustButton'
import {
  createDefaultStreetRouting, createStreetRouteCache, getCurrentStreetRoute, getStreetLegSettings,
  routeStreetLeg, STREET_ROUTING_AVOID_PRESETS, STREET_ROUTING_PROFILES, streetLegKey,
} from '../lib/streetRouting'
import { RoadSurfaceBadge } from './RoadSurfaceBadge'

const RouteMap = lazy(() => import('./RouteMap'))
const defaultOptions: StageCuttingOptions = {
  mode: 'distance', maxKm: 200, maxDrivingMinutes: 240, averageSpeedKmh: 45,
  departureTime: '09:00', sunsetTime: '18:43', sunsetBufferMinutes: 30,
}
const corridorOptions = [25, 50, 80, 120, 150]
const visitDurations = [0, 15, 30, 45, 60, 90, 120, 180, 240]

type MapMode = 'info' | 'tap' | 'draw'
type MapSize = 'half' | 'large' | 'full'

export function PearlChain({ trip, points, stages, onPlan, gpsPosition, onOpenResearchNote }: { trip: Trip; points: Routepoint[]; stages: Stage[]; onPlan: (id?: string) => void; gpsPosition?: GuardianPosition; onOpenResearchNote?: (note: ResearchNote) => void }) {
  const [dirty, setDirty] = useState(!trip.pearlChain)
  const [draftPlan, setDraftPlan] = useState<PearlChainPlan>(() => trip.pearlChain ?? {
    pointIds: points.filter((point) => point.status !== 'parked').map((point) => point.id), cutAfterPointIds: [], options: { ...defaultOptions },
  })
  const plan = dirty ? draftPlan : trip.pearlChain ?? draftPlan
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [confirmation, setConfirmation] = useState<Stage[] | null>(null)
  const [adoptedId, setAdoptedId] = useState('')
  const [compact, setCompact] = useState(true)
  const [expandedId, setExpandedId] = useState('')
  const [mapMode, setMapMode] = useState<MapMode>('info')
  const [mapSize, setMapSize] = useState<MapSize>('half')
  const [corridorKm, setCorridorKm] = useState(50)
  const [liveUndo, setLiveUndo] = useState<PearlChainPlan | null>(null)
  const [routingProgress, setRoutingProgress] = useState<{ done: number; total: number } | null>(null)
  const [insertMode, setInsertMode] = useState<'optimal' | 'end' | 'after'>('optimal')
  const [insertAfterId, setInsertAfterId] = useState('')
  const [focusedPointId, setFocusedPointId] = useState('')
  const [routingLegKey, setRoutingLegKey] = useState('')
  const [draggedId, setDraggedId] = useState('')
  const [dropIndex, setDropIndex] = useState<number | null>(null)
  const routingAbort = useRef<AbortController | null>(null)
  const legAbort = useRef<AbortController | null>(null)
  const touchDragId = useRef('')
  useEffect(() => () => { routingAbort.current?.abort(); legAbort.current?.abort() }, [])
  const byId = useMemo(() => new Map(points.map((point) => [point.id, point])), [points])
  const ordered = useMemo(() => plan.pointIds.flatMap((id) => { const point = byId.get(id); return point ? [point] : [] }), [byId, plan.pointIds])
  const displayOrdered = useMemo(() => expandRoundtrip(ordered, !!plan.roundtripToStart), [ordered, plan.roundtripToStart])
  const preview = useMemo(() => {
    try {
      if (ordered.length !== plan.pointIds.length) throw new Error('Ein ausgewähltes Ziel fehlt inzwischen. Auswahl korrigieren oder die Perlenkette erneut öffnen.')
      return { days: previewDays(displayOrdered, plan.cutAfterPointIds, plan.options, plan.streetRouting), error: '' }
    } catch (reason) { return { days: [], error: reason instanceof Error ? reason.message : String(reason) } }
  }, [ordered, displayOrdered, plan])
  const startId = plan.startPointId ?? plan.pointIds[0] ?? ''
  const totalKm = preview.days.reduce((sum, day) => sum + day.distanceKm, 0)
  const gravelStops = ordered.filter((point) => point.roadSurface === 'gravel')

  function update(next: PearlChainPlan, feedback = '') {
    setDraftPlan(next)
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
  function togglePoint(id: string, fromMap = false) {
    if (!plan.pointIds.includes(id) && byId.get(id)?.status === 'parked') {
      setError('Dieses Ziel ist geparkt. Erst im Info-Modus aktivieren, dann in die Kette aufnehmen.')
      return
    }
    if (plan.pointIds.includes(id)) changeOrder(plan.pointIds.filter((value) => value !== id))
    else {
      const point = byId.get(id)
      if (!point) return
      if (fromMap && insertMode === 'optimal') {
        changeOrder(insertCheapest(ordered, point, { ...(startId ? { startPointId: startId } : {}), ...(plan.endPointId ? { endPointId: plan.endPointId } : {}), roundtrip: !!plan.roundtripToStart }).map((item) => item.id))
      } else if (fromMap && insertMode === 'after' && insertAfterId && plan.pointIds.includes(insertAfterId)) {
        changeOrder(movePointAfter([...ordered, point], point.id, insertAfterId).map((item) => item.id))
      } else {
        const ids = [...plan.pointIds]
        ids.splice(plan.endPointId ? Math.max(0, ids.length - 1) : ids.length, 0, id)
        changeOrder(ids)
      }
    }
  }
  function tapPoint(point: Routepoint) {
    setLiveUndo(plan)
    togglePoint(point.id, true)
  }
  function focusPoint(point: Routepoint) {
    setFocusedPointId(point.id)
    setExpandedId(point.id)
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
  function moveToIndex(id: string, targetIndex: number) {
    const ids = [...plan.pointIds]
    const source = ids.indexOf(id)
    const fixedStart = ids.indexOf(startId)
    const fixedEnd = plan.endPointId ? ids.indexOf(plan.endPointId) : ids.length
    if (source < 0 || [startId, plan.endPointId].includes(id) || targetIndex <= fixedStart || targetIndex > fixedEnd || targetIndex === source || targetIndex === source + 1) return
    ids.splice(source, 1)
    const insertionIndex = source < targetIndex ? targetIndex - 1 : targetIndex
    ids.splice(Math.max(0, Math.min(insertionIndex, ids.length)), 0, id)
    changeOrder(ids)
  }
  function dropTarget(element: HTMLElement, clientY: number, index: number, id: string) {
    const lastPoint = index === plan.pointIds.length - 1 && !plan.endPointId
    const insertion = lastPoint && clientY > element.getBoundingClientRect().top + element.getBoundingClientRect().height / 2 ? index + 1 : index
    const source = plan.pointIds.indexOf(id)
    const fixedEnd = plan.endPointId ? plan.pointIds.indexOf(plan.endPointId) : plan.pointIds.length
    return source >= 0 && ![startId, plan.endPointId].includes(id) && insertion > plan.pointIds.indexOf(startId) && insertion <= fixedEnd && insertion !== source && insertion !== source + 1 ? insertion : null
  }
  function startTouchDrag(event: ReactPointerEvent<HTMLButtonElement>, id: string) {
    if (event.pointerType !== 'touch') return
    event.preventDefault()
    touchDragId.current = id
    setDraggedId(id)
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function updateTouchDrop(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!touchDragId.current) return
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-chain-index]')
    const index = Number(target?.dataset.chainIndex)
    setDropIndex(target && Number.isInteger(index) ? dropTarget(target, event.clientY, index, touchDragId.current) : null)
  }
  function finishTouchDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const id = touchDragId.current
    if (!id) return
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-chain-index]')
    const index = Number(target?.dataset.chainIndex)
    const insertion = target && Number.isInteger(index) ? dropTarget(target, event.clientY, index, id) : null
    if (insertion !== null) moveToIndex(id, insertion)
    touchDragId.current = ''
    setDraggedId('')
    setDropIndex(null)
  }
  function cancelTouchDrag() {
    touchDragId.current = ''
    setDraggedId('')
    setDropIndex(null)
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
      update({ ...plan, cutAfterPointIds: automaticCuts(displayOrdered, plan.options, plan.streetRouting) }, 'Automatische Schnittmarken gesetzt. Lange Einzelverbindungen bleiben erhalten und werden bei Überschreitung gewarnt.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
  }
  async function calculateStreetRoutes() {
    const routing = plan.streetRouting ?? createDefaultStreetRouting()
    const legs = displayOrdered.slice(1).flatMap((point, index) => {
      const previous = displayOrdered[index]!
      return validCoordinates(previous) && validCoordinates(point) ? [{ from: previous, to: point }] : []
    })
    if (!legs.length) { setError('Mindestens zwei Ziele mit gültigen GPS-Koordinaten für Straßenrouting auswählen.'); return }
    const missing = legs.filter(({ from, to }) => !getCurrentStreetRoute(routing, from, to))
    if (!missing.length) { setMessage('Alle Straßenabschnitte sind aktuell berechnet.'); return }
    const controller = new AbortController()
    routingAbort.current = controller
    setBusy(true); setError(''); setRoutingProgress({ done: 0, total: missing.length })
    const nextRouting = { ...routing, routes: { ...routing.routes } }
    const failures: string[] = []
    try {
      for (let index = 0; index < missing.length; index++) {
        const { from, to } = missing[index]!
        if (controller.signal.aborted) break
        const settings = getStreetLegSettings(nextRouting, from.id, to.id)
        try {
          const result = await routeStreetLeg(from, to, settings.profile, settings.avoid, { signal: controller.signal })
          nextRouting.routes[streetLegKey(from.id, to.id)] = createStreetRouteCache(from, to, settings.profile, settings.avoid, result)
          setDraftPlan((current) => ({ ...current, streetRouting: nextRouting }))
          setDirty(true)
          if (result.note) setMessage(`${from.name} → ${to.name}: ${result.note}.`)
        } catch (reason) {
          if (controller.signal.aborted) break
          failures.push(`${from.name} → ${to.name}: ${reason instanceof Error ? reason.message : String(reason)}`)
        }
        setRoutingProgress({ done: index + 1, total: missing.length })
      }
      if (Object.keys(nextRouting.routes).length) {
        const savedPlan = { ...plan, streetRouting: nextRouting }
        await savePearlChain(trip.id, savedPlan)
        setDraftPlan(savedPlan); setDirty(false)
      }
      if (controller.signal.aborted) setMessage('Routing abgebrochen. Bereits berechnete Abschnitte wurden gespeichert.')
      else if (failures.length) setError(`Nicht alle Abschnitte konnten berechnet werden:\n${failures.join('\n')}`)
      else setMessage(`${missing.length} Straßenabschnitt${missing.length === 1 ? '' : 'e'} berechnet und gespeichert.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      routingAbort.current = null
      setRoutingProgress(null)
      setBusy(false)
    }
  }
  function updateRouting(next: NonNullable<PearlChainPlan['streetRouting']>, feedback?: string) {
    update({ ...plan, streetRouting: next }, feedback)
  }
  function setLegProfile(fromId: string, toId: string, value: string) {
    const routing = plan.streetRouting ?? createDefaultStreetRouting()
    const key = streetLegKey(fromId, toId)
    const legOverrides = { ...routing.legOverrides }
    const current = legOverrides[key] ?? {}
    if (value) legOverrides[key] = { ...current, profile: value as StreetRoutingProfileId }
    else {
      const rest = { ...current }
      delete rest.profile
      if (rest.avoid) legOverrides[key] = rest
      else delete legOverrides[key]
    }
    const nextRouting = { ...routing, legOverrides }
    const nextPlan = { ...plan, streetRouting: nextRouting }
    update(nextPlan, 'Abschnittsprofil geändert; dieser Straßenabschnitt wird neu berechnet.')
    void recalculateLeg(fromId, toId, nextRouting, nextPlan)
  }
  function setLegAvoid(fromId: string, toId: string, field: keyof NonNullable<PearlChainPlan['streetRouting']>['defaultAvoid'], value: boolean) {
    const routing = plan.streetRouting ?? createDefaultStreetRouting()
    const key = streetLegKey(fromId, toId)
    const legOverrides = { ...routing.legOverrides }
    const currentAvoid = { ...(legOverrides[key]?.avoid ?? routing.defaultAvoid), [field]: value }
    legOverrides[key] = { ...legOverrides[key], avoid: currentAvoid }
    const nextRouting = { ...routing, legOverrides }
    const nextPlan = { ...plan, streetRouting: nextRouting }
    update(nextPlan, 'Abschnitts-Vermeiden geändert; dieser Straßenabschnitt wird neu berechnet.')
    void recalculateLeg(fromId, toId, nextRouting, nextPlan)
  }
  async function recalculateLeg(fromId: string, toId: string, routing: NonNullable<PearlChainPlan['streetRouting']>, basePlan: PearlChainPlan) {
    legAbort.current?.abort()
    if (!navigator.onLine) {
      setMessage('Offline: geschätzte Distanz und Fahrzeit mit dem neuen Abschnittsprofil werden angezeigt.')
      return
    }
    const from = displayOrdered.find((point) => point.id === fromId) ?? byId.get(fromId)
    const to = displayOrdered.find((point) => point.id === toId) ?? byId.get(toId)
    if (!from || !to || !validCoordinates(from) || !validCoordinates(to)) {
      setError('Abschnitt kann nicht neu berechnet werden: Ziel oder GPS-Koordinaten fehlen.')
      return
    }
    const controller = new AbortController()
    legAbort.current = controller
    const key = streetLegKey(fromId, toId)
    setRoutingLegKey(key); setError('')
    try {
      const settings = getStreetLegSettings(routing, fromId, toId)
      const result = await routeStreetLeg(from, to, settings.profile, settings.avoid, { signal: controller.signal })
      if (controller.signal.aborted) return
      const nextRouting = { ...routing, routes: { ...routing.routes, [key]: createStreetRouteCache(from, to, settings.profile, settings.avoid, result) } }
      const nextPlan = { ...basePlan, streetRouting: nextRouting }
      await savePearlChain(trip.id, nextPlan)
      if (controller.signal.aborted) return
      setDraftPlan(nextPlan); setDirty(false)
      setMessage(`${from.name} → ${to.name}: Straßenroute, Karte und Fahrzeit aktualisiert.${result.note ? ` ${result.note}` : ''}`)
    } catch (reason) {
      if (!controller.signal.aborted) setError(`Abschnitt ${from.name} → ${to.name} konnte nicht neu berechnet werden: ${reason instanceof Error ? reason.message : String(reason)}`)
    } finally {
      if (legAbort.current === controller) { legAbort.current = null; setRoutingLegKey('') }
    }
  }
  async function save() {
    setBusy(true); setError('')
    try { await savePearlChain(trip.id, plan); setDirty(false); setMessage('Perlenkette einschließlich Richtwerten und Schnittmarken auf diesem Gerät gespeichert.') } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
  }
  async function reverseAndSave() {
    const next = reversePearlChain(plan)
    update(next, 'Reihenfolge umgekehrt und Schnittmarken zurückgesetzt.')
    setBusy(true)
    try { await savePearlChain(trip.id, next); setDirty(false); setMessage('Reihenfolge umgekehrt und gespeichert. Mit „Rückgängig“ wiederherstellbar.') }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
    finally { setBusy(false) }
  }
  async function adopt(expected: Stage[], confirmed: boolean) {
    setBusy(true); setError('')
    try {
      const created = await adoptPearlChain(trip.id, plan, expected, confirmed)
      setConfirmation(null); setDirty(false); setAdoptedId(created[0]!.id)
      setMessage(`${created.length} Etappen mit verketteten Platzhalter-Unterkünften gespeichert. Frühere Unterkünfte und Buchungen bleiben erhalten.`)
    } finally { setBusy(false) }
  }
  async function mapAction(point: Routepoint, action: 'toggle' | 'park') {
    if (action === 'toggle') { tapPoint(point); return }
    setBusy(true)
    try {
      const status = point.status === 'parked' ? 'active' : 'parked'
      const result = await saveRoutepointStatus(point, status, plan)
      if (result.plan) { setDraftPlan(result.plan); setDirty(false) }
      setMessage(`${point.name}: ${status === 'parked' ? 'geparkt' : 'aktiviert'}.`)
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
    finally { setBusy(false) }
  }
  async function setStay(point: Routepoint, minutes: number) {
    setBusy(true)
    try { await saveRoutepoint({ ...point, stayMinutes: minutes }, false); setMessage(`Verweildauer für ${point.name} auf ${minutes} Minuten gesetzt.`) }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
    finally { setBusy(false) }
  }
  function applyDrawnPath(path: { lat: number; lon: number }[]) {
    try {
      const captured = sortPointsAlongCorridor(points.filter((point) => point.status !== 'parked'), path, corridorKm)
      if (!captured.length) throw new Error(`Keine aktiven Ziele innerhalb des ${corridorKm}-km-Magnet-Korridors gefunden.`)
      changeOrder(captured.map((point) => point.id))
      setMessage(`${captured.length} aktive Ziele entlang der gezeichneten Richtung eingefangen.`)
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) }
  }
  const liveKm = ordered.slice(1).reduce((sum, point, index) => sum + estimatedRoadKm(ordered[index]!, point), 0)
  const lastPoint = ordered.at(-1)?.name ?? 'Noch kein Ziel'
  const liveStatus = mapMode === 'tap' ? `${ordered.length} Ziele · ca. ${km(liveKm)} km · Letztes Ziel: ${lastPoint}` : undefined
  const sizeClass = mapSize === 'large' ? 'pearl-map-large' : mapSize === 'full' ? 'pearl-map-full' : 'pearl-map-half'
  const streetRouting = plan.streetRouting ?? createDefaultStreetRouting()
  const mapRoutes = displayOrdered.slice(1).flatMap((point, index) => {
    const route = getCurrentStreetRoute(streetRouting, displayOrdered[index]!, point)
    return route ? [route] : []
  })

  return <div className="pearl-workspace">
    <fieldset disabled={busy} className="pearl-controls">
      <div className="manager-toolbar"><button className="button secondary" onClick={() => { void save() }} disabled={!!preview.error}><Save size={17} aria-hidden="true" />Perlenkette speichern</button><span className="draft-state">{dirty ? 'Ungespeicherte Planung' : <><Check size={15} aria-hidden="true" />Auf diesem Gerät gespeichert</>}</span></div>
      <p className="feedback" role="status">{message}</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <details className="panel pearl-selection"><summary>Ziele auswählen · {ordered.length} von {points.length}</summary><div className="manager-toolbar"><button className="button secondary small" onClick={() => {
        const ids = points.filter((point) => point.status !== 'parked').map((point) => point.id)
        const next: PearlChainPlan = { ...plan, pointIds: ids, cutAfterPointIds: [] }
        if (ids[0]) next.startPointId = ids[0]
        update(next, 'Alle aktiven Ziele ausgewählt. Start, Ziel und Schnitte bitte neu planen.')
      }}>Alle aktiven Ziele auswählen</button><button className="button secondary small" onClick={() => changeOrder([])}>Auswahl leeren</button></div><div className="pearl-checkboxes">{points.map((point) => <label key={point.id}><input type="checkbox" checked={plan.pointIds.includes(point.id)} onChange={() => togglePoint(point.id)} />{point.name}{point.status === 'parked' ? ' · Geparkt' : ''}</label>)}</div></details>
      <div className={`pearl-layout ${sizeClass}`}>
        <div className="pearl-map">
          <div className="pearl-map-tools">
            <div className="pearl-layout-switch" aria-label="Kartenaufteilung">
              <button type="button" className={`button secondary small ${mapSize === 'half' ? 'selected' : ''}`} aria-pressed={mapSize === 'half'} onClick={() => setMapSize('half')}>50/50</button>
              <button type="button" className={`button secondary small ${mapSize === 'large' ? 'selected' : ''}`} aria-pressed={mapSize === 'large'} onClick={() => setMapSize('large')}>Große Karte 70/30</button>
              <button type="button" className={`button secondary small ${mapSize === 'full' ? 'selected' : ''}`} aria-pressed={mapSize === 'full'} onClick={() => setMapSize(mapSize === 'full' ? 'half' : 'full')}>Vollbild-Karte</button>
              <button type="button" className="button secondary small mobile-map-expand" onClick={() => setMapSize(mapSize === 'full' ? 'half' : 'full')}>{mapSize === 'full' ? 'Karte verkleinern' : 'Karte vergrößern'}</button>
            </div>
            <div className="pearl-map-modes" aria-label="Karten-Interaktionsmodus">
              <button type="button" className="button secondary small" aria-pressed={mapMode === 'info'} onClick={() => setMapMode('info')}>Info</button>
              <button type="button" className="button secondary small" aria-pressed={mapMode === 'tap'} onClick={() => setMapMode('tap')}>👆 Ziele antippen</button>
              <button type="button" className="button secondary small" aria-pressed={mapMode === 'draw'} onClick={() => setMapMode('draw')}>✏️ Grobe Runde zeichnen (Magnet-Korridor)</button>
            </div>
            {mapMode === 'draw' && <label className="corridor-control"><span>Magnet-Korridor</span><input type="range" min="0" max={corridorOptions.length - 1} step="1" value={corridorOptions.indexOf(corridorKm)} aria-label="Magnet-Korridor in Kilometern" onChange={(event) => setCorridorKm(corridorOptions[Number(event.target.value)]!)} /><output>{corridorKm} km</output><small>25 · 50 · 80 · 120 · 150 km</small></label>}
          </div>
          <Suspense fallback={<p className="page-hint" role="status">Karte wird geöffnet …</p>}><RouteMap points={displayOrdered} allPoints={points} selectedPointIds={plan.pointIds} cutAfterPointIds={plan.cutAfterPointIds} streetRoutes={mapRoutes} interactionMode={mapMode} focusedPointId={focusedPointId} preferCanvas={false} researchNotes={trip.researchNotes ?? []} researchPoints={points} {...(onOpenResearchNote ? { onOpenResearchNote } : {})} onPointAction={(point, action) => { void mapAction(point, action) }} onDrawPath={applyDrawnPath} {...(liveStatus ? { liveStatus } : {})} {...(liveStatus && liveUndo ? { onUndoLast: () => { update(liveUndo, 'Letzte Karten-Auswahl zurückgenommen.'); setLiveUndo(null) } } : {})} {...(gpsPosition ? { gpsPosition } : {})} /></Suspense>
        </div>
        <section className="panel pearl-list-panel" aria-label="Sortierbare Perlenkette">
          <div className="section-title"><h2>Deine Perlenkette</h2><span className="badge">{km(totalKm)} km geplant</span></div>
          <div className="manager-toolbar pearl-list-toolbar"><button type="button" className="button secondary small" aria-pressed={compact} onClick={() => setCompact(true)}>Kompakt</button><button type="button" className="button secondary small" aria-pressed={!compact} onClick={() => setCompact(false)}>Detail</button><button type="button" className="button secondary small" onClick={() => { void reverseAndSave() }}>🔄 Reihenfolge umkehren</button></div>
          {gravelStops.length > 0 && <p className="notice error" role="alert">Schotter-/Offroad-Warnung in der Tour: {gravelStops.map((point) => point.name).join(', ')}. Aktuellen Belag und Zufahrt prüfen.</p>}
          <section className="street-routing-controls" aria-label="Straßenrouting">
            <button type="button" className="button primary" disabled={displayOrdered.length < 2 || !!preview.error} onClick={() => { void calculateStreetRoutes() }}>🛣️ Echte Straßenroute berechnen</button>
            <label className="story-field">Standardprofil<select value={streetRouting.defaultProfile} onChange={(event) => {
              const profile = event.target.value as StreetRoutingProfileId
              updateRouting({ ...streetRouting, defaultProfile: profile, defaultAvoid: { ...STREET_ROUTING_AVOID_PRESETS[profile] } }, 'Profil-Vorgaben für Vermeiden-Schalter übernommen.')
            }}>{Object.entries(STREET_ROUTING_PROFILES).map(([id, profile]) => <option value={id} key={id}>{profile.label} · ca. {profile.speedKmh} km/h</option>)}</select></label>
            <div className="street-avoid-options">{([
              ['avoidMotorways', 'Autobahnen vermeiden'],
              ['avoidToll', 'Maut vermeiden'],
              ['avoidFerries', 'Fähren vermeiden'],
              ['avoidUnpaved', 'Unbefestigte Wege vermeiden'],
              ['avoidTownsAndSignals', 'Orte und Ampeln meiden'],
            ] as const).map(([key, label]) => <label key={key}><input type="checkbox" checked={streetRouting.defaultAvoid[key]} onChange={(event) => updateRouting({ ...streetRouting, defaultAvoid: { ...streetRouting.defaultAvoid, [key]: event.target.checked } })} />{label}</label>)}</div>
            <p className="page-hint">Nur nach Klick online: BRouter, bei Fehlern OSRM. Ergebnisse und Einstellungen werden lokal in der Perlenkette gespeichert.</p>
          </section>
          <div className="story-input-grid">
            <label className="story-field">Startpunkt<select disabled={!ordered.length} value={startId} onChange={(event) => endpoint(event.target.value, 'startPointId')}>{!ordered.length && <option value="">Zuerst Ziele auswählen</option>}{ordered.map((point) => <option key={point.id} value={point.id} disabled={point.id === plan.endPointId}>{point.name}</option>)}</select></label>
            <label className="story-field">Fester Zielpunkt (optional)<select value={plan.endPointId ?? ''} disabled={ordered.length < 2} onChange={(event) => endpoint(event.target.value, 'endPointId')}><option value="">Kein festes Ziel</option>{ordered.map((point) => <option key={point.id} value={point.id} disabled={point.id === startId}>{point.name}</option>)}</select></label>
          </div>
          <label className="story-consent roundtrip-option"><input type="checkbox" checked={!!plan.roundtripToStart} onChange={(event) => update({ ...plan, roundtripToStart: event.target.checked, cutAfterPointIds: [] }, event.target.checked ? 'Rundreise aktiviert: Startpunkt wird am Ende als Heimkehr ergänzt.' : 'Rundreise deaktiviert.')} /><span>Rundreise: Zum Startpunkt zurückkehren</span></label>
          <button type="button" className="button secondary chain-sort" disabled={ordered.length < 2} onClick={sort}><WandSparkles size={17} aria-hidden="true" />Perlenkette geografisch sortieren</button>
          <p className="page-hint">Nearest Neighbor: jeweils das geografisch nächste freie Ziel. Start und festes Ziel bleiben erhalten; keine Garantie für die kürzeste oder tatsächlich befahrbare Route.</p>
          <div className="chain-insert-mode"><label className="story-field">Ziele neu aufnehmen<select value={insertMode} onChange={(event) => setInsertMode(event.target.value as typeof insertMode)}><option value="optimal">Optimal (kleinster Umweg)</option><option value="end">Ans Ende</option><option value="after">Nach Ziel…</option></select></label>{insertMode === 'after' && <label className="story-field">Vorgänger<select value={insertAfterId} onChange={(event) => setInsertAfterId(event.target.value)}><option value="">Vorgänger wählen</option>{ordered.filter((point) => point.id !== plan.endPointId).map((point, index) => <option key={point.id} value={point.id}>Nach #{String(index + 1).padStart(2, '0')} · {point.name}</option>)}</select></label>}<p className="page-hint">Gilt für neue Ziele, die du im Karten-Tippmodus aufnimmst.</p></div>
          {!ordered.length && <p className="empty-state">Oben Ziele auswählen oder zuerst im Ziele-Pool anlegen / importieren.</p>}
          <ol className={`pearl-list ${compact ? 'is-compact' : 'is-detail'}`}>{displayOrdered.map((point, index) => {
            const previous = displayOrdered[index - 1]
            const route = previous ? getCurrentStreetRoute(streetRouting, previous, point) : undefined
            const legKm = route?.distanceKm ?? (previous && validCoordinates(previous) && validCoordinates(point) ? estimatedRoadKm(previous, point) : undefined)
            const legSettings = previous ? getStreetLegSettings(streetRouting, previous.id, point.id) : undefined
            const legOverride = previous ? streetRouting.legOverrides[streetLegKey(previous.id, point.id)] : undefined
            const estimatedSpeed = legOverride?.profile ? STREET_ROUTING_PROFILES[legOverride.profile].speedKmh : plan.options.averageSpeedKmh
            const cut = plan.cutAfterPointIds.includes(point.id)
            const cutDayNumber = displayOrdered.slice(0, index + 1).filter((item) => plan.cutAfterPointIds.includes(item.id)).length
            const isReturn = point.id.endsWith('::roundtrip')
            const dimmed = isRoutepointDimmed(point, new Set(plan.pointIds))
            return <li key={`${point.id}-${index}`} data-chain-index={index} className={`${dimmed ? 'pearl-point-dimmed' : ''} ${dropIndex === index ? 'pearl-drop-before' : ''} ${!plan.endPointId && index === plan.pointIds.length - 1 && dropIndex === plan.pointIds.length ? 'pearl-drop-after' : ''}`} onDragOver={(event) => { if (draggedId) { const insertion = dropTarget(event.currentTarget, event.clientY, index, draggedId); setDropIndex(insertion); if (insertion !== null) { event.preventDefault(); event.dataTransfer.dropEffect = 'move' } } }} onDrop={(event) => { event.preventDefault(); const dragged = event.dataTransfer.getData('text/plain') || draggedId; const insertion = dropTarget(event.currentTarget, event.clientY, index, dragged); if (insertion !== null) moveToIndex(dragged, insertion); setDraggedId(''); setDropIndex(null) }}>
              {previous && <div className="pearl-leg">{routingLegKey === streetLegKey(previous.id, point.id) && <LoaderCircle className="routing-leg-spinner" size={14} aria-label="Abschnitt wird neu berechnet" />} {legKm === undefined ? 'Verbindung nicht schätzbar: GPS prüfen.' : route ? `↳ ${km(legKm)} km Straße · ${formatMinutes(legKm / STREET_ROUTING_PROFILES[route.profile].speedKmh * 60)} Fahrzeit · echt (${route.engine === 'osrm' ? 'OSRM' : route.engine === 'brouter_builtin' ? 'BRouter-Standardprofil' : 'BRouter'})${route.engine === 'osrm' ? ' · ohne BRouter-Ortsvermeidung' : route.engine === 'brouter_builtin' ? ' · ohne Remote-Profil-Vermeidung' : ''}` : `↳ ~${km(legKm)} km Luftlinie × 1,35 · ${formatMinutes(legKm / estimatedSpeed * 60)} Fahrzeit (${estimatedSpeed} km/h geschätzt)`}<label className="leg-profile-picker">Abschnittsprofil<select aria-label={`Profil ${previous.name} nach ${point.name}`} value={legOverride?.profile ?? ''} onChange={(event) => setLegProfile(previous.id, point.id, event.target.value)}><option value="">Standard · {STREET_ROUTING_PROFILES[legSettings!.profile].label}</option>{Object.entries(STREET_ROUTING_PROFILES).map(([id, profile]) => <option key={id} value={id}>{profile.label} · {profile.speedKmh} km/h</option>)}</select></label><details className="leg-avoid-picker"><summary>Vermeiden…</summary><div>{([
                ['avoidMotorways', 'Autobahnen'], ['avoidToll', 'Maut'], ['avoidFerries', 'Fähren'], ['avoidUnpaved', 'Schotter'], ['avoidTownsAndSignals', 'Orte / Ampeln'],
              ] as const).map(([field, label]) => <label key={field}><input type="checkbox" checked={legSettings!.avoid[field]} onChange={(event) => setLegAvoid(previous.id, point.id, field, event.target.checked)} />{label}</label>)}</div></details></div>}
              <div className="pearl-compact-row">
                {!isReturn && <button type="button" className="pearl-drag-handle icon-button" draggable={!([startId, plan.endPointId].includes(point.id))} disabled={[startId, plan.endPointId].includes(point.id)} title={[startId, plan.endPointId].includes(point.id) ? 'Start und festes Ziel bleiben an ihrer Position' : 'Zum Verschieben ziehen'} aria-label={`${point.name} per Drag & Drop verschieben`} onDragStart={(event) => { setDraggedId(point.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', point.id) }} onDragEnd={() => { setDraggedId(''); setDropIndex(null) }} onPointerDown={(event) => startTouchDrag(event, point.id)} onPointerMove={updateTouchDrop} onPointerUp={finishTouchDrag} onPointerCancel={cancelTouchDrag}><GripVertical size={20} aria-hidden="true" /></button>}
                <button type="button" className="pearl-number" aria-label={`Karte auf ${point.name} zentrieren`} onClick={() => focusPoint(point)}>#{String(index + 1).padStart(2, '0')}</button>
                {compact && <RoadSurfaceBadge point={point} variant="dot" />}
                <button type="button" className="pearl-name-button" onClick={() => { focusPoint(point); setExpandedId(expandedId === point.id ? '' : point.id) }} aria-expanded={!compact || expandedId === point.id}>{point.name}{isReturn ? ' · Heimkehr' : ''}{point.status === 'parked' ? ' · Geparkt' : ''}</button>
                {!compact && <RoadSurfaceBadge point={point} />}
              </div>
              <div className="pearl-quick-actions">
                <select className="pearl-stay-select" aria-label={`Aufenthalt für ${point.name}`} value={point.stayMinutes} onChange={(event) => { void setStay(point, Number(event.target.value)) }}><option value={point.stayMinutes}>{point.stayMinutes}m</option>{visitDurations.filter((minutes) => minutes !== point.stayMinutes).map((minutes) => <option key={minutes} value={minutes}>{minutes} Min.</option>)}</select>
                {!isReturn && <>
                  <select className="pearl-move-select" aria-label={`${point.name} direkt verschieben`} value="" onChange={(event) => { if (event.target.value) moveToIndex(point.id, Number(event.target.value)) }}><option value="">→ Nach…</option>{plan.pointIds.map((targetId, targetIndex) => targetId !== point.id && targetId !== startId && targetIndex > plan.pointIds.indexOf(startId) && targetIndex <= (plan.endPointId ? plan.pointIds.indexOf(plan.endPointId) : plan.pointIds.length - 1) ? <option value={targetIndex} key={targetId}>Vor #{String(targetIndex + 1).padStart(2, '0')} · {byId.get(targetId)?.name}</option> : null)}{!plan.endPointId && <option value={plan.pointIds.length}>Ans Kettenende</option>}</select>
                  <button type="button" className="icon-button" disabled={!canMove(index, index - 1)} aria-label={`${point.name} nach oben`} onClick={() => move(index, index - 1)}><ArrowUp size={17} /></button>
                  <button type="button" className="icon-button" disabled={!canMove(index, index + 1)} aria-label={`${point.name} nach unten`} onClick={() => move(index, index + 1)}><ArrowDown size={17} /></button>
                  <button type="button" className="button secondary small" onClick={() => { void mapAction(point, 'park') }}>{point.status === 'parked' ? 'Aktivieren' : 'Parken'}</button>
                  {index > 0 && index < displayOrdered.length - 1 && <button type="button" className={`button secondary small cut-compact ${cut ? 'is-cut' : ''}`} aria-pressed={cut} aria-label={cut ? `Schnitt nach ${point.name} entfernen` : `Hier neuen Tag schneiden nach ${point.name}`} onClick={() => update({ ...plan, cutAfterPointIds: cut ? plan.cutAfterPointIds.filter((id) => id !== point.id) : [...plan.cutAfterPointIds, point.id] }, 'Schnittmarke geändert.')}><Scissors size={15} aria-hidden="true" /></button>}
                </>}
              </div>
              {(!compact || expandedId === point.id) && <div className="pearl-point-details"><small>lat {point.lat}, lon {point.lon} · {point.stayMinutes} Min. Aufenthalt</small>{validCoordinates(point) && <a className="external-link" target="_blank" rel="noopener noreferrer" href={mapsCheckUrl(point)}>Maps-Check</a>}{!isReturn && <PositionAdjustButton point={point} />}</div>}
              {!compact && index < displayOrdered.length - 1 && <button type="button" className={`cut-button ${cut ? 'is-cut' : ''}`} disabled={index === 0} title={index === 0 ? 'Am Startpunkt kann kein Tag enden' : undefined} aria-pressed={cut} aria-label={index === 0 ? 'Am Startpunkt kann kein Tag enden' : cut ? `Schnitt nach ${point.name} entfernen` : `Hier neuen Tag schneiden nach ${point.name}`} onClick={() => update({ ...plan, cutAfterPointIds: cut ? plan.cutAfterPointIds.filter((id) => id !== point.id) : [...plan.cutAfterPointIds, point.id] }, 'Manuelle Schnittmarken geändert.')}><Scissors size={15} aria-hidden="true" />{cut ? 'Tag endet hier · Schnitt entfernen' : 'Hier neuen Tag schneiden'}</button>}
              {cut && <button type="button" className={`pearl-day-cut-bar sketch-day-${(cutDayNumber - 1) % 6}`} aria-label={`Ende Tag ${cutDayNumber} · Start Tag ${cutDayNumber + 1}; Schnitt entfernen`} onClick={() => update({ ...plan, cutAfterPointIds: plan.cutAfterPointIds.filter((id) => id !== point.id) }, 'Schnittmarke entfernt.')}>Ende Tag {cutDayNumber} · Start Tag {cutDayNumber + 1}</button>}
            </li>
          })}</ol>
        </section>
      </div>
      <section className="panel cutter-panel"><div className="section-title"><div><span className="eyebrow">ETAPPEN-SCHNEIDER</span><h2>In Tage schneiden</h2></div></div>
        <p className="page-hint">Schnitte sind nur an vorhandenen Zielen möglich – für gleichmäßigere Tage einfach Zwischenziele ergänzen oder Scheren (✂️) manuell setzen.</p>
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
        <button type="button" className="button secondary" disabled={!ordered.length || !!preview.error} onClick={cutAutomatically}><Scissors size={17} aria-hidden="true" />Automatisch in Tage schneiden</button>
        <p className="page-hint">Luftlinie × 1,35 ist nur eine grobe Straßen-Schätzung. Mehr Zwischenpunkte verbessern die Planung; Gebirge, Wasser und unpassierbare Grenzen werden nicht erkannt. Eine zu lange Einzelverbindung kann nicht geteilt werden: weitere Zwischenziele ergänzen.</p>
        <p className="page-hint">Ein Schnitt beendet den jeweiligen Tag an diesem Ziel. Die Strecke zum nächsten Ziel startet am Folgetag.</p>
        <div className="day-preview-grid" aria-label="Vorschau der Tagesetappen">{preview.days.map((day) => {
          const sunsetMinute = timeMinutes(plan.options.sunsetTime) ?? 1080
          const arrivalClass = day.arrivalMinutes <= 1080 && day.arrivalMinutes < sunsetMinute ? 'arrival-on-time' : day.arrivalMinutes < sunsetMinute ? 'arrival-late' : 'arrival-after-sunset'
          return <article className={`day-preview ${day.warnings.length ? 'has-warning' : ''} ${arrivalClass}`} key={day.dayNumber}><h3>Tag {day.dayNumber} <span>{formatDate(addCalendarDays(trip.startDate, day.dayNumber - 1))}</span></h3><strong>{day.start.name} → {day.end.name}</strong><p>ca. {km(day.distanceKm)} km · {formatMinutes(day.drivingMinutes)} Fahrt · {formatMinutes(day.stopMinutes)} Stopps</p><p>{day.routedLegs} echte Straßenabschnitte · {day.estimatedLegs} geschätzt</p><p>Ankunft {formatArrivalTime(day.arrivalMinutes)} · Wunsch 18:00 · Sonnenuntergang {plan.options.sunsetTime}</p><p>{day.daylightBufferMinutes} Min. Tageslicht-Puffer</p>{day.warnings.length > 0 && <ul role="alert">{day.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}</article>
        })}</div>
        <div className="story-actions"><button type="button" className="button primary" disabled={!preview.days.length || !!preview.error} onClick={() => {
          if (stages.length) setConfirmation(stages)
          else void adopt(stages, false).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)))
        }}><Scissors size={17} aria-hidden="true" />Als Etappen in Reise übernehmen</button>{adoptedId && <button type="button" className="button secondary" onClick={() => onPlan(adoptedId)}>Zuletzt erzeugte Etappen ansehen</button>}</div>
      </section>
    </fieldset>
    {routingProgress && <div className="routing-progress" role="status"><span>Straßenabschnitte: {routingProgress.done} / {routingProgress.total}</span><progress max={routingProgress.total} value={routingProgress.done} /><button type="button" className="button secondary small" onClick={() => routingAbort.current?.abort()}>Berechnung abbrechen</button></div>}
    {confirmation && <ConfirmDialog title="Vorhandene Etappen ersetzen?" confirmLabel="Etappen jetzt ersetzen" onClose={() => setConfirmation(null)} onConfirm={() => adopt(confirmation, true)}><p>Alle {confirmation.length} bisherigen Etappen einschließlich ihrer Polarsteps-Entwürfe werden endgültig durch {preview.days.length} neue Tage ersetzt. Bitte vorher ein JSON-Backup exportieren. Ziele, bisherige Unterkünfte und Buchungen werden nicht gelöscht.</p><p>Die neuen Unterkünfte sind ungebuchte Platzhalter am jeweiligen Tagesziel. Ende Tag N und Start Tag N+1 verwenden dieselbe Unterkunfts-ID. Aktuelle Straßenabschnitte werden übernommen; fehlende Abschnitte bleiben Schätzungen.</p></ConfirmDialog>}
  </div>
}
