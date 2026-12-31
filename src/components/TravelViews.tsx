import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowDownToLine, ArrowRight, BedDouble, CalendarDays, Check, ChevronRight, ClipboardPaste,
  Clock3, ExternalLink, Flag, Globe2, MapPin, Mountain, Route, Save, Search,
  Pencil, Plus, Printer, ShieldCheck, Ship, Sparkles, StickyNote, Sunset, Trash2, TriangleAlert,
} from 'lucide-react'
import { createBackup } from '../db/database'
import { bipAndGoNote, canonicalCountryCode, creditCardPlanningNote } from '../db/countries'
import { bookingStatusLabels, categoryLabels, drivingMinutes, formatDate, formatKm, formatMinutes, stageLabels, stagePoints } from '../lib/format'
import { checkSunset, formatArrivalTime } from '../lib/sunset'
import type { Accommodation, CountryInfo, ResearchNote, Routepoint, RoutepointCategory, Stage, Trip } from '../types/tour'
import { mapsCheckUrl, validCoordinates } from '../lib/geo'
import { createEveningFuelStop, deleteStage, saveRoutepointStatus } from '../db/planning'
import { ConfirmDialog } from './Dialog'
import { RoutepointForm } from './RoutepointForm'
import { StageForm } from './StageForm'
import { AccommodationForm } from './AccommodationForm'
import { BackupImporter } from './BackupImporter'
import { downloadText, jsonFileSize } from '../lib/files'
import { SpeakButton } from './SpeakButton'
import { BookingSearch } from './BookingSearch'
import type { GuardianPosition } from '../lib/tourGuardian'
import { stageWeatherLocation } from '../lib/weather'
import { WeatherLinks } from './WeatherLinks'
import { useAutoSavedValue } from '../hooks/useAutoSavedValue'
import { saveNotebookField } from '../db/notebook'
import { AutoSaveStatus } from './AutoSaveStatus'
import { PositionAdjustButton } from './PositionAdjustButton'
import { parseCoordinateInput, coordinateInputError } from '../lib/gpsParse'
import { saveAccommodation } from '../db/transfers'
import { compactBackup, compactTripFile, createTripFile, readTripFile, slimBackup, slimTripFile } from '../db/backup'
import { tripFileName } from '../lib/tripFiles'
import { readApiKey } from '../lib/settings'
import { buildRegulationsPrompt } from '../lib/regulations'
import { generateGeminiCountryCheck } from '../lib/gemini'
import { saveCountryCheck } from '../db/regulations'
import type { CountryCheckResult } from '../lib/countryCheck'
import { CountryCheckActions } from './CountryCheckActions'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { RoadSurfaceBadge } from './RoadSurfaceBadge'
import { ExportDialog } from './ExportDialog'
import { SharePreviewButton } from './SharePreviewButton'

const RouteMap = lazy(() => import('./RouteMap'))
const KmlExchange = lazy(() => import('./KmlExchange'))
const StageRouteActions = lazy(() => import('./StageRouteActions'))
const StageWeather = lazy(() => import('./StageWeather'))
const IdeaImporter = lazy(() => import('./IdeaImporter').then((module) => ({ default: module.IdeaImporter })))
const JournalPanel = lazy(() => import('./JournalPanel'))
const DayPlanning = lazy(() => import('./DayPlanning'))

export function ExternalLinkButton({ href, children }: { href: string; children: ReactNode }) {
  return <a className="external-link" href={href} target="_blank" rel="noopener noreferrer">{children}<ExternalLink size={14} aria-hidden="true" /></a>
}

export function RoutepointCard({ point, compact = false }: { point: Routepoint; compact?: boolean }) {
  return (
    <article id={`routepoint-${point.id}`} tabIndex={-1} className={`point-card ${compact ? 'compact' : ''}`}>
      <div className={`point-icon category-${point.category}`}><MapPin size={20} aria-hidden="true" /></div>
      <div className="min-w-0 flex-1">
        <div className="point-meta">{categoryLabels[point.category]}<span>·</span>{point.stayMinutes} Min. Aufenthalt</div>
        <h3>{point.name}</h3>
        <RoadSurfaceBadge point={point} />
        <p>{point.description}</p>
        {!compact && <SpeakButton text={point.description} label={`Warum bin ich hier? ${point.name}`} />}
        {!compact && <>
          <div className="coordinates">lat {point.lat.toFixed(4)}, lon {point.lon.toFixed(4)}</div>
          <PositionAdjustButton point={point} />
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {validCoordinates(point) ? <ExternalLinkButton href={mapsCheckUrl(point)}>Maps-Check</ExternalLinkButton> : <span className="feedback">Ungültige Koordinaten – bitte bearbeiten.</span>}
            {point.wikipediaUrl && <ExternalLinkButton href={point.wikipediaUrl}>Wikipedia</ExternalLinkButton>}
            {point.links.map((link) => <ExternalLinkButton key={link.url} href={link.url}>{link.label}</ExternalLinkButton>)}
          </div>
          {validCoordinates(point) && <WeatherLinks location={point} name={point.name} />}
        </>}
      </div>
    </article>
  )
}

