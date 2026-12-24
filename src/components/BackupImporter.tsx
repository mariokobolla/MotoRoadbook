import { useState, type ChangeEvent } from 'react'
import { Upload } from 'lucide-react'
import { ConfirmDialog } from './Dialog'
import { parseBackupJson, restoreBackup, type RoadbookBackup } from '../db/backup'

export function BackupImporter() {
  const [preview, setPreview] = useState<{ backup: RoadbookBackup; name: string } | null>(null)
  const [confirming, setConfirming] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  async function read(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget, file = input.files?.[0]
    if (!file) return
    setBusy(true); setPreview(null); setMessage('')
    try {
      if (!/\.json$/i.test(file.name)) throw new Error('Bitte eine .json-Backupdatei auswählen.')
      setPreview({ backup: parseBackupJson(await file.text()), name: file.name })
    } catch (error) { setMessage(`Backup nicht importierbar: ${error instanceof Error ? error.message : String(error)}`) } finally { setBusy(false); input.value = '' }
  }
  return <section className="panel backup-importer"><h2><Upload size={23} aria-hidden="true" />JSON-Backup importieren</h2>
    <p className="page-hint">Dateiaustausch über OneDrive: Backup auf dem ersten Gerät exportieren, in OneDrive ablegen und hier auf dem zweiten Gerät auswählen. Keine automatische Cloud-Anbindung oder Zusammenführung.</p>
    <p className="notice">Der Import ersetzt alle lokalen Reisen, Etappen, Ziele, Unterkünfte, Länderinfos und Checklisten durch den Backup-Stand – auch lokale Änderungen und Löschungen. V2-/V3-Backups ohne Checklisten hinterlassen eine leere Checkliste. Vorher den aktuellen Stand herunterladen. API-Keys und Browser-Einstellungen werden nicht verändert.</p>
    <label className="story-field">JSON-Backupdatei auswählen<input type="file" accept=".json,application/json" disabled={busy} onChange={(event) => { void read(event) }} /></label>
    {preview && <div className="backup-summary" aria-label="Backup-Vorschau"><h3>{preview.name}</h3><p>Schema {preview.backup.schemaVersion} · Export: {new Date(preview.backup.exportedAt).toLocaleString('de-DE')}</p><dl>{[
      ['Reisen', preview.backup.data.trips.length], ['Etappen', preview.backup.data.stages.length], ['Ziele', preview.backup.data.routepoints.length], ['Unterkünfte', preview.backup.data.accommodations.length],
      ['Checklisten-Punkte', preview.backup.data.checklistItems.length],
    ].map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl><button className="button danger" disabled={busy} onClick={() => setConfirming(true)}>Backup vollständig übernehmen</button></div>}
    <p className="feedback" role="status">{busy ? 'Datei wird geprüft …' : message}</p>
    {confirming && preview && <ConfirmDialog title="Gesamten Datenbestand ersetzen?" confirmLabel="Datenbestand jetzt ersetzen" onClose={() => setConfirming(false)} onConfirm={async () => {
      await restoreBackup(preview.backup, true)
      setConfirming(false); setPreview(null); setMessage('Backup vollständig und atomar importiert. Der lokale Datenbestand entspricht jetzt der Datei.')
    }}><p>„{preview.name}“ wird vollständig übernommen. Alle bisherigen Daten in dieser App-Datenbank werden ersetzt, nicht zusammengeführt. Dies betrifft auch Buchungen, Notizen, GPX-Spuren, Story-Entwürfe und Checklisten samt Häkchen. Der Vorgang lässt sich nur mit einem vorher exportierten Backup rückgängig machen.</p><p>Bei einem Schreibfehler bleibt der bisherige Datenbestand vollständig erhalten.</p></ConfirmDialog>}
  </section>
}
