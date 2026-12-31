import { useEffect, useMemo, useRef, useState } from 'react'
import { ClipboardPaste, Copy, Download, Sparkles } from 'lucide-react'
import { Dialog } from './Dialog'
import { IDEA_MASTER_PROMPT, parseIdeaJson } from '../lib/ideaImport'
import { mapsCheckUrl } from '../lib/geo'
import { copyToClipboard } from '../lib/clipboard'
import { readApiKey } from '../lib/settings'
import { generateGeminiIdeas } from '../lib/gemini'
import { categoryLabels } from '../lib/format'
import { appendEmergencyPackage, importIdeas } from '../db/planning'
import { parseEmergencyJson } from '../lib/emergency'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import type { Routepoint, Stage } from '../types/tour'
import { formatKm } from '../lib/format'
import { RoadSurfaceBadge } from './RoadSurfaceBadge'

export function IdeaImporter({ tripId, onClose, onImported, emergency = false, initialJson = '', initialIdeas = '', stages = [] }: { tripId: string; onClose: () => void; onImported: (points: Routepoint[]) => void; emergency?: boolean; initialJson?: string; initialIdeas?: string; stages?: Stage[] }) {
  const [json, setJson] = useState(initialJson)
  const [confirmed, setConfirmed] = useState(false)
  const [ideas, setIdeas] = useState(initialIdeas)
  const [settings] = useState(readApiKey)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState<'import' | 'generate' | null>(null)
  const [message, setMessage] = useState('')
  const [clipboardError, setClipboardError] = useState('')
  const online = useOnlineStatus()
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const preview = useMemo(() => {
    if (!json.trim()) return { points: [], error: '', emergencyPackage: undefined }
    try {
      const emergencyPackage = emergency ? parseEmergencyJson(json) : undefined
      return { points: emergencyPackage?.routepoints ?? parseIdeaJson(json), error: '', emergencyPackage }
    } catch (error) { return { points: [], error: error instanceof Error ? error.message : String(error), emergencyPackage: undefined } }
  }, [json, emergency])

  async function copyPrompt() {
    try { await copyToClipboard(IDEA_MASTER_PROMPT); setMessage('Master-Prompt kopiert.') } catch (error) { setMessage(`Kopieren fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) }
  }
  async function pasteJson() {
    setMessage('')
    setClipboardError('')
    try {
      if (!navigator.clipboard?.readText) throw new Error('Dieser Browser bietet keinen Zugriff auf die Zwischenablage. Bitte JSON manuell einfügen.')
      const text = await navigator.clipboard.readText()
      if (!text.trim()) throw new Error('Die Zwischenablage ist leer.')
      setJson(text)
      setConfirmed(false)
      setMessage('JSON aus der Zwischenablage eingefügt. Vorschau und Daten bitte prüfen.')
    } catch (error) {
      setClipboardError(`Zwischenablage konnte nicht gelesen werden: ${error instanceof Error ? error.message : String(error)}. Manuelles Einfügen bleibt möglich.`)
    }
  }
  async function generate() {
    if (!settings.key || !online || !consent) { setMessage('Für Gemini sind Internet, ein eigener API-Key und deine Zustimmung erforderlich.'); return }
    const controller = new AbortController()
    request.current = controller
    setBusy('generate')
    setMessage('')
    try {
      const points = await generateGeminiIdeas(ideas, settings.key, controller.signal)
      if (!controller.signal.aborted) { setJson(JSON.stringify(points, null, 2)); setMessage('KI-Ergebnis steht in der Vorschau. Koordinaten prüfen und erst danach importieren.') }
    } catch (error) {
      if (!controller.signal.aborted) setMessage(`KI-Strukturierung fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`)
    } finally { if (!controller.signal.aborted) setBusy(null) }
  }
  async function commit() {
    setBusy('import')
    setMessage('')
    try {
      if (emergency) onImported((await appendEmergencyPackage(tripId, parseEmergencyJson(json), confirmed)).points)
      else onImported(await importIdeas(tripId, parseIdeaJson(json)))
    } catch (error) { setMessage(`Import fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) } finally { setBusy(null) }
  }
  return <Dialog title={emergency ? 'Notfall-Etappenpaket prüfen & anhängen' : 'KI-Ideen importieren'} onClose={onClose} busy={busy === 'import'} wide>
    <p className="dialog-copy">Erst strukturieren, dann prüfen, dann speichern. Die Vorschau verändert noch keine Daten. KI-Koordinaten können trotz gültigem Zahlenformat falsch sein.</p>
    {!emergency && <details className="import-prompt" open><summary>1. Master-Prompt für Gemini / ChatGPT</summary><label className="sr-only" htmlFor="idea-master">Master-Prompt</label><textarea id="idea-master" readOnly rows={8} value={IDEA_MASTER_PROMPT} /><button className="button secondary" onClick={() => { void copyPrompt() }}><Copy size={17} aria-hidden="true" />Master-Prompt kopieren</button></details>}
    {settings.message && <p className="notice error" role="alert">{settings.message}</p>}
    {!emergency && (settings.key ? <details className="import-prompt"><summary>Optional: Freitext-Idee direkt mit Gemini strukturieren</summary>
      <label className="story-field" htmlFor="idea-free">Freitext-Ideen<textarea id="idea-free" rows={4} disabled={busy !== null} value={ideas} onChange={(event) => setIdeas(event.target.value)} placeholder="z. B. Mostar: alte Brücke und Buna-Quelle bei Blagaj, je eine Stunde Pause …" /></label>
      <label className="story-consent"><input type="checkbox" checked={consent} disabled={busy !== null} onChange={(event) => setConsent(event.target.checked)} /><span>Nur diesen Freitext und den sichtbaren Master-Prompt an Google Gemini senden. Keine vertraulichen Angaben eingeben; mögliche Kosten und Google-Datenverarbeitung gelten.</span></label>
      <button className="button secondary" disabled={!online || !consent || !ideas.trim() || busy !== null} onClick={() => { void generate() }}><Sparkles size={17} aria-hidden="true" />{busy === 'generate' ? 'Strukturiert …' : 'Ideen mit Gemini strukturieren'}</button>
      {!online && <p className="feedback">Du bist offline. JSON einfügen, prüfen und importieren funktioniert trotzdem.</p>}
    </details> : <p className="page-hint">Optionaler Direktabruf: Eigenen Gemini-Key unter „Polarsteps-Story → Lokale Einstellungen“ hinterlegen. Ohne Key wird nichts an eine KI gesendet.</p>)}
    {!emergency && <button className="button primary clipboard-import-button" disabled={busy !== null} onClick={() => { void pasteJson() }}><ClipboardPaste size={20} aria-hidden="true" />📋 JSON aus Zwischenablage einfügen</button>}
    <label className="story-field" htmlFor="idea-json">2. JSON-Ergebnis einfügen<textarea id="idea-json" rows={9} disabled={busy !== null} value={json} onChange={(event) => { setJson(event.target.value); setConfirmed(false); setMessage(''); setClipboardError('') }} placeholder={emergency ? '{"format":"motoroadbook-emergency","version":1,"routepoints":[…],"stages":[…]}' : '```json\n[{"name":"…","category":"sight","lat":43.3,"lon":17.8,"stayMinutes":30,"description":"…"}]\n```'} /></label>
    {preview.error && <p className="notice error" role="alert">{preview.error}</p>}
    {preview.points.length > 0 && <section className="import-preview" aria-label="Import-Vorschau"><h3>3. Vorschau · {preview.points.length} Ziele</h3><p className="page-hint">Jeden Ort per Maps-Check prüfen. Numerische Zeichenketten werden in Zahlen umgewandelt; ungültige Zeilen blockieren den gesamten Import.</p><div className="table-scroll"><table><thead><tr><th>Ziel / Kategorie</th><th>Belag / Quelle</th><th>Koordinaten</th><th>Aufenthalt</th><th>Warum hier?</th><th>Prüfen</th></tr></thead><tbody>{preview.points.map((point, index) => <tr key={index}><td><strong>{point.name}</strong><small>{categoryLabels[point.category]}</small></td><td><RoadSurfaceBadge point={point} /></td><td>{point.lat}, {point.lon}</td><td>{point.stayMinutes} Min.</td><td>{point.description}</td><td><a className="external-link" target="_blank" rel="noopener noreferrer" href={mapsCheckUrl(point)}>Maps-Check</a></td></tr>)}</tbody></table></div></section>}
    {preview.emergencyPackage && <section className="import-preview" aria-label="Etappen-Vorschau"><h3>{preview.emergencyPackage.stages.length} zusätzliche Etappen</h3><p>Neue Tag-Nummern beginnen nach der höchsten vorhandenen Nummer. Bestehende Etappen, Buchungen und Ziele bleiben erhalten; Reisezeitraum wird bei Bedarf erweitert. Unterkünfte bleiben offen.</p><ol>{preview.emergencyPackage.stages.map((stage, index) => <li key={index}><strong>{stage.date}: {stage.title}</strong> · {formatKm(stage.estimatedDistanceKm)} km · {stage.departureTime ?? 'Abfahrt offen'} · Ø {stage.averageSpeedKmh} km/h<p>Ziele: {stage.pointIndexes.map((pointIndex) => preview.points[pointIndex]!.name).join(' → ')}</p><p>{stage.notes}</p>{stages.some((existing) => existing.date === stage.date) && <p className="notice error">Datumsüberschneidung: Für diesen Tag existiert bereits eine Etappe. Nach dem Import manuell umplanen.</p>}</li>)}</ol><label className="story-consent"><input type="checkbox" checked={confirmed} disabled={busy !== null} onChange={(event) => setConfirmed(event.target.checked)} /><span>Ich habe Orte, Daten, Warnungen und Sperrungen eigenständig geprüft und möchte dieses ungeprüfte KI-Paket nur als zusätzliche Planung anhängen. Keine vorhandene Etappe ersetzen.</span></label></section>}
    {clipboardError && <p className="notice error" role="alert">{clipboardError}</p>}
    <p className="feedback" role="status">{message}</p>
    <div className="dialog-actions"><button className="button secondary" disabled={busy === 'import'} onClick={onClose}>Abbrechen</button><button className="button primary" disabled={!preview.points.length || busy !== null || (emergency && !confirmed)} onClick={() => { void commit() }}><Download size={17} aria-hidden="true" />{busy === 'import' ? 'Importiert …' : emergency ? 'Ziele & zusätzliche Etappen atomar anhängen' : `${preview.points.length} Ziele importieren`}</button></div>
  </Dialog>
}
