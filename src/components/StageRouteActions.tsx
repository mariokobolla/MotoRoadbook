import { useMemo, useState, type ChangeEvent } from 'react'
import { Download, ExternalLink, Upload } from 'lucide-react'
import type { Accommodation, Routepoint, Stage, Trip } from '../types/tour'
import { buildKurvigerPlanUrl, generateZumoGpx, parseGpxRouteOrTrack, type ParsedGpx } from '../lib/routeExport'
import { downloadText, fileStem } from '../lib/files'
import { setStageGpx } from '../db/transfers'
import { ConfirmDialog, Dialog } from './Dialog'
import { formatKm } from '../lib/format'

export default function StageRouteActions({ trip, stage, stages, points, accommodations }: { trip: Trip; stage: Stage; stages: Stage[]; points: Routepoint[]; accommodations: Accommodation[] }) {
  const [preview, setPreview] = useState<ParsedGpx | null>(null), [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [removing, setRemoving] = useState(false)
  const url = useMemo(() => {
    try { return { href: buildKurvigerPlanUrl(stage, accommodations.find((stay) => stay.id === stage.startAccommodationId), points, accommodations.find((stay) => stay.id === stage.endAccommodationId)), error: '' } } catch (error) { return { href: '', error: error instanceof Error ? error.message : String(error) } }
  }, [stage, accommodations, points])
  function download(all: boolean) {
    try {
      const xml = generateZumoGpx(trip, all ? stages : [stage], Object.fromEntries(accommodations.map((stay) => [stay.id, stay])), Object.fromEntries(points.map((point) => [point.id, point])))
      downloadText(`motoroadbook-${fileStem(trip.name)}-${all ? 'tour' : `tag-${stage.dayNumber}`}.gpx`, xml, 'application/gpx+xml')
      setMessage('GPX-Download gestartet. Route und ggf. Referenztrack vor der Fahrt auf dem Garmin prüfen.')
    } catch (error) { setMessage(`GPX-Export fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) }
  }
  async function read(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget, file = input.files?.[0]
    if (!file) return
    setBusy(true); setMessage('')
    try { setPreview(parseGpxRouteOrTrack(await file.text())) } catch (error) { setMessage(`GPX-Import fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) } finally { setBusy(false); input.value = '' }
  }
  async function commit() {
    if (!preview) throw new Error('GPX-Vorschau fehlt.')
    setBusy(true); setMessage('')
    try { await setStageGpx(trip.id, stage.id, preview); setPreview(null); setMessage('GPX-Spur und Haversine-Distanz übernommen. Ziele, Beschreibungen, Unterkünfte und Story-Entwürfe bleiben erhalten.') } catch (error) { setMessage(`GPX-Übernahme fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) } finally { setBusy(false) }
  }
  return <section className="route-exchange" aria-label="Kurviger und Garmin"><h3>Kurviger &amp; Garmin Zumo XT</h3><div className="story-actions">
    {url.href && <a className="button secondary" href={url.href} target="_blank" rel="noopener noreferrer">In Kurviger planen<ExternalLink size={16} aria-hidden="true" /></a>}
    <button className="button secondary" onClick={() => download(false)}><Download size={16} aria-hidden="true" />Etappe als Garmin-GPX</button><button className="button secondary" onClick={() => download(true)}><Download size={16} aria-hidden="true" />Ganze Tour als Garmin-GPX</button>
    </div>{url.error && <p className="feedback">Kurviger-Link nicht verfügbar: {url.error} Unterkünfte unten bearbeiten oder über „Etappe bearbeiten“ zuordnen.</p>}
    <label className="story-field gpx-upload"><span><Upload size={16} aria-hidden="true" /> Kurviger-GPX hochladen</span><input type="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" disabled={busy} onChange={(event) => { void read(event) }} /></label>
    {stage.importedTrack && <div className="stored-track"><p><strong>GPX-Spur hinterlegt:</strong> {stage.importedTrack.name} · {stage.importedTrack.segments.reduce((sum, segment) => sum + segment.length, 0).toLocaleString('de-DE')} Punkte · {formatKm(stage.importedTrack.distanceKm)} km</p><button className="button secondary small" onClick={() => setRemoving(true)}>GPX-Spur entfernen</button></div>}
    <p className="page-hint">GPX 1.1 mit Wegpunkten, Route und optionaler Referenzspur. Garmin kann die Route anhand seiner Karten neu berechnen; Geräte-/Punktlimits und Verlauf vor der Fahrt prüfen. Kein direkter Gerätetransfer. GPX-Geometrie bleibt unabhängig von später bearbeiteten Zielen / Unterkünften; bei Routenänderungen neu importieren.</p>
    <p className="feedback" role="status">{message}</p>
    {preview && <Dialog title="Kurviger-GPX übernehmen" onClose={() => setPreview(null)} busy={busy}><div className="dialog-copy"><h3>{preview.name}</h3><p>{preview.source === 'track' ? 'Track' : 'Route'} · {preview.trackpoints.length.toLocaleString('de-DE')} Punkte · {preview.segments.length} Segmente · {formatKm(preview.distanceKm)} km</p><p>{preview.waypoints.length} Wegpunkte in der Datei. Bestehende Etappenziele und deren Beschreibungen werden nicht ersetzt.</p><p>Die Distanz wird aus allen importierten Segmenten ohne 1,35-Faktor berechnet. Das ist die Haversine-Summe der Stützpunkte, keine Höhenkorrektur oder neue Straßenberechnung. Sie ersetzt die bisherigen Kilometer; die Fahrzeit bleibt eine Schätzung mit deiner Durchschnittsgeschwindigkeit.</p></div>{preview.warnings.map((warning) => <p className="notice" key={warning}>{warning}</p>)}<p className="feedback" role="status">{message}</p><div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={() => setPreview(null)}>Abbrechen</button><button className="button primary" disabled={busy} onClick={() => { void commit() }}>GPX-Distanz und Spur übernehmen</button></div></Dialog>}
    {removing && <ConfirmDialog title="GPX-Spur entfernen?" confirmLabel="Spur entfernen" onClose={() => setRemoving(false)} onConfirm={async () => { await setStageGpx(trip.id, stage.id, null); setRemoving(false); setMessage('GPX-Spur entfernt. Die zuletzt gespeicherte Distanz bleibt erhalten und lässt sich nun manuell bearbeiten.') }}><p>Die importierte Geometrie dieser Etappe wird entfernt. Ziele, Buchungen und der bisherige Kilometerwert bleiben erhalten.</p></ConfirmDialog>}
  </section>
}
