import { useMemo, useState } from 'react'
import { Download, ExternalLink, Share2 } from 'lucide-react'
import type { Accommodation, Routepoint, Stage, Trip } from '../types/tour'
import { buildKurvigerPointsUrl, generateZumoGpx, kurvigerPointLimitWarning, type GpxExportOptions } from '../lib/routeExport'
import { downloadText, fileStem } from '../lib/files'
import { validCoordinates } from '../lib/geo'
import { Dialog } from './Dialog'

type Scope = 'current' | 'selected' | 'all'
type Props = { trip: Trip; stages: Stage[]; points: Routepoint[]; accommodations: Accommodation[]; currentStageId?: string }
const initialOptions: GpxExportOptions = { waypoints: true, route: true, track: true, accommodations: false }

function stageCoordinates(stage: Stage, points: readonly Routepoint[], stays: ReadonlyMap<string, Accommodation>) {
  const coordinates: { lat: number; lon: number }[] = []
  for (const [id, accommodation] of [[stage.startAccommodationId, true], ...stage.routepointIds.map((pointId) => [pointId, false] as const), [stage.endAccommodationId, true]] as const) {
    if (!id) continue
    const point = accommodation ? stays.get(id) : points.find((item) => item.id === id)
    if (point?.lat !== undefined && point.lon !== undefined && validCoordinates({ lat: point.lat, lon: point.lon })) coordinates.push({ lat: point.lat, lon: point.lon })
  }
  return coordinates
}