function TripNotes({ trip }: { trip: Trip }) {
  const notes = useAutoSavedValue(trip.notes, (value, expected) => saveNotebookField(trip.id, 'notes', value, expected))
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)
  async function save(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setMessage('')
    try {
      await notes.flush()
      setMessage('Notizen auf diesem Gerät gespeichert.')
    } catch (error) {
      setMessage(`Speichern fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setSaving(false)
    }
  }
  return (
    <form className="panel notes-panel" onSubmit={save}>
      <div className="section-title"><h2><StickyNote size={18} aria-hidden="true" />Dein Reisetagebuch beginnt hier</h2></div>
      <label htmlFor="trip-notes" className="field-label">Allgemeine Reisenotizen</label>
      <textarea id="trip-notes" value={notes.value} onChange={(event) => { notes.change(event.target.value); setMessage('') }} rows={7} />
      <div className="notes-footer"><span>Nur auf deinem Gerät</span><button className="button secondary small" disabled={saving || !notes.dirty}><Save size={15} aria-hidden="true" />{saving ? 'Speichert …' : 'Speichern'}</button></div>
      <AutoSaveStatus state={notes.state} onRetry={() => { void notes.flush().catch(() => {}) }} onDiscard={notes.discard} />
      <p className="feedback" role="status">{message}</p>
    </form>
  )
}

export function Overview({ trip, stages, points, accommodations, countries, onPlan, onPrint, onResearch }: {
  trip: Trip; stages: Stage[]; points: Routepoint[]; accommodations: Accommodation[]; countries: CountryInfo[]; onPlan: (id?: string) => void; onPrint: () => void; onResearch?: () => void
}) {
  const distance = stages.reduce((total, stage) => total + stage.estimatedDistanceKm, 0)
  return (
    <>
      <div className="manager-toolbar"><button className="button secondary" onClick={onPrint}><Printer size={17} aria-hidden="true" />A4-Roadbook drucken</button><button className="button secondary" onClick={onResearch}><StickyNote size={17} aria-hidden="true" />Recherche-Notizen · {trip.researchNotes?.length ?? 0}</button><ExportDialog trip={trip} stages={stages} points={points} accommodations={accommodations} /><SharePreviewButton trip={trip} stages={stages} points={points} accommodations={accommodations} countries={countries} /></div>
      <section className="trip-hero">
        <div className="hero-landscape" aria-hidden="true">
          <svg viewBox="0 0 760 330" preserveAspectRatio="xMaxYMid slice">
            <circle cx="595" cy="82" r="44" fill="#e7d0a1" opacity=".8" />
            <path d="M80 330 320 92 430 206 540 58 760 298V330Z" fill="#6d8670" />
            <path d="m320 92-46 97 48-23 27 23 10-56Z" fill="#acb69a" />
            <path d="m540 58-48 103 47-22 35 17 10-45Z" fill="#c2c6a9" />
            <path d="M70 330 304 235 420 268 598 177 760 232V330Z" fill="#3c5b49" />
            <path d="M318 330c8-41 139-22 127-60s-3-41 53-59c-38 28-47 38-25 56s-61 44-74 63" fill="#d0bb92" opacity=".85" />
            <path d="m650 280 11-27 11 27h-7v18h-8v-18zm40 22 15-37 15 37h-10v20h-10v-20z" fill="#233e32" />
          </svg>
        </div>
        <div className="hero-content">
          <span className="hero-tag"><span />Dein nächstes Abenteuer</span>
          <h2>{trip.name}</h2>
          <p>Zwischen Bergpässen und Meeresrauschen.</p>
          <div className="hero-details"><span><CalendarDays size={16} aria-hidden="true" />{formatDate(trip.startDate)} – {formatDate(trip.endDate, { day: '2-digit', month: 'short', year: 'numeric' })}</span><span><MapPin size={16} aria-hidden="true" />{trip.region}</span></div>
          <button className="button hero-button" onClick={() => onPlan()}>Reise entdecken<ArrowRight size={17} aria-hidden="true" /></button>
        </div>
        <span className="hero-caption">GUTE WEGE. GUTE GESCHICHTEN.</span>
      </section>
      <div className="stats-grid">
        {[
          { icon: Route, value: `${formatKm(distance)} km`, label: 'geplante Strecke', detail: 'Die Kurven zählen, nicht die Kilometer.' },
          { icon: CalendarDays, value: `${stages.length} Tage`, label: 'unterwegs', detail: 'Mit Zeit für die kleinen Umwege.' },
          { icon: Flag, value: `${trip.countryCodes.length} Länder`, label: 'zu entdecken', detail: countries.map((country) => country.country).join(' · ') },
          { icon: MapPin, value: `${points.length} Ziele`, label: 'auf deiner Liste', detail: 'Lieblingsorte statt Pflichtprogramm.' },
        ].map(({ icon: Icon, value, label, detail }) => <article className="stat-card" key={label}>
          <div className="stat-top"><Icon size={20} aria-hidden="true" /><span>{label}</span></div>
          <strong>{value}</strong><p>{detail}</p>
        </article>)}
      </div>
      <div className="overview-columns">
        <section className="panel">
          <div className="section-title"><div><span className="eyebrow">EIN TAG NACH DEM ANDEREN</span><h2>Dein Weg durch den Balkan</h2></div><button className="text-button" onClick={() => onPlan()}>Etappen<ArrowRight size={16} aria-hidden="true" /></button></div>
          <div className="itinerary">
            {stages.map((stage) => <button className="itinerary-row" key={stage.id} onClick={() => onPlan(stage.id)}>
              <span className={`day-marker ${stage.type === 'rest' ? 'rest' : ''}`}>{stage.type === 'ferry' ? <Ship size={17} aria-label="Fähre" /> : stage.dayNumber.toString().padStart(2, '0')}</span>
              <span className="itinerary-content"><span className="itinerary-date">{formatDate(stage.date, { weekday: 'short', day: '2-digit', month: 'short' })} · {stageLabels[stage.type]}</span><strong>{stage.title}</strong></span>
              <span className="itinerary-distance">{stage.estimatedDistanceKm ? `${formatKm(stage.estimatedDistanceKm)} km` : 'Durchatmen'}</span><ChevronRight size={16} className="muted" aria-hidden="true" />
            </button>)}
          </div>
          {stages.length === 0 && <p className="empty-state">Für diese Reise sind noch keine Etappen geplant.</p>}
          <div className="panel-footnote"><Mountain size={16} aria-hidden="true" />Alle Distanzen sind Schätzwerte – unterwegs ist Platz für Neues.</div>
        </section>
        <div className="space-y-5">
          <section className="advice-card"><span className="eyebrow">GUT ZU WISSEN</span><h2>Grenzen überqueren.<br />Nicht dein Datenlimit.</h2><p>In Bosnien-Herzegowina und Montenegro gilt kein reguläres EU-Roaming. Tarif prüfen und die Reise vorab offline öffnen.</p><span><ShieldCheck size={16} aria-hidden="true" />Dein Roadbook braucht kein Netz.</span></section>
          <TripNotes trip={trip} key={trip.id} />
        </div>
      </div>
      <Suspense fallback={<p role="status">Reisetagebuch wird geöffnet …</p>}><JournalPanel key={trip.id} trip={trip} /></Suspense>
      <section className="panel highlights-panel"><div className="section-title"><div><span className="eyebrow">DAFÜR FAHREN WIR LOS</span><h2>Kleine Stopps. Große Erinnerungen.</h2></div><MapPin size={20} className="muted" aria-hidden="true" /></div><div className="highlights-grid">{points.filter((point) => point.category === 'sight' || point.category === 'pass').slice(0, 3).map((point) => <RoutepointCard key={point.id} point={point} compact />)}</div></section>
    </>
  )
}

type StagePlannerProps = {
  trip: Trip; stages: Stage[]; points: Routepoint[]; accommodations: Accommodation[]; selectedId: string; onSelect: (id: string) => void; onStory: (id: string) => void; onPrint: () => void; gpsPosition?: GuardianPosition; onOpenResearchNote?: (note: ResearchNote) => void
}

export function StagePlanner(props: StagePlannerProps) {
  const [editing, setEditing] = useState<Stage | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Stage | null>(null)
  const [message, setMessage] = useState('')
  const stage = props.stages.find((item) => item.id === props.selectedId) ?? props.stages[0]
  return <>
      <div className="manager-toolbar"><button className="button primary" onClick={() => setEditing('new')}><Plus size={17} aria-hidden="true" />Etappe anlegen</button><button className="button secondary" disabled={!stage} onClick={() => { if (stage) setEditing(stage) }}><Pencil size={16} aria-hidden="true" />Etappe bearbeiten</button><button className="button secondary" disabled={!stage} onClick={() => { if (stage) setDeleting(stage) }}><Trash2 size={16} aria-hidden="true" />Etappe löschen</button><button className="button secondary" onClick={props.onPrint}><Printer size={17} aria-hidden="true" />A4-Roadbook drucken</button><ExportDialog trip={props.trip} stages={props.stages} points={props.points} accommodations={props.accommodations} {...(stage ? { currentStageId: stage.id } : {})} /></div>
    <p className="feedback" role="status">{message}</p>
    <StagePlannerContent {...props} />
    {editing && <StageForm trip={props.trip} stages={props.stages} {...(editing === 'new' ? {} : { stage: editing })} points={props.points} accommodations={props.accommodations} onClose={() => setEditing(null)} onSaved={(id) => { setEditing(null); props.onSelect(id); setMessage('Etappe auf diesem Gerät gespeichert.') }} />}
    {deleting && <ConfirmDialog title="Etappe löschen?" onClose={() => setDeleting(null)} onConfirm={async () => { await deleteStage(props.trip.id, deleting.id); setDeleting(null); setMessage('Etappe gelöscht. Unterkünfte und Ziele wurden behalten.') }}><p>„{deleting.title}“ und ihr Polarsteps-Entwurf werden endgültig gelöscht. Ziele, Unterkünfte und Buchungen bleiben erhalten. Andere Tage werden nicht neu nummeriert.</p></ConfirmDialog>}
  </>
}

function StagePlannerContent({ trip, stages, points, accommodations, selectedId, onSelect, onStory, gpsPosition, onOpenResearchNote }: StagePlannerProps) {
  const [editingStay, setEditingStay] = useState<{ field: 'startAccommodationId' | 'endAccommodationId'; stay?: Accommodation } | null>(null)
  const [stayMessage, setStayMessage] = useState('')
  const [stayError, setStayError] = useState('')
  const [clipboardBusy, setClipboardBusy] = useState(false)
  const stage = stages.find((item) => item.id === selectedId) ?? stages[0]
  const selectedPoints = useMemo(() => stage ? stagePoints(stage, points) : [], [stage, points])
  const selectedStays = useMemo(() => accommodations.filter((stay) => stay.id === stage?.startAccommodationId || stay.id === stage?.endAccommodationId), [accommodations, stage?.startAccommodationId, stage?.endAccommodationId])
  if (!stage) return <div className="panel empty-state">Noch keine Etappen für diese Reise vorhanden.</div>
  const activeStage = stage
  const driving = drivingMinutes(stage)
  const endStay = accommodations.find((stay) => stay.id === stage.endAccommodationId)
  const bookingDestination = endStay?.address || endStay?.name || selectedPoints.at(-1)?.name || stage.title
  const stayMinutes = selectedPoints.reduce((total, point) => total + point.stayMinutes, 0)
  const gravelPoints = selectedPoints.filter((point) => point.roadSurface === 'gravel')
  const sunset = checkSunset(stage, points)
  async function readClipboardCoordinates() {
    if (!navigator.clipboard?.readText) throw new Error('Dieser Browser bietet keinen Zugriff auf die Zwischenablage. Bitte Koordinaten manuell einfügen.')
    const text = await navigator.clipboard.readText()
    const coordinates = parseCoordinateInput(text)
    if (!coordinates) throw new Error(coordinateInputError(text))
    return coordinates
  }
  async function addEveningStop() {
    setClipboardBusy(true); setStayMessage(''); setStayError('')
    try {
      const coordinates = await readClipboardCoordinates()
      const name = window.prompt('Name des Abend-Stopps:', 'Abend-Tankstopp')
      if (name === null) return
      await createEveningFuelStop(trip.id, activeStage.id, { ...coordinates, name: name.trim() || 'Abend-Tankstopp' })
      setStayMessage('Abend-Tankstopp als letzter Etappen-Stopp vor der Ziel-Unterkunft ergänzt. Mit „Rückgängig“ wiederherstellbar.')
    } catch (reason) { setStayError(`Abend-Stopp konnte nicht übernommen werden: ${reason instanceof Error ? reason.message : String(reason)}`) }
    finally { setClipboardBusy(false) }
  }
  async function setDestinationFromClipboard() {
    setClipboardBusy(true); setStayMessage(''); setStayError('')
    try {
      const coordinates = await readClipboardCoordinates()
      const current = accommodations.find((stay) => stay.id === activeStage.endAccommodationId)
      const name = window.prompt('Name der Ziel-Unterkunft:', current?.name ?? 'Ziel-Unterkunft')
      if (name === null) return
      const saved: Accommodation = current
        ? { ...current, ...coordinates, name: name.trim() || current.name }
        : { id: crypto.randomUUID(), tripId: trip.id, name: name.trim() || 'Ziel-Unterkunft', type: 'other', address: '', ...coordinates, status: 'idea', notes: '' }
      await saveAccommodation(saved, activeStage.id, 'endAccommodationId', !current)
      setStayMessage('Ziel-Unterkunft mit GPS aktualisiert. Mit „Rückgängig“ wiederherstellbar.')
    } catch (reason) { setStayError(`Ziel-Unterkunft konnte nicht gesetzt werden: ${reason instanceof Error ? reason.message : String(reason)}`) }
    finally { setClipboardBusy(false) }
  }
  return (
    <><div className="planner-layout">
      <section className="panel stage-selector" aria-label="Tagesetappe auswählen">
        <div className="section-title"><h2>Deine {stages.length} Etappen</h2></div>
        {stages.map((item) => <button key={item.id} className={`stage-choice ${item.id === stage.id ? 'selected' : ''}`} onClick={() => onSelect(item.id)} aria-pressed={item.id === stage.id}>
          <span className="stage-choice-day">TAG {item.dayNumber.toString().padStart(2, '0')}<span>{formatDate(item.date)}</span></span>
          <strong>{item.title}</strong><span>{stageLabels[item.type]} · {formatKm(item.estimatedDistanceKm)} km</span>
        </button>)}
      </section>
      <section className="panel stage-detail" aria-label="Etappendetails">
        <div className="section-title"><span className="badge">{stageLabels[stage.type]}</span><span className="muted text-sm">{formatDate(stage.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
        <h2 className="detail-title">{stage.title}</h2>
        <div className="stage-metrics">
          <span><Route size={18} aria-hidden="true" /><strong>{formatKm(stage.estimatedDistanceKm)} km</strong>{stage.importedTrack?.partial ? 'teilweise geschätzte Distanz' : stage.importedTrack?.distanceSource ? 'Straßenrouten-Distanz' : stage.importedTrack ? 'GPX-Stützpunkt-Distanz' : 'geschätzte Distanz'}</span>
          <span><Clock3 size={18} aria-hidden="true" /><strong>{driving === undefined ? 'Offen' : formatMinutes(driving)}</strong>reine Fahrzeit (ca.)</span>
          <span><Flag size={18} aria-hidden="true" /><strong>{formatMinutes(stayMinutes)}</strong>geplante Stopps</span>
        </div>
        <div className="departure-line">Abfahrt: <strong>{stage.departureTime ?? 'Nicht geplant'}</strong><span>Ø {formatKm(stage.averageSpeedKmh)} km/h angenommen</span></div>
        <p className="muted text-sm">Fahrzeit aus Distanz und Durchschnitt; ohne Grenzen, Stau oder Fährüberfahrt.</p>
        <div className={`sunset-check ${sunset.status === 'warning' ? 'sunset-warning' : ''}`} role={sunset.status === 'warning' ? 'alert' : 'status'}>
          <Sunset size={21} aria-hidden="true" /><div><h3>Sonnenuntergangs-Check</h3>
            {sunset.status === 'unavailable' ? <p>Nicht berechenbar: {sunset.reason}</p> : <>
              <p>Geschätzte Ankunft: <strong>{formatArrivalTime(sunset.arrivalMinutes)}</strong> · Sonnenuntergang: <strong>{stage.sunsetTime}</strong></p>
              <p>{sunset.status === 'warning' ? sunset.bufferMinutes > 0 ? `Achtung: nur ${sunset.bufferMinutes} Minuten bis Sonnenuntergang – weniger als 30 Minuten Puffer!` : 'Achtung: Ankunft bei oder nach Sonnenuntergang!' : `${sunset.bufferMinutes} Minuten Puffer bis Sonnenuntergang.`}</p>
            </>}
            <small>Abfahrt + Fahrzeit + alle Verweildauern. Ohne Grenzen, Verkehr, Fährwarte-/Überfahrtszeit oder Zeitzonenwechsel. Sonnenzeiten sind ungeprüfte Ortszeit-Richtwerte für Ende September, keine astronomische Berechnung.</small>
          </div>
        </div>
        <button className="button secondary stage-story-button" onClick={() => onStory(stage.id)}><Sparkles size={17} aria-hidden="true" />Polarsteps-Story für diese Etappe</button>
        <Suspense fallback={<p role="status">Wetterkarte wird geöffnet …</p>}><StageWeather key={stage.id} stage={stage} {...(stageWeatherLocation(stage, points, accommodations) ? { location: stageWeatherLocation(stage, points, accommodations)! } : {})} /></Suspense>
        <Suspense fallback={<p role="status">Tour-Taktung wird geöffnet …</p>}><DayPlanning key={stage.id} stage={stage} points={points} accommodations={accommodations} /></Suspense>
        <Suspense fallback={<p className="page-hint" role="status">Routen-Austausch wird geöffnet …</p>}><StageRouteActions key={stage.id} trip={trip} stage={stage} points={points} accommodations={accommodations} /></Suspense>
        <Suspense fallback={<p className="page-hint" role="status">Karte wird geöffnet …</p>}>        <RouteMap points={selectedPoints} accommodations={selectedStays} researchNotes={trip.researchNotes ?? []} researchPoints={points} {...(onOpenResearchNote ? { onOpenResearchNote } : {})} {...(stage.startAccommodationId ? { startAccommodationId: stage.startAccommodationId } : {})} {...(stage.endAccommodationId ? { endAccommodationId: stage.endAccommodationId } : {})} {...(stage.importedTrack ? { trackSegments: stage.importedTrack.segments, partialTrack: !!stage.importedTrack.partial } : {})} {...(gpsPosition ? { gpsPosition } : {})} /></Suspense>
        <div className="stays-grid">
          {([
            ['Start-Unterkunft', stage.startAccommodationId, 'startAccommodationId'],
            ['Ziel-Unterkunft', stage.endAccommodationId, 'endAccommodationId'],
          ] as const).map(([label, id, field]) => {
            const stay = accommodations.find((item) => item.id === id)
            return <div className="stay-card" key={label}><span className="eyebrow"><BedDouble size={16} aria-hidden="true" />{label}</span><h3>{stay?.name ?? 'Noch offen'}</h3>{stay && <><p>{stay.address}</p><div className="booking-badges"><span className={`badge booking-${stay.status}`}>{bookingStatusLabels[stay.status]}</span>{stay.bookingNumber && <span className="badge neutral">Code: {stay.bookingNumber}</span>}</div><p>{stay.lat !== undefined && stay.lon !== undefined ? `GPS: ${stay.lat}, ${stay.lon}` : 'GPS noch offen'}</p>{stay.notes && <p className="stay-notes">{stay.notes}</p>}{stay.bookingUrl && <ExternalLinkButton href={stay.bookingUrl}>Buchung öffnen</ExternalLinkButton>}</>}<div className="point-actions">{stay && <button className="button secondary small" onClick={() => setEditingStay({ field, stay })}>{label} bearbeiten</button>}<button className="button secondary small" onClick={() => setEditingStay({ field })}>{stay ? `Neue ${label} zuordnen` : `${label} anlegen`}</button>{field === 'endAccommodationId' && <><button type="button" className="button secondary small" disabled={clipboardBusy} onClick={() => { void addEveningStop() }}><ClipboardPaste size={15} aria-hidden="true" />📋 Tankstelle aus Zwischenablage als Abend-Stopp</button><button type="button" className="button secondary small" disabled={clipboardBusy} onClick={() => { void setDestinationFromClipboard() }}><ClipboardPaste size={15} aria-hidden="true" />📋 Ziel-Unterkunft aus Zwischenablage setzen</button></>}</div></div>
          })}
        </div>
        <p className="feedback" role="status">{stayMessage}</p>{stayError && <p className="notice error" role="alert">{stayError}</p>}
        <BookingSearch key={`${stage.id}-${bookingDestination}`} destination={bookingDestination} stageDate={stage.date} />
        {stage.ferry && <div className="ferry-card"><h3><Ship size={19} aria-hidden="true" />{stage.ferry.route}</h3><p>{stage.ferry.operator}</p><dl><div><dt>Check-in</dt><dd>{stage.ferry.checkInTime ?? 'Offen'}</dd></div><div><dt>Abfahrt</dt><dd>{stage.ferry.departureTime ?? 'Offen'}</dd></div><div><dt>Ticket-Nr.</dt><dd>{stage.ferry.ticketNumber ?? 'Noch kein Ticket'}</dd></div></dl><p>{stage.ferry.notes}</p></div>}
        <h3 className="subheading">Unterwegs entdecken <span>{selectedPoints.length}</span></h3>
        {gravelPoints.length > 0 && <p className="notice error" role="alert">Schotter-/Offroad-Warnung: {gravelPoints.map((point) => point.name).join(', ')}. Zufahrt und aktuellen Zustand vor der Etappe prüfen.</p>}
        <Suspense fallback={<p role="status">Unterwegs-Notizen werden geöffnet …</p>}><JournalPanel key={trip.id} trip={trip} stage={stage} /></Suspense>
        <div className="stage-points">{selectedPoints.map((point) => <RoutepointCard point={point} key={point.id} />)}</div>
        {!selectedPoints.length && <p className="empty-state">{stage.type === 'rest' ? 'Heute ist Platz für Nichtstun. Keine Stopps geplant.' : 'Noch keine Ziele zugeordnet.'}</p>}
        <div className="stage-note"><StickyNote size={18} aria-hidden="true" /><p>{stage.notes || 'Noch keine Etappennotizen.'}</p></div>
        {stage.kurvigerUrl && <ExternalLinkButton href={stage.kurvigerUrl}>Route in Kurviger öffnen</ExternalLinkButton>}
      </section>
    </div>{editingStay && <AccommodationForm tripId={trip.id} stageId={stage.id} field={editingStay.field} {...(editingStay.stay ? { stay: editingStay.stay } : {})} onClose={() => setEditingStay(null)} onSaved={(deleted) => { setEditingStay(null); setStayMessage(deleted ? 'Unterkunft und alle Zuordnungen gelöscht. Rückgängig ist in dieser Sitzung möglich.' : 'Unterkunft und Zuordnung auf diesem Gerät gespeichert.') }} />}</>
  )
}

export function RoutepointPool({ tripId, tripName, points, stages }: { tripId: string; tripName: string; points: Routepoint[]; stages: Stage[] }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<RoutepointCategory | 'all'>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'parked'>('all')
  const [surfaceFilter, setSurfaceFilter] = useState<'all' | 'asphalt' | 'exclude-rough'>('all')
  const [compact, setCompact] = useState(true)
  const [editing, setEditing] = useState<Routepoint | 'new' | null>(null)
  const [importing, setImporting] = useState(false)
  const [message, setMessage] = useState('')
  const filtered = points.filter((point) =>
    (category === 'all' || point.category === category) &&
    (statusFilter === 'all' || (point.status ?? 'active') === statusFilter) &&
    (surfaceFilter === 'all' || (surfaceFilter === 'asphalt' ? point.roadSurface === 'asphalt' : point.roadSurface !== 'gravel' && point.roadSurface !== 'mixed')) &&
    `${point.name} ${point.description}`.toLocaleLowerCase('de-DE').includes(query.toLocaleLowerCase('de-DE')),
  )
  async function toggleParked(point: Routepoint) {
    try {
      const parked = point.status !== 'parked'
      await saveRoutepointStatus(point, parked ? 'parked' : 'active')
      setMessage(`${point.name} ${parked ? 'geparkt' : 'aktiviert'}.`)
    } catch (error) { setMessage(`Status konnte nicht geändert werden: ${error instanceof Error ? error.message : String(error)}`) }
  }
  return (
    <>
      <div className="manager-toolbar"><button className="button primary" onClick={() => setImporting(true)}><Sparkles size={17} aria-hidden="true" />KI-Ideen importieren</button><button className="button secondary" onClick={() => setEditing('new')}><Plus size={17} aria-hidden="true" />Ziel anlegen</button></div>
      <p className="feedback" role="status">{message}</p>
      <Suspense fallback={<p className="page-hint" role="status">KML-Austausch wird geöffnet …</p>}><KmlExchange tripId={tripId} tripName={tripName} points={points} /></Suspense>
      <div className="filter-bar">
        <label className="search-field"><Search size={19} aria-hidden="true" /><span className="sr-only">Ziele durchsuchen</span><input type="search" placeholder="Welchen Ort suchst du?" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <label className="category-select"><span className="sr-only">Kategorie filtern</span><select value={category} onChange={(event) => setCategory(event.target.value as RoutepointCategory | 'all')}><option value="all">Alle Kategorien</option>{Object.entries(categoryLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
        <label className="category-select"><span className="sr-only">Zielstatus filtern</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}><option value="all">Alle</option><option value="active">Nur Aktive</option><option value="parked">Geparkt</option></select></label>
        <label className="category-select"><span className="sr-only">Straßenbelag filtern</span><select value={surfaceFilter} onChange={(event) => setSurfaceFilter(event.target.value as typeof surfaceFilter)}><option value="all">Alle Beläge</option><option value="asphalt">Nur Asphalt</option><option value="exclude-rough">Schotter/Gemischt ausblenden</option></select></label>
        <div className="point-actions"><button type="button" className="button secondary small" aria-pressed={compact} onClick={() => setCompact(true)}>Kompakt</button><button type="button" className="button secondary small" aria-pressed={!compact} onClick={() => setCompact(false)}>Detail</button></div>
        <span className="muted text-sm" role="status">{filtered.length} von {points.length} Zielen</span>
      </div>
      <div className="pool-grid">{filtered.map((point) => {
        const assigned = stages.filter((stage) => stage.routepointIds.includes(point.id))
        return <div className={`panel pool-card ${point.status === 'parked' ? 'pool-card-parked' : ''}`} key={point.id}><RoutepointCard point={point} compact={compact} /><div className="pool-assignment"><Route size={14} aria-hidden="true" />{assigned.length ? assigned.map((stage) => `Tag ${stage.dayNumber}`).join(' · ') : 'Noch frei · Idee für unterwegs'}{point.status === 'parked' ? ' · Geparkt' : ''}</div><div className="point-actions"><button className="button secondary small" onClick={() => setEditing(point)} aria-label={`${point.name} bearbeiten`}><Pencil size={15} aria-hidden="true" />Bearbeiten</button><button type="button" className="button secondary small" onClick={() => { void toggleParked(point) }}>{point.status === 'parked' ? 'Aktivieren' : 'Parken'}</button></div></div>
      })}</div>
      {!filtered.length && <div className="panel empty-state">Keine passenden Ziele gefunden. Versuche einen anderen Suchbegriff oder Filter.</div>}
      <p className="page-hint"><Globe2 size={15} aria-hidden="true" />Beschreibungen und Koordinaten sind offline dabei. Externe Links benötigen Internet.</p>
      {importing && <Suspense fallback={<p role="status">Importvorschau wird geöffnet …</p>}><IdeaImporter tripId={tripId} onClose={() => setImporting(false)} onImported={(added) => { setImporting(false); setQuery(''); setCategory('all'); setMessage(`${added.length} Ziele auf diesem Gerät importiert. Perlenkette öffnen, um sie einzuplanen.`) }} /></Suspense>}
      {editing && <RoutepointForm tripId={tripId} {...(editing === 'new' ? {} : { point: editing })} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setMessage('Ziel auf diesem Gerät gespeichert.') }} />}
    </>
  )
}

export function CountryInfos({ countries, references }: { countries: CountryInfo[]; references: CountryInfo[] }) {
  const extraCountries = references.filter((reference) => !countries.some((country) => canonicalCountryCode(country.countryCode) === reference.countryCode))
  const [settings] = useState(readApiKey)
  const [consent, setConsent] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number; running: boolean } | null>(null)
  const [batchResults, setBatchResults] = useState<Record<string, CountryCheckResult>>({})
  const [batchErrors, setBatchErrors] = useState<Record<string, string>>({})
  const online = useOnlineStatus()
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const canDirect = Boolean(settings.key && consent && online)

  async function checkAllCountries() {
    if (!settings.key || !consent || !online || progress?.running || !countries.length) return
    const controller = new AbortController()
    request.current = controller
    setBatchResults({})
    setBatchErrors({})
    setProgress({ done: 0, total: countries.length, running: true })
    try {
      for (let index = 0; index < countries.length; index++) {
        const country = countries[index]!
        controller.signal.throwIfAborted()
        try {
          const result = await generateGeminiCountryCheck(buildRegulationsPrompt(country), country.country, settings.key, controller.signal)
          if (!controller.signal.aborted) setBatchResults((previous) => ({ ...previous, [country.id]: result }))
        } catch (error) {
          if (controller.signal.aborted) break
          setBatchErrors((previous) => ({ ...previous, [country.id]: error instanceof Error ? error.message : String(error) }))
        }
        setProgress({ done: index + 1, total: countries.length, running: true })
        if (index + 1 < countries.length && !controller.signal.aborted) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 700))
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) setBatchErrors((previous) => ({ ...previous, __batch: error instanceof Error ? error.message : String(error) }))
    } finally {
      setProgress((current) => current ? { ...current, running: false } : current)
    }
  }

  async function applyCheck(country: CountryInfo, result: CountryCheckResult) {
    await saveCountryCheck(country, result)
    setBatchResults((previous) => { const updated = { ...previous }; delete updated[country.id]; return updated })
  }

  return (
    <div className="space-y-5">
      <div className="notice"><TriangleAlert size={20} aria-hidden="true" /><p>Ungeprüfte Planungshilfe, keine verbindliche Reiseberatung. Balkan-/Baltikum-Angaben stammen aus der Reisevorlage (September 2026, Tarifstand Mai 2026); Katalog-Ergänzungen sind konservative Notizen ohne bestätigte Anbieter-Weltzonen. Insbesondere 12 €/MB, Mautpreise, Einreise, Notrufnummern und Versicherungsnachweise vor Abfahrt offiziell bestätigen.</p></div>
      <section className="panel country-batch-check">
        <h2>Aktuelle Länderprüfung</h2>
        <p>Der Direktabruf nutzt pro Land zuerst Google Search mit Quellenbelegen und danach einen getrennten Gemini-Aufruf für JSON. Jedes Ergebnis bleibt bis zur Vorschau und einzelnen Übernahme unverändert. Kosten und Googles Datenverarbeitung beachten.</p>
        {settings.message && <p className="notice error" role="alert">{settings.message}</p>}
        {settings.key && <label className="story-consent"><input type="checkbox" checked={consent} disabled={progress?.running} onChange={(event) => setConsent(event.target.checked)} /><span>Ich stimme zu, die Länder-/Motorrad-Prüfprompts ohne eigene Notizen an Gemini und Google Search zu senden. Es können API-Kosten entstehen.</span></label>}
        {!settings.key && <p className="page-hint">Für den Direktabruf einen eigenen Gemini-Key unter Polarsteps-Story → Lokale Einstellungen hinterlegen. Kopierbarer Prompt und manuelle JSON-Eingabe funktionieren ohne Key.</p>}
        {settings.key && consent && <button type="button" className="button primary" disabled={!online || progress?.running || !countries.length} onClick={() => { void checkAllCountries() }}>{progress?.running ? `Länder prüfen · ${progress.done} / ${progress.total}` : 'Alle aktiven Reiseländer prüfen'}</button>}
        {progress?.running && <><progress max={progress.total} value={progress.done} aria-label="Fortschritt Länderprüfung" /><button type="button" className="button secondary small" onClick={() => request.current?.abort()}>Sammel-Check abbrechen</button></>}
        {progress && <p className="feedback" role="status">{progress.running ? `Prüfungen abgeschlossen: ${progress.done} / ${progress.total}.` : `Sammel-Check beendet: ${progress.done} / ${progress.total}. Ergebnisse bitte einzeln prüfen und übernehmen.`}</p>}
        {batchErrors.__batch && <p className="notice error" role="alert">{batchErrors.__batch}</p>}
        {!online && <p className="feedback">Offline: Länderinfos und manuelle JSON-Prüfung bleiben verfügbar; Gemini benötigt Internet.</p>}
      </section>
      {countries.map((country) => <CountryInfoCard country={country} key={country.id} apiKey={settings.key} canDirect={canDirect} {...(batchResults[country.id] ? { batchResult: batchResults[country.id] } : {})} {...(batchErrors[country.id] ? { batchError: batchErrors[country.id] } : {})} onApply={applyCheck} />)}
      {!countries.length && <div className="panel empty-state">Für diese Reise sind noch keine Länderinfos hinterlegt.</div>}
      {extraCountries.length > 0 && <details className="country-references"><summary>Länder-Referenz · Europa, Mittelmeer &amp; Kaukasus ({extraCountries.length})</summary>      <div className="space-y-5">{extraCountries.map((country) => <CountryInfoCard key={country.id} country={country} apiKey={settings.key} canDirect={canDirect} onApply={applyCheck} />)}</div></details>}
    </div>
  )
}

function CountryInfoCard({ country, apiKey, canDirect, batchResult, batchError, onApply }: {
  country: CountryInfo; apiKey: string; canDirect: boolean; batchResult?: CountryCheckResult; batchError?: string
  onApply: (country: CountryInfo, result: CountryCheckResult) => Promise<void>
}) {
  return <section className="panel country-panel">
        <div className="section-title"><h2><span className="country-code">{country.countryCode}</span>{country.country}</h2>{country.foreignOfficeUrl ? <ExternalLinkButton href={country.foreignOfficeUrl}>Auswärtiges Amt</ExternalLinkButton> : <span className="muted text-sm">Reisehinweise-Link noch ergänzen.</span>}</div>
        <div className={`notice ${country.roamingZone === 'WZ3_EXPENSIVE' ? 'roaming-warning' : ''}`}><TriangleAlert size={18} aria-hidden="true" /><div><strong>{country.roamingZone === 'WZ3_EXPENSIVE' ? 'Nicht-EU · potenziell teures Roaming (Warnzone)' : country.roamingZone === 'WZ1_EU' ? 'EU / EWR · Roaming nach Tarif prüfen' : 'Roamingzone noch ungeklärt'}</strong><p>{country.roamingWarning}</p><SpeakButton text={`${country.country}. ${country.roamingWarning}`} label={`Roaming-Warnung ${country.country}`} /></div></div>
        <div className="country-grid">{[
          ['Motorrad-Maut & Vignette', country.tollMotorcycle],
          ...(country.tollsAndVignette !== country.tollMotorcycle ? [['Bisherige / eigene Mautnotiz', country.tollsAndVignette]] : []),
          ['Kostenschätzung (Vorlage)', country.tollCostEstimate],
          ['Roaming & Mobilfunk', country.roamingAndMobile],
          ['Einreise & Dokumente', country.entryAndDocuments],
          ['Versicherung & ADAC', country.insuranceAndAdac],
          ['Kreditkarten-Länderfreigabe & Bargeld', country.creditCardAndCash ?? creditCardPlanningNote],
          [country.greenCardRequired === true ? 'Grüne Karte einplanen (Vorlage)' : country.greenCardRequired === false ? 'Versicherungsnachweis / Sonderregel' : 'Nachweispflicht noch ungeklärt', country.greenCardNote],
        ].map(([label, text]) => <div key={label}><h3>{label}</h3><p>{text}</p></div>)}</div>
        <p className="page-hint">Hinweis: Die kostenlose offizielle App „Sicher Reisen“ des Auswärtigen Amts hilft auch unterwegs, wenn die Reisehinweis-Webseite wegen Mobilfunk- oder WAF-Rate-Limits gerade nicht lädt.</p>
        <div className="emergency-numbers"><strong>Notruf</strong>{country.emergencyNumbers.length ? country.emergencyNumbers.map((emergency) => <a key={`${emergency.label}-${emergency.number}`} href={`tel:${emergency.number}`}>{emergency.label}<strong>{emergency.number}</strong></a>) : <span>Lokale Notrufnummern vor Abreise recherchieren.</span>}</div>
        <p className="country-note">{country.notes}</p>
        {bipAndGoNote(country.countryCode) && !country.tollMotorcycle.includes('Bip&Go') && <p className="notice">{bipAndGoNote(country.countryCode)}</p>}
        {country.countryCheck && <section className="country-check-sources"><h3>Quellen der letzten übernommenen Prüfung</h3><p>{new Date(country.countryCheck.checkedAt).toLocaleString('de-DE')} · Abrufdatum, kein Gültigkeitsnachweis.</p><ul>{country.countryCheck.sources.map((source) => <li key={source.url}><ExternalLinkButton href={source.url}>{source.title}</ExternalLinkButton></li>)}</ul></section>}
        <CountryCheckActions country={country} apiKey={apiKey} canDirect={canDirect} {...(batchResult ? { batchResult } : {})} {...(batchError ? { batchError } : {})} onApply={onApply} />
      </section>
}

export function BackupView({ trip, stages = [], points = [], accommodations = [], countries = [], onTripImported }: {
  trip?: Trip; stages?: Stage[]; points?: Routepoint[]; accommodations?: Accommodation[]; countries?: CountryInfo[]; onTripImported?: (trip: Trip) => void
}) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [storageMessage, setStorageMessage] = useState('')
  const [tripCommitMessage, setTripCommitMessage] = useState('')
  const [incrementTripVersion, setIncrementTripVersion] = useState(true)
  const [tripExportMessage, setTripExportMessage] = useState('')
  const [slim, setSlim] = useState(false)
  const [sizes, setSizes] = useState<{ backup: string; trip?: string } | null>(null)
  const [sizeError, setSizeError] = useState('')
  useEffect(() => {
    let active = true
    async function estimate() {
      try {
        const backup = await createBackup()
        const file = trip ? await readTripFile(trip.id) : undefined
        if (active) {
          setSizes({
            backup: jsonFileSize(JSON.stringify(slim ? slimBackup(backup) : compactBackup(backup))),
            ...(file ? { trip: jsonFileSize(JSON.stringify(slim ? slimTripFile(file) : compactTripFile(file))) } : {}),
          })
          setSizeError('')
        }
      } catch (error) { if (active) { setSizes(null); setSizeError(`Größenschätzung fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) } }
    }
    void estimate()
    return () => { active = false }
  }, [slim, trip])
  async function download() {
    setBusy(true)
    setMessage('')
    try {
      const backup = await createBackup()
      const text = JSON.stringify(slim ? slimBackup(backup) : compactBackup(backup))
      downloadText(`motoroadbook-backup-${new Date().toISOString().slice(0, 10)}.json`, text, 'application/json')
      setMessage(`Backup erstellt (${jsonFileSize(text)}) und Download gestartet. Bitte die Datei sicher aufbewahren.`)
    } catch (error) {
      setMessage(`Export fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setBusy(false)
    }
  }
  async function persist() {
    try {
      if (!navigator.storage?.persist) {
        setStorageMessage('Dieser Browser unterstützt keine Anfrage für dauerhaften Speicher. Bitte regelmäßig ein Backup exportieren.')
        return
      }
      const granted = await navigator.storage.persist()
      setStorageMessage(granted ? 'Dauerhafter Speicher wurde vom Browser gewährt. Backups bleiben trotzdem wichtig.' : 'Der Browser hat die Anfrage nicht gewährt. Deine Daten bleiben lokal; regelmäßige Backups werden empfohlen.')
    } catch (error) {
      setStorageMessage(`Speicheranfrage fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  async function downloadTrip() {
    if (!trip) return
    setBusy(true); setTripExportMessage('')
    try {
      const file = await createTripFile(trip.id, tripCommitMessage, incrementTripVersion)
      const text = JSON.stringify(slim ? slimTripFile(file) : compactTripFile(file))
      downloadText(tripFileName(file), text, 'application/json')
      setTripExportMessage(`Einzelreise v${file.version} erstellt (${jsonFileSize(text)}); Download gestartet.`)
    } catch (error) { setTripExportMessage(`Einzelreise-Export fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) } finally { setBusy(false) }
  }
  return (
    <div className="backup-layout">
      <section className="panel backup-card"><span className="large-icon"><ArrowDownToLine size={30} aria-hidden="true" /></span><span className="eyebrow">DEINE DATEN GEHÖREN DIR</span><h2>Ein Backup für alle Wege.</h2><p>Exportiere alle Reisen, Etappen, Ziele, Unterkünfte, Länderinfos und Checklisten als JSON-Datei. Direkt von deinem Gerät, ohne Cloud und ohne Konto.</p><label className="story-consent"><input type="checkbox" checked={slim} onChange={(event) => setSlim(event.target.checked)} /><span>Schlankes Backup (ohne Wetter- &amp; Routen-Cache)</span></label><p className="page-hint">Gilt für beide Exporte. Wetterdaten und Perlenketten-Routencache fehlen; Einstellungen, berechnete Etappenrouten und importierte GPX-Spuren bleiben erhalten. Lokale Daten werden nicht verändert.</p><button className="button primary" onClick={download} disabled={busy}><ArrowDownToLine size={18} aria-hidden="true" />{busy ? 'Exportiert …' : 'JSON-Backup herunterladen'}{!busy && sizes && <span aria-hidden="true"> (ca. {sizes.backup})</span>}</button><p className="feedback" role="status">{message || sizeError}</p>
        {trip && <div className="manager-toolbar export-entry-buttons"><ExportDialog trip={trip} stages={stages} points={points} accommodations={accommodations} /><SharePreviewButton trip={trip} stages={stages} points={points} accommodations={accommodations} countries={countries} /></div>}
        {trip && <div className="single-trip-export"><h3>Aktive Reise einzeln exportieren</h3><p className="page-hint">Nur „{trip.name}“ mit ihren zugehörigen Datensätzen. Das vollständige JSON-Backup bleibt davon unabhängig.</p><label className="story-field">Versionsnotiz / Commit-Message<input maxLength={160} value={tripCommitMessage} onChange={(event) => setTripCommitMessage(event.target.value)} placeholder="z. B. Koman-Fähre raus, mehr Durmitor" /></label><label className="story-consent"><input type="checkbox" checked={incrementTripVersion} onChange={(event) => setIncrementTripVersion(event.target.checked)} /><span>Versionsnummer beim Export erhöhen (v{(trip.version ?? 1) + (incrementTripVersion ? 1 : 0)})</span></label><button className="button secondary" onClick={() => { void downloadTrip() }} disabled={busy || !tripCommitMessage.trim()}><ArrowDownToLine size={17} aria-hidden="true" />Einzelreise-JSON herunterladen{sizes?.trip && <span aria-hidden="true"> (ca. {sizes.trip})</span>}</button><p className="feedback" role="status">{tripExportMessage}</p></div>}
        <div className="backup-includes">{['Alle Reisen & Notizen', 'Etappen & Fährinformationen', 'Ziele & Unterkünfte', 'Länder- & Reiseinfos', 'Packliste & Motorrad-Check'].map((text) => <span key={text}><Check size={16} aria-hidden="true" />{text}</span>)}</div></section>
      <section className="panel backup-info"><ShieldCheck size={27} aria-hidden="true" /><h2>Lokal. Privat. Offline.</h2><p>Deine Planung liegt in der IndexedDB dieses Browsers. Nach dem ersten vollständigen Laden und dem Offline-Bereit-Hinweis lässt sich die App ohne Netz öffnen. Perlenketten, GPX-Geometrie und Story-Entwürfe sind im Export enthalten; lokale API-Keys nicht.</p><p>Browserdaten löschen, privater Modus oder ein Gerätewechsel können lokale Daten entfernen. Ein Export ist deshalb dein wichtigstes Sicherheitsnetz.</p><button className="button secondary" onClick={persist}>Dauerhaften Speicher anfragen</button><p className="feedback" role="status">{storageMessage}</p><div className="notice"><StickyNote size={18} aria-hidden="true" /><p>Für den Gerätewechsel zuerst exportieren und die Datei über OneDrive übertragen. Der bestätigte Import ersetzt den lokalen Stand. Kartenkacheln und externe Webseiten werden nicht mitgesichert.</p></div><h3>Auf dem Smartphone installieren</h3><p>Android/Chrome: Browsermenü → „App installieren“. iPhone/Safari: Teilen → „Zum Home-Bildschirm“. Installation über HTTPS, lokal am Laptop auch über localhost.</p></section>
      <BackupImporter {...(trip ? { trip } : {})} onTripImported={(imported) => onTripImported?.(imported)} />
      <section className="panel companion-help"><h2>Hilfe für Mitfahrer · iPhone &amp; erste Schritte</h2><ol>
        <li>App-Adresse in Safari öffnen. Über „Teilen“ → „Zum Home-Bildschirm“ → „Hinzufügen“ wie eine App ablegen. Einmal online laden und auf „offline verfügbar“ warten.</li>
        <li>Oben über das Barrierefreiheits-Symbol Schrift vergrößern oder Sonnen-Kontrast aktivieren. Für Vorlesen unter iPhone-Einstellungen → Bedienungshilfen → Gesprochene Inhalte / Lesen &amp; Sprechen eine deutsche Stimme herunterladen (Bezeichnung je nach iOS-Version). Ohne lokale Stimme wird nichts online vorgelesen.</li>
        <li>Nach Änderungen regelmäßig „JSON-Backup herunterladen“. In „Dateien“ oder OneDrive sicher ablegen. Am anderen Gerät auswählen und die Vorschau prüfen: Der bestätigte Import ersetzt dort alle Reisedaten, er führt nichts zusammen. Vorher dessen Stand sichern.</li>
        <li>KI ist freiwillig: Prompt kopieren funktioniert immer ohne Key. Für Direktabrufe in Google AI Studio einen eigenen Gemini-Key erstellen, für Bilder im eigenen Google-Cloud-Projekt Billing aktivieren und Budget-/Kontingentwarnungen prüfen. Unter „Polarsteps-Story“ → „Lokale Einstellungen“ den Key nur auf einem vertrauenswürdigen Gerät hinterlegen. Niemals per Chat/Backup teilen; bei Verlust widerrufen. Bilder kosten zusätzlich, Abrechnungswarnungen sind kein verlässliches Ausgabenlimit.</li>
      </ol><p>Ohne Key bleiben Planung, Story-/Bild-Prompts, Backups und Druck verfügbar. Booking.com und KI-Direktabrufe benötigen Internet.</p></section>
    </div>
  )
}
