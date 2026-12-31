import { useState, type ChangeEvent } from 'react'
import { FolderOpen, Upload } from 'lucide-react'
import type { Trip } from '../types/tour'
import { buildPowerShellFolderCommand, canCreateFoldersInBrowser, createOneDriveFolders, getFolderStructure } from '../lib/onedriveFolders'
import { Dialog, ConfirmDialog } from './Dialog'
import {
  importTripFile, parseBackupJson, parseTripArchive, restoreBackup,
  type RoadbookBackup, type TripArchiveEntry,
} from '../db/backup'

export function BackupImporter({ trip, onTripImported }: { trip?: Trip; onTripImported?: (trip: Trip) => void }) {
  const [preview, setPreview] = useState<{ backup: RoadbookBackup; name: string } | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [archive, setArchive] = useState<{ entries: TripArchiveEntry[]; errors: { fileName: string; message: string }[] } | null>(null)
  const [selected, setSelected] = useState<TripArchiveEntry | null>(null)
  const [replaceConfirm, setReplaceConfirm] = useState<TripArchiveEntry | null>(null)
  const [copyMessage, setCopyMessage] = useState('')

  async function readBackup(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget, file = input.files?.[0]
    if (!file) return
    setBusy(true); setPreview(null); setMessage('')
    try {
      if (!/\.json$/i.test(file.name)) throw new Error('Bitte eine .json-Backupdatei auswählen.')
      setPreview({ backup: parseBackupJson(await file.text()), name: file.name })
    } catch (error) { setMessage(`Backup nicht importierbar: ${error instanceof Error ? error.message : String(error)}`) } finally { setBusy(false); input.value = '' }
  }

  async function scanArchive(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const files = Array.from(input.files ?? [])
    if (!files.length) return
    setBusy(true); setArchive(null); setMessage('')
    const contents = await Promise.all(files.map(async (file) => {
      try { return { name: file.name, text: await file.text() } }
      catch (error) { return { name: file.name, text: `__READ_ERROR__${error instanceof Error ? error.message : String(error)}` } }
    }))
    const result = parseTripArchive(contents)
    setArchive(result)
    setBusy(false); input.value = ''
  }

  async function addVariant(entry: TripArchiveEntry) {
    setBusy(true); setMessage('')
    try {
      const imported = await importTripFile(entry.tripFile, 'add')
      setSelected(null)
      setMessage(`„${imported.name}“ als neue Reisevariante importiert.`)
      onTripImported?.(imported)
    } catch (error) { setMessage(`Import fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) } finally { setBusy(false) }
  }

  async function replaceVariant(entry: TripArchiveEntry) {
    setBusy(true); setMessage('')
    try {
      const imported = await importTripFile(entry.tripFile, 'replace', true)
      setReplaceConfirm(null); setSelected(null)
      setMessage(`„${imported.name}“ mit gleicher ID atomar ersetzt.`)
      onTripImported?.(imported)
    } catch (error) { setMessage(`Ersetzen fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) } finally { setBusy(false) }
  }

  async function copyPowerShellCommand() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Die Zwischenablage ist in diesem Browser nicht verfügbar.')
      await navigator.clipboard.writeText(buildPowerShellFolderCommand(trip?.name ?? 'Aktive Reise'))
      setCopyMessage('PowerShell-Befehl kopiert. Im gewünschten Basis-Ordner (z. B. OneDrive) ausführen.')
    } catch (error) { setCopyMessage(`Kopieren fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) }
  }
  async function createFolders() {
    setCopyMessage('')
    try {
      const structure = await createOneDriveFolders(trip?.name ?? 'Aktive Reise')
      setCopyMessage(`Ordner angelegt: ${structure.archive}\\${structure.trip}`)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      setCopyMessage(`Ordner konnten nicht angelegt werden: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  return <section className="panel backup-importer"><h2><Upload size={23} aria-hidden="true" />JSON-Backup importieren</h2>
    <p className="page-hint">Dateiaustausch über OneDrive: Backup auf dem ersten Gerät exportieren, in OneDrive ablegen und hier auf dem zweiten Gerät auswählen. Keine automatische Cloud-Anbindung oder Zusammenführung.</p>
    <p className="notice">Der Import ersetzt alle lokalen Reisen, Etappen, Ziele, Unterkünfte, Länderinfos und Checklisten durch den Backup-Stand – auch lokale Änderungen und Löschungen. V2-/V3-Backups ohne Checklisten hinterlassen eine leere Checkliste. Vorher den aktuellen Stand herunterladen. API-Keys und Browser-Einstellungen werden nicht verändert.</p>
    <label className="story-field">JSON-Backupdatei auswählen<input type="file" accept=".json,application/json" disabled={busy} onChange={(event) => { void readBackup(event) }} /></label>
    {preview && <div className="backup-summary" aria-label="Backup-Vorschau"><h3>{preview.name}</h3><p>Schema {preview.backup.schemaVersion} · Export: {new Date(preview.backup.exportedAt).toLocaleString('de-DE')}</p><dl>{[
      ['Reisen', preview.backup.data.trips.length], ['Etappen', preview.backup.data.stages.length], ['Ziele', preview.backup.data.routepoints.length], ['Unterkünfte', preview.backup.data.accommodations.length],
      ['Checklisten-Punkte', preview.backup.data.checklistItems.length],
    ].map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl><button className="button danger" disabled={busy} onClick={() => setConfirming(true)}>Backup vollständig übernehmen</button></div>}

    <section className="archive-browser" aria-label="Archiv und Varianten durchsuchen">
      <h3>📂 Archiv / Varianten durchsuchen</h3>
      <p className="page-hint">Mehrere JSON-Dateien auswählen oder – auf unterstützten Desktop-Browsern – einen OneDrive-Ordner öffnen. Die Dateien werden nur im Browser-RAM gelesen; es gibt keinen automatischen Cloud-Zugriff.</p>
      <div className="manager-toolbar">
        <label className="story-field"><span><Upload size={16} aria-hidden="true" /> Mehrere JSON-Dateien</span><input type="file" multiple accept=".json,application/json" disabled={busy} onChange={(event) => { void scanArchive(event) }} /></label>
        <label className="story-field"><span><FolderOpen size={16} aria-hidden="true" /> OneDrive-Ordner wählen</span><input type="file" multiple accept=".json,application/json" disabled={busy} ref={(element) => { element?.setAttribute('webkitdirectory', '') }} onChange={(event) => { void scanArchive(event) }} /></label>
      </div>
      {archive && <div className="archive-results">
        <h4>Inhaltsverzeichnis · {archive.entries.length} Varianten</h4>
        {archive.entries.length === 0 && <p className="empty-state">Keine gültigen Touren oder Backups in der Auswahl gefunden.</p>}
        {archive.entries.map((entry, index) => {
          const file = entry.tripFile
          return <article className="archive-entry" key={`${entry.fileName}-${file.data.trip.id}-${index}`}>
            <div><strong>{file.tripName} · v{file.version}</strong><p>{entry.fileName}</p>
              <p>{file.commitMessage || 'Keine Versionsnotiz'}{file.parentTripName ? ` · Abgezweigt von ${file.parentTripName}${file.data.trip.parentVersion ? ` v${file.data.trip.parentVersion}` : ''}` : ''}</p>
              <p>Exportiert: {new Date(file.exportedAt).toLocaleString('de-DE')} · {file.counts.routepoints} Ziele · {file.counts.stages} Etappen</p>
            </div>
            <button type="button" className="button secondary small" disabled={busy} onClick={() => setSelected(entry)}>Diese Variante importieren</button>
          </article>
        })}
        {archive.errors.length > 0 && <details className="archive-errors"><summary>{archive.errors.length} ungültige / nicht unterstützte Dateien</summary><ul>{archive.errors.map((error, index) => <li key={`${error.fileName}-${index}`}><strong>{error.fileName}:</strong> {error.message}</li>)}</ul></details>}
      </div>}
      <p className="feedback" role="status">{busy ? 'Dateien werden gelesen / geprüft …' : message}</p>
      <details className="onedrive-template"><summary>Empfohlene OneDrive-Ordnerstruktur</summary>
        <pre>{`MotoRoadbook-Archiv\\
├── 00_Vollbackups\\
└── ${getFolderStructure(trip?.name ?? 'Aktive Reise').trip}\\
    ├── _Varianten\\
    ├── 01_Recherche\\
    ├── 02_GPX_Kurviger_Zumo\\
    ├── 03_Buchungen_Dokumente\\
    ├── 04_Roadbook_A4\\
    └── 05_Polarsteps_Cover`}</pre>
        {canCreateFoldersInBrowser() ? <button type="button" className="button secondary small" onClick={() => { void createFolders() }}>Ordnerstruktur auf Gerät/OneDrive anlegen</button> : <button type="button" className="button secondary small" onClick={() => { void copyPowerShellCommand() }}>PowerShell-Befehl kopieren</button>}
        <p className="feedback" role="status">{copyMessage}</p>
      </details>
    </section>

    {confirming && preview && <ConfirmDialog title="Gesamten Datenbestand ersetzen?" confirmLabel="Datenbestand jetzt ersetzen" onClose={() => setConfirming(false)} onConfirm={async () => {
      await restoreBackup(preview.backup, true)
      setConfirming(false); setPreview(null); setMessage('Backup vollständig und atomar importiert. Der lokale Datenbestand entspricht jetzt der Datei.')
    }}><p>„{preview.name}“ wird vollständig übernommen. Alle bisherigen Daten in dieser App-Datenbank werden ersetzt, nicht zusammengeführt. Dies betrifft auch Buchungen, Notizen, GPX-Spuren, Story-Entwürfe und Checklisten samt Häkchen. Der Vorgang lässt sich nur mit einem vorher exportierten Backup rückgängig machen.</p><p>Bei einem Schreibfehler bleibt der bisherige Datenbestand vollständig erhalten.</p></ConfirmDialog>}
    {selected && <Dialog title="Variante importieren" onClose={() => setSelected(null)} busy={busy}>
      <div className="dialog-copy"><p><strong>{selected.tripFile.tripName} · v{selected.tripFile.version}</strong></p><p>Als neue Variante werden alle IDs remappt und bestehende Reisen bleiben unberührt. Ersetzen betrifft ausschließlich die Reise mit exakt derselben ID und überschreibt deren Daten.</p></div>
      <div className="dialog-actions"><button type="button" className="button secondary" disabled={busy} onClick={() => setSelected(null)}>Abbrechen</button><button type="button" className="button primary" disabled={busy} onClick={() => { void addVariant(selected) }}>Als neue Reise / Variante hinzufügen</button><button type="button" className="button danger" disabled={busy} onClick={() => { setReplaceConfirm(selected); setSelected(null) }}>Bestehende Reise mit gleicher ID ersetzen</button></div>
    </Dialog>}
    {replaceConfirm && <ConfirmDialog title="Bestehende Reise ersetzen?" confirmLabel="Reise atomar ersetzen" onClose={() => setReplaceConfirm(null)} onConfirm={() => replaceVariant(replaceConfirm)}><p>„{replaceConfirm.tripFile.tripName}“ wird nur ersetzt, wenn in der lokalen Datenbank eine Reise mit exakt derselben ID existiert. Alle anderen Reisen bleiben unverändert.</p><p>Der Austausch ist atomar: Bei einem Schreibfehler bleibt der bisherige Stand bestehen.</p></ConfirmDialog>}
  </section>
}
