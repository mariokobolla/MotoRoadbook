import { useState, type ChangeEvent } from 'react'
import { Download, Upload } from 'lucide-react'
import { Dialog } from './Dialog'
import { generateKml, parseKml, type ParsedKml } from '../lib/routeExport'
import { downloadText, fileStem } from '../lib/files'
import { mapsCheckUrl } from '../lib/geo'
import { importIdeas } from '../db/planning'
import type { Routepoint } from '../types/tour'

export default function KmlExchange({ tripId, tripName, points }: { tripId: string; tripName: string; points: Routepoint[] }) {
  const [preview, setPreview] = useState<ParsedKml | null>(null), [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  async function read(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget, file = input.files?.[0]
    if (!file) return
    setBusy(true); setMessage('')
    try { setPreview(parseKml(await file.text())) } catch (error) { setMessage(`KML-Import fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) } finally { setBusy(false); input.value = '' }
  }
  function download() {
    try { downloadText(`motoroadbook-${fileStem(tripName)}-ziele.kml`, generateKml(tripName, points), 'application/vnd.google-earth.kml+xml'); setMessage('KML-Download für alle Ziele gestartet.') } catch (error) { setMessage(`KML-Export fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) }
  }
  async function commit() {
    if (!preview) throw new Error('KML-Vorschau fehlt.')
    setBusy(true); setMessage('')
    try { const imported = await importIdeas(tripId, preview.points); setPreview(null); setMessage(`${imported.length} KML-Ziele gespeichert. Die bestehenden Ziele wurden nicht ersetzt.`) } catch (error) { setMessage(`KML-Import fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) } finally { setBusy(false) }
  }
  return <details className="panel exchange-panel"><summary>KML · Google MyMaps Import / Export</summary><div className="manager-toolbar"><button className="button secondary" disabled={!points.length || busy} onClick={download}><Download size={17} aria-hidden="true" />Alle Ziele als KML exportieren</button><label className="story-field"><span><Upload size={16} aria-hidden="true" /> KML-Datei importieren</span><input type="file" accept=".kml,application/vnd.google-earth.kml+xml" disabled={busy} onChange={(event) => { void read(event) }} /></label></div><p className="page-hint">Punktmarkierungen werden als zusätzliche Ziele importiert. Linien / Polygone werden gemeldet und übersprungen; KMZ und NetworkLinks werden nicht geladen. Ohne Zusatzdaten: Kategorie „Sonstiges“, Aufenthalt 0 Min.</p><p className="feedback" role="status">{message}</p>
    {preview && <Dialog title="KML-Ziele prüfen" onClose={() => setPreview(null)} busy={busy} wide><p className="dialog-copy">{preview.points.length} Punktmarkierungen. Koordinaten vor dem Import prüfen; bestehende Ziele, Zuordnungen und Buchungen bleiben unverändert.</p>{preview.warnings.map((warning) => <p className="notice" key={warning}>{warning}</p>)}<div className="table-scroll"><table><thead><tr><th>Ziel</th><th>lat / lon</th><th>Warum hier?</th><th>Prüfen</th></tr></thead><tbody>{preview.points.map((point, index) => <tr key={index}><td>{point.name}</td><td>{point.lat}, {point.lon}</td><td>{point.description}</td><td><a className="external-link" target="_blank" rel="noopener noreferrer" href={mapsCheckUrl(point)}>Maps-Check</a></td></tr>)}</tbody></table></div><p className="feedback" role="status">{message}</p><div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={() => setPreview(null)}>Abbrechen</button><button className="button primary" disabled={busy} onClick={() => { void commit() }}>{preview.points.length} KML-Ziele importieren</button></div></Dialog>}
  </details>
}