export function ExportDialog({ trip, stages, points, accommodations, currentStageId }: Props) {
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState<Scope>(currentStageId ? 'current' : 'all')
  const [selectedIds, setSelectedIds] = useState<string[]>(currentStageId ? [currentStageId] : stages.map((stage) => stage.id))
  const [options, setOptions] = useState(initialOptions)
  const [message, setMessage] = useState('')
  const sortedStages = useMemo(() => [...stages].sort((a, b) => a.dayNumber - b.dayNumber), [stages])
  const chosenStages = scope === 'all' ? sortedStages : scope === 'current'
    ? sortedStages.filter((stage) => stage.id === currentStageId).slice(0, 1)
    : sortedStages.filter((stage) => selectedIds.includes(stage.id))
  const stayById = useMemo(() => new Map(accommodations.map((stay) => [stay.id, stay])), [accommodations])
  const selectedPoints = chosenStages.flatMap((stage) => stageCoordinates(stage, points, stayById))
  const overviewWarning = kurvigerPointLimitWarning(selectedPoints.length)
  const trackPointCount = chosenStages.reduce((sum, stage) => sum + (stage.importedTrack?.segments.reduce((n, segment) => n + segment.length, 0) ?? 0), 0)
  const waypointCount = chosenStages.reduce((sum, stage) =>
    sum + (options.waypoints ? stage.routepointIds.length : 0) +
      (options.waypoints && options.accommodations ? Number(!!stage.startAccommodationId) + Number(!!stage.endAccommodationId) : 0), 0)
  const estimatedBytes = 250 + waypointCount * 150 + (options.route ? chosenStages.reduce((sum, stage) => sum + stage.routepointIds.length + 2, 0) * 145 : 0) + (options.track ? trackPointCount * 55 : 0)
  const contentActive = options.waypoints || options.route || options.track
  const overviewUrl = selectedPoints.length && !overviewWarning ? buildKurvigerPointsUrl(selectedPoints) : ''

  function applyPreset(preset: 'garmin' | 'kurviger' | 'favorites') {
    setOptions(preset === 'garmin'
      ? { waypoints: true, route: true, track: true, accommodations: false }
      : preset === 'kurviger'
        ? { waypoints: true, route: true, track: false, accommodations: false }
        : { waypoints: true, route: false, track: false, accommodations: false })
    setMessage('')
  }

  function download() {
    if (!contentActive) { setMessage('Bitte mindestens einen GPX-Inhalt aktivieren.'); return }
    if (!chosenStages.length) { setMessage('Bitte mindestens eine Etappe auswählen.'); return }
    try {
      const xml = generateZumoGpx(trip, chosenStages, Object.fromEntries(accommodations.map((stay) => [stay.id, stay])), Object.fromEntries(points.map((point) => [point.id, point])), options)
      const label = scope === 'current' ? `tag-${chosenStages[0]!.dayNumber}` : scope === 'selected' ? 'auswahl' : 'tour'
      downloadText(`motoroadbook-${fileStem(trip.name)}-${label}.gpx`, xml, 'application/gpx+xml')
      setMessage('GPX-Download gestartet. Datei vor der Fahrt auf dem Zielgerät prüfen.')
    } catch (error) { setMessage(`GPX-Export fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) }
  }

  return <>
    <button type="button" className="button secondary" onClick={() => { setOpen(true); setMessage('') }}><Download size={17} aria-hidden="true" />GPX / Kurviger exportieren</button>
    {open && <Dialog title="GPX- & Kurviger-Export" onClose={() => setOpen(false)} wide>
      <div className="dialog-copy export-dialog">
        <fieldset><legend>Umfang</legend>
          <label><input type="radio" name="export-scope" checked={scope === 'current'} disabled={!currentStageId} onChange={() => setScope('current')} />Nur aktuelle Etappe</label>
          <label><input type="radio" name="export-scope" checked={scope === 'selected'} onChange={() => setScope('selected')} />Ausgewählte Etappen</label>
          {scope === 'selected' && <div className="export-stage-list">{sortedStages.map((stage) => <label key={stage.id}><input type="checkbox" checked={selectedIds.includes(stage.id)} onChange={(event) => setSelectedIds((ids) => event.target.checked ? [...new Set([...ids, stage.id])] : ids.filter((id) => id !== stage.id))} />Tag {stage.dayNumber} · {stage.title}</label>)}</div>}
          <label><input type="radio" name="export-scope" checked={scope === 'all'} onChange={() => setScope('all')} />Ganze Tour</label>
        </fieldset>
        <fieldset><legend>Inhalt</legend>
          {([
            ['waypoints', 'Wegpunkte (<wpt>)'],
            ['route', 'Route (<rte>)'],
            ['track', 'Track (<trk>)'],
            ['accommodations', 'Unterkünfte als Wegpunkte'],
          ] as const).map(([key, label]) => <label key={key}><input type="checkbox" checked={options[key]} disabled={key === 'accommodations' && !options.waypoints} onChange={(event) => { setOptions((value) => ({ ...value, [key]: event.target.checked })); setMessage('') }} />{label}</label>)}
        </fieldset>
        <div className="export-presets"><strong>1-Klick-Presets</strong><button type="button" className="button secondary small" onClick={() => applyPreset('garmin')}>Garmin Zumo XT (Empfohlen)</button><button type="button" className="button secondary small" onClick={() => applyPreset('kurviger')}>Kurviger.de (GPX-Import)</button><button type="button" className="button secondary small" onClick={() => applyPreset('favorites')}>Nur Favoriten / Ziele</button></div>
        <section className="export-preview" aria-label="Exportvorschau"><h3>Live-Vorschau</h3><p>{chosenStages.length} Etappen · {waypointCount} Wegpunkte · {options.track ? trackPointCount : 0} Trackpunkte · ca. {estimatedBytes < 1024 ? `${estimatedBytes} B` : `${(estimatedBytes / 1024).toFixed(1)} KB`}</p></section>
        <section className="export-kurviger"><h3><Share2 size={18} aria-hidden="true" />Kurviger-Weblinks</h3>
          {chosenStages.map((stage) => {
            const coordinates = stageCoordinates(stage, points, stayById)
            const warning = kurvigerPointLimitWarning(coordinates.length)
            return warning
              ? <p key={stage.id} className="notice" role="status">Tag {stage.dayNumber}: {warning} Bitte GPX verwenden.</p>
              : coordinates.length ? <p key={stage.id}><a href={buildKurvigerPointsUrl(coordinates)} target="_blank" rel="noopener noreferrer">Tag {stage.dayNumber} in Kurviger öffnen <ExternalLink size={14} aria-hidden="true" /></a></p> : null
          })}
          {chosenStages.length > 1 && overviewUrl && <p><a href={overviewUrl} target="_blank" rel="noopener noreferrer">Übersicht der ausgewählten Tage in Kurviger öffnen <ExternalLink size={14} aria-hidden="true" /></a></p>}
          {chosenStages.length > 1 && overviewWarning && <p className="notice" role="status">{overviewWarning} Bitte lieber die GPX-Datei nutzen.</p>}
          <p>Link-Auswahl enthält {selectedPoints.length} gültige Punkte. Die Links werden extern bei Kurviger geöffnet.</p>
        </section>
      </div>
      {!contentActive && <p className="notice error" role="alert">Bitte mindestens einen Inhalt aktivieren.</p>}
      <p className="feedback" role="status">{message}</p>
      <div className="dialog-actions"><button type="button" className="button secondary" onClick={() => setOpen(false)}>Schließen</button><button type="button" className="button primary" disabled={!contentActive || !chosenStages.length} onClick={download}><Download size={16} aria-hidden="true" />GPX-Datei herunterladen</button></div>
    </Dialog>}
  </>
}
