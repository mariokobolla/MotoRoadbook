import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Download, ExternalLink, Upload } from 'lucide-react'
import type { Accommodation, Routepoint, Stage, Trip } from '../types/tour'
import { buildKurvigerPlanUrl, generateZumoGpx, parseGpxRouteOrTrack, type ParsedGpx } from '../lib/routeExport'
import { downloadText, fileStem } from '../lib/files'
import { setStageGpx, setStageStreetRoute } from '../db/transfers'
import { ConfirmDialog, Dialog } from './Dialog'
import { formatKm, formatMinutes } from '../lib/format'
import { averageSpeedFromDuration } from '../lib/drivingTime'
import { createDefaultStreetRouting, routeStreetLeg, stageRoutingPath } from '../lib/streetRouting'

export default function StageRouteActions({ trip, stage, stages, points, accommodations }: { trip: Trip; stage: Stage; stages: Stage[]; points: Routepoint[]; accommodations: Accommodation[] }) {
  const [preview, setPreview] = useState<ParsedGpx | null>(null), [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [removing, setRemoving] = useState(false)
  const [duration, setDuration] = useState('')
  const [confirmRouting, setConfirmRouting] = useState(false)
  const routingAbort = useRef<AbortController | null>(null)
  useEffect(() => () => routingAbort.current?.abort(), [])
  let speed: number | undefined, durationError = ''
  if (preview && duration.trim()) {
    try { speed = averageSpeedFromDuration(preview.distanceKm, duration) } catch (error) { durationError = error instanceof Error ? error.message : String(error) }
  }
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
    setBusy(true); setMessage(''); setDuration('')
    try { setPreview(parseGpxRouteOrTrack(await file.text())) } catch (error) { setMessage(`GPX-Import fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) } finally { setBusy(false); input.value = '' }
  }
  async function commit() {
    if (!preview) throw new Error('GPX-Vorschau fehlt.')
    setBusy(true); setMessage('')
    try { await setStageGpx(trip.id, stage.id, preview, undefined, duration); setPreview(null); setMessage(`GPX-Spur und Haversine-Distanz übernommen.${duration.trim() ? ' Durchschnitt aus Kurviger-Fahrzeit berechnet; Taktung und Puffer aktualisiert.' : ''} Ziele, Beschreibungen, Unterkünfte und Story-Entwürfe bleiben erhalten.`) } catch (error) { setMessage(`GPX-Übernahme fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) } finally { setBusy(false) }
  }
  async function loadStreetRoute() {
    setConfirmRouting(false); setBusy(true); setMessage('')
    const controller = new AbortController()
    routingAbort.current = controller
    try {
      const path = stageRoutingPath(stage, points, accommodations)
      const settings = trip.pearlChain?.streetRouting ?? createDefaultStreetRouting()
      const results = []
      for (let index = 1; index < path.length; index++) {
        results.push(await routeStreetLeg(path[index - 1]!, path[index]!, settings.defaultProfile, settings.defaultAvoid, { signal: controller.signal }))
      }
      controller.signal.throwIfAborted()
      await setStageStreetRoute(stage, points, accommodations, {
        name: 'Straßenroute für diesen Tag', source: 'route', distanceSource: 'street-routing',
        segments: results.map((result) => result.geometry), distanceKm: results.reduce((sum, result) => sum + result.distanceKm, 0), importedAt: new Date().toISOString(),
      })
      if (!controller.signal.aborted) setMessage(`Straßenroute gespeichert und rückgängig machbar.${results.some((result) => result.note) ? ` ${[...new Set(results.flatMap((result) => result.note ? [result.note] : []))].join('; ')}.` : ''}`)
    } catch (error) { if (!controller.signal.aborted) setMessage(`Straßenroute fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) } finally { if (!controller.signal.aborted) setBusy(false); routingAbort.current = null }
  }
  return <section className="route-exchange" aria-label="Kurviger und Garmin"><h3>Kurviger &amp; Garmin Zumo XT</h3><div className="story-actions">
    {url.href && <a className="button secondary" href={url.href} target="_blank" rel="noopener noreferrer">In Kurviger planen<ExternalLink size={16} aria-hidden="true" /></a>}
    <button className="button secondary" onClick={() => download(false)}><Download size={16} aria-hidden="true" />Etappe als Garmin-GPX</button><button className="button secondary" onClick={() => download(true)}><Download size={16} aria-hidden="true" />Ganze Tour als Garmin-GPX</button>
    <button className="button secondary" disabled={busy} onClick={() => { if (stage.importedTrack) setConfirmRouting(true); else void loadStreetRoute() }}>🛣️ Straßenroute für diesen Tag laden (BRouter)</button>
    </div>{url.error && <p className="feedback">Kurviger-Link nicht verfügbar: {url.error} Unterkünfte unten bearbeiten oder über „Etappe bearbeiten“ zuordnen.</p>}
    <label className="story-field gpx-upload"><span><Upload size={16} aria-hidden="true" /> Kurviger-GPX hochladen</span><input type="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" disabled={busy} onChange={(event) => { void read(event) }} /></label>
    {stage.importedTrack && <div className="stored-track"><p><strong>{stage.importedTrack.partial ? 'Straßen-Teilroute' : stage.importedTrack.distanceSource ? 'Straßenroute' : 'GPX-Spur'} hinterlegt:</strong> {stage.importedTrack.name} · {stage.importedTrack.segments.reduce((sum, segment) => sum + segment.length, 0).toLocaleString('de-DE')} Punkte · {formatKm(stage.importedTrack.distanceKm)} km{stage.importedTrack.partial ? ' berechnete Abschnitte; übrige Tagesstrecke geschätzt' : ''}</p><button className="button secondary small" disabled={busy} onClick={() => setRemoving(true)}>GPX-Spur entfernen</button></div>}
    <p className="page-hint">Straßenrouting sendet die Koordinaten und IP-Adresse an BRouter, bei Fehlern gegebenenfalls an OSRM. Die vorhandene Spur wird nach Bestätigung ersetzt; Änderungen an Zielen berechnen sie nicht automatisch neu.</p>
    <p className="page-hint">GPX 1.1 mit Wegpunkten, Route und optionaler Referenzspur. Garmin kann die Route anhand seiner Karten neu berechnen; Geräte-/Punktlimits und Verlauf vor der Fahrt prüfen. Kein direkter Gerätetransfer. GPX-Geometrie bleibt unabhängig von später bearbeiteten Zielen / Unterkünften; bei Routenänderungen neu importieren.</p>
    <p className="feedback" role="status">{message}</p>
    {preview && <Dialog title="Kurviger-GPX übernehmen" onClose={() => setPreview(null)} busy={busy}><div className="dialog-copy"><h3>{preview.name}</h3><p>{preview.source === 'track' ? 'Track' : 'Route'} · {preview.trackpoints.length.toLocaleString('de-DE')} Punkte · {preview.segments.length} Segmente · {formatKm(preview.distanceKm)} km</p><p>{preview.waypoints.length} Wegpunkte in der Datei. Bestehende Etappenziele und deren Beschreibungen werden nicht ersetzt.</p><p>Die Distanz wird aus allen importierten Segmenten ohne 1,35-Faktor berechnet. Das ist die Haversine-Summe der Stützpunkte, keine Höhenkorrektur oder neue Straßenberechnung.</p>
      <p>{preview.durationMinutes !== undefined ? `GPX-Zeitspanne erkannt: ${formatMinutes(preview.durationMinutes)} (Summe innerhalb der Segmente). Diese kann Standzeiten enthalten und wird nicht automatisch als reine Fahrzeit verwendet.` : 'Keine durchgehend gültigen GPX-Zeitstempel / positive Zeitspanne vorhanden – bei Standard-Kurviger-GPX üblich.'}</p>
      <label className="story-field">Kurviger-Fahrzeit (HH:MM, optional)<input type="text" inputMode="text" placeholder="05:20" value={duration} disabled={busy} onChange={(event) => setDuration(event.target.value)} /></label>
      <p>Reine Fahrzeit ohne Stopps eintragen. Leer lassen behält den bisherigen Durchschnitt. {speed !== undefined ? `Neuer Durchschnitt: ${formatKm(speed)} km/h (intern ungerundet).` : ''} Vorhandene Verweildauern werden zusätzlich gerechnet; gleichmäßige Durchschnittsplanung, keine Kurviger-Segmentfahrzeiten oder Verkehrsdaten.</p>
      </div>{durationError && <p className="notice error" role="alert">{durationError}</p>}{preview.warnings.map((warning) => <p className="notice" key={warning}>{warning}</p>)}<p className="feedback" role="status">{message}</p><div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={() => setPreview(null)}>Abbrechen</button><button className="button primary" disabled={busy || !!durationError} onClick={() => { void commit() }}>GPX-Distanz und Spur übernehmen</button></div></Dialog>}
    {removing && <ConfirmDialog title="GPX-Spur entfernen?" confirmLabel="Spur entfernen" onClose={() => setRemoving(false)} onConfirm={async () => { await setStageGpx(trip.id, stage.id, null); setRemoving(false); setMessage('GPX-Spur entfernt. Die zuletzt gespeicherte Distanz bleibt erhalten und lässt sich nun manuell bearbeiten.') }}><p>Die importierte Geometrie dieser Etappe wird entfernt. Ziele, Buchungen und der bisherige Kilometerwert bleiben erhalten.</p></ConfirmDialog>}
    {confirmRouting && <ConfirmDialog title="Vorhandene Spur ersetzen?" confirmLabel="Straßenroute laden" onClose={() => setConfirmRouting(false)} onConfirm={loadStreetRoute}><p>Die vorhandene Spur und ihre Distanz werden durch die berechnete Straßenroute ersetzt. Die Änderung kann rückgängig gemacht werden.</p></ConfirmDialog>}
  </section>
}
