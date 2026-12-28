import { useEffect, useState, type FormEvent } from 'react'
import { Download, GitBranch, Pencil, Plus, Trash2 } from 'lucide-react'
import type { CountryInfo, Trip } from '../types/tour'
import { canonicalCountryCode } from '../db/countries'
import { branchTrip, deleteTrip, saveTrip } from '../db/planning'
import { defaultTravelerProfile } from '../lib/travelerProfile'
import { localCalendarDate } from '../lib/booking'
import { Dialog } from './Dialog'
import { TravelerProfileFields } from './TravelerProfileForm'
import { flushAllAutoSaves } from '../lib/autoSave'
import { db } from '../db/database'
import { compactTripFile, createTripFile, readTripFile, slimTripFile } from '../db/backup'
import { downloadText, jsonFileSize } from '../lib/files'
import { tripFileName } from '../lib/tripFiles'

function TripForm({ trip, catalog, onClose, onSaved }: { trip?: Trip; catalog: CountryInfo[]; onClose: () => void; onSaved: (trip: Trip) => void }) {
  const [form, setForm] = useState(() => {
    const codes = trip?.countryCodes.map(canonicalCountryCode) ?? []
    const known = new Set(catalog.map((country) => canonicalCountryCode(country.countryCode)))
    return {
      name: trip?.name ?? '', region: trip?.region ?? '', startDate: trip?.startDate ?? localCalendarDate(), endDate: trip?.endDate ?? localCalendarDate(), notes: trip?.notes ?? '',
      countryCodes: codes.filter((code) => known.has(code)), customCodes: codes.filter((code) => !known.has(code)).join(', '),
      profile: { ...(trip?.travelerProfile ?? defaultTravelerProfile) },
    }
  })
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const saved = await saveTrip({
        id: trip?.id ?? crypto.randomUUID(), name: form.name, region: form.region, startDate: form.startDate, endDate: form.endDate,
        notes: form.notes, countryCodes: [...form.countryCodes, ...form.customCodes.split(/[,;\s]+/).filter(Boolean)], travelerProfile: form.profile,
      }, !trip)
      onSaved(saved)
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
  }
  return <Dialog title={trip ? 'Reise bearbeiten' : 'Neue Reise anlegen'} onClose={onClose} busy={busy} wide><form onSubmit={submit}>
    <fieldset className="story-fields" disabled={busy}>
      <label className="story-field">Name der Reise<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
      <label className="story-field">Region<input placeholder="z. B. Mittelmeer oder Kaukasus" value={form.region} onChange={(event) => setForm({ ...form, region: event.target.value })} /></label>
      <div className="story-input-grid"><label className="story-field">Startdatum<input required type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} /></label><label className="story-field">Enddatum<input required type="date" min={form.startDate} value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} /></label></div>
      <fieldset className="trip-country-field"><legend>Länder aus dem Katalog</legend><div className="trip-country-grid">{[...catalog].sort((a, b) => a.country.localeCompare(b.country, 'de')).map((country) => {
        const code = canonicalCountryCode(country.countryCode)
        return <label key={code}><input type="checkbox" checked={form.countryCodes.includes(code)} onChange={(event) => setForm({ ...form, countryCodes: event.target.checked ? [...form.countryCodes, code] : form.countryCodes.filter((item) => item !== code) })} /><span>{country.country} ({code})</span></label>
      })}</div></fieldset>
      <label className="story-field">Eigene Länderkürzel<input placeholder="z. B. D, PL, XYZ" value={form.customCodes} onChange={(event) => setForm({ ...form, customCodes: event.target.value })} /><small>Je 1–3 Buchstaben, mit Komma / Leerzeichen trennen. Bekannte ISO-Kürzel werden vereinheitlicht, für unbekannte werden ungeklärte Länderinfos angelegt.</small></label>
      <label className="story-field">Allgemeine Notizen<textarea rows={3} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
      <h3>Tour-Profil · Fahrer &amp; Motorräder</h3><TravelerProfileFields profile={form.profile} onChange={(profile) => setForm({ ...form, profile })} />
      {trip && <p className="page-hint">Datumsänderungen verschieben keine Etappen. Abgewählte Länderinfos bleiben im Backup erhalten und erscheinen nach erneuter Auswahl wieder; ihre eigenen Notizen werden nicht überschrieben.</p>}
    </fieldset>
    {error && <p className="notice error" role="alert">{error}</p>}
    <div className="dialog-actions"><button type="button" className="button secondary" disabled={busy} onClick={onClose}>Abbrechen</button><button className="button primary" disabled={busy}>{busy ? 'Speichert …' : 'Reise speichern'}</button></div>
  </form></Dialog>
}

export default function TripManager({ trip, catalog, onSaved, onDeleted }: { trip?: Trip; catalog: CountryInfo[]; onSaved: (trip: Trip) => void; onDeleted: () => void }) {
  const [editing, setEditing] = useState<Trip | 'new' | null>(null), [deleting, setDeleting] = useState(false), [error, setError] = useState(''), [feedback, setFeedback] = useState('')
  const [versionDialog, setVersionDialog] = useState<'export' | 'branch' | null>(null)
  const [versionMessage, setVersionMessage] = useState('')
  const [incrementVersion, setIncrementVersion] = useState(true)
  const [busy, setBusy] = useState(false)
  const [deleteMessage, setDeleteMessage] = useState('Sicherung vor dem Löschen')
  const [slimExport, setSlimExport] = useState(false)
  const [exportSize, setExportSize] = useState('')
  const [sizeError, setSizeError] = useState('')
  const tripId = trip?.id
  useEffect(() => {
    if (versionDialog !== 'export' || !tripId) return
    let active = true
    void readTripFile(tripId).then((file) => {
      if (active) { setExportSize(jsonFileSize(JSON.stringify(slimExport ? slimTripFile(file) : compactTripFile(file)))); setSizeError('') }
    }).catch((reason: unknown) => { if (active) { setExportSize(''); setSizeError(`Größenschätzung fehlgeschlagen: ${String(reason)}`) } })
    return () => { active = false }
  }, [versionDialog, tripId, slimExport])
  async function openEditing(isNew: boolean) {
    try {
      await flushAllAutoSaves()
      if (isNew) setEditing('new')
      else {
        const latest = trip ? await db.trips.get(trip.id) : undefined
        if (!latest) throw new Error('Reise nicht mehr vorhanden.')
        setEditing(latest)
      }
      setError('')
    } catch (error) { setError(`Reiseformular konnte nicht geöffnet werden: ${String(error)}`) }
  }
  async function saveVersionAction(event: FormEvent) {
    event.preventDefault()
    if (!trip || !versionDialog) return
    setBusy(true); setError(''); setFeedback('')
    try {
      if (versionDialog === 'branch') {
        const branched = await branchTrip(trip.id, versionMessage)
        setVersionDialog(null)
        setVersionMessage('')
        onSaved(branched)
      } else {
        const file = await createTripFile(trip.id, versionMessage, incrementVersion)
        const text = JSON.stringify(slimExport ? slimTripFile(file) : compactTripFile(file))
        downloadText(tripFileName(file), text, 'application/json')
        setVersionDialog(null)
        setVersionMessage('')
        setFeedback(`Einzelreise v${file.version} exportiert (${jsonFileSize(text)}); Download gestartet.`)
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
  }
  async function backupAndDelete() {
    if (!trip) return
    setBusy(true); setError('')
    try {
      const file = await createTripFile(trip.id, deleteMessage || 'Sicherung vor dem Löschen', false)
      downloadText(tripFileName(file), JSON.stringify(compactTripFile(file)), 'application/json')
      await deleteTrip(trip.id, true)
      setDeleting(false)
      onDeleted()
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
  }
  async function deleteWithoutBackup() {
    if (!trip) return
    setBusy(true); setError('')
    try { await deleteTrip(trip.id, true); setDeleting(false); onDeleted() }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
  }
  return <div className="trip-actions">
    <button className="button secondary small" onClick={() => { void openEditing(true) }}><Plus size={16} aria-hidden="true" />Neue Reise anlegen</button>
    {trip && <>
      <button className="button secondary small" onClick={() => { setVersionDialog('branch'); setVersionMessage('') }}><GitBranch size={15} aria-hidden="true" />🌿 Variante abzweigen</button>
      <button className="button secondary small" onClick={() => { setVersionDialog('export'); setVersionMessage(trip.commitMessage ?? ''); setIncrementVersion(true) }}><Download size={15} aria-hidden="true" />Einzelreise exportieren</button>
      <button className="button secondary small" onClick={() => { setError(''); setDeleting(true) }}><Pencil size={15} aria-hidden="true" />Reise bearbeiten</button>
      <button className="button secondary small" onClick={() => setDeleting(true)}><Trash2 size={15} aria-hidden="true" />Reise löschen</button>
    </>}
    {error && <p className="notice error" role="alert">{error}</p>}
    {feedback && <p className="feedback" role="status">{feedback}</p>}
    {editing && <TripForm {...(editing !== 'new' ? { trip: editing } : {})} catalog={catalog} onClose={() => setEditing(null)} onSaved={(saved) => { setEditing(null); onSaved(saved) }} />}
    {versionDialog && trip && <Dialog title={versionDialog === 'branch' ? 'Reisevariante abzweigen' : 'Einzelreise exportieren'} onClose={() => setVersionDialog(null)} busy={busy}>
      <form onSubmit={(event) => { void saveVersionAction(event) }}>
        <div className="dialog-copy"><p>{versionDialog === 'branch' ? `„${trip.name}“ wird vollständig mit neuen IDs als Variante angelegt. Die bisherige Reise bleibt unverändert.` : `Es wird genau „${trip.name}“ samt Etappen, Zielen, Unterkünften, Länderinfos und Checkliste exportiert.`}</p>
          <label className="story-field">Versionsnotiz / Commit-Message<input required maxLength={160} value={versionMessage} onChange={(event) => setVersionMessage(event.target.value)} placeholder="z. B. Koman-Fähre raus, mehr Durmitor" /></label>
          {versionDialog === 'export' && <label className="story-consent"><input type="checkbox" checked={incrementVersion} onChange={(event) => setIncrementVersion(event.target.checked)} /><span>Versionsnummer vor Export erhöhen (v{(trip.version ?? 1) + (incrementVersion ? 1 : 0)})</span></label>}
          {versionDialog === 'export' && <><label className="story-consent"><input type="checkbox" checked={slimExport} onChange={(event) => setSlimExport(event.target.checked)} /><span>Schlankes Backup (ohne Wetter- &amp; Routen-Cache)</span></label><p className="page-hint">Etappenrouten und importierte GPX-Spuren bleiben erhalten; lokale Daten werden nicht verändert.</p>{sizeError && <p className="notice error" role="alert">{sizeError}</p>}</>}
          {error && <p className="notice error" role="alert">{error}</p>}
        </div>
        <div className="dialog-actions"><button type="button" className="button secondary" disabled={busy} onClick={() => setVersionDialog(null)}>Abbrechen</button><button className="button primary" disabled={busy || !versionMessage.trim()}>{busy ? 'Wird verarbeitet …' : versionDialog === 'branch' ? 'Variante anlegen' : 'JSON herunterladen'}{!busy && versionDialog === 'export' && exportSize && <span aria-hidden="true"> (ca. {exportSize})</span>}</button></div>
      </form>
    </Dialog>}
    {deleting && trip && <Dialog title="Reise endgültig löschen?" onClose={() => { if (!busy) setDeleting(false) }} busy={busy}>
      <div className="dialog-copy"><p>„{trip.name}“ mit allen Etappen, Zielen, Unterkünften, Buchungen, Länderinfos, Checklisten, GPX-Spuren und Story-Entwürfen endgültig löschen?</p><p>Nur diese Reise wird atomar entfernt. Andere Reisen und der Referenzkatalog bleiben erhalten. Ohne vorheriges JSON-Backup lässt sich der Vorgang nicht rückgängig machen.</p>
        <label className="story-field">Notiz für Sicherungsdatei<input value={deleteMessage} maxLength={160} onChange={(event) => setDeleteMessage(event.target.value)} /></label>
        {error && <p className="notice error" role="alert">{error}</p>}
      </div>
      <div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={() => setDeleting(false)}>Abbrechen</button><button className="button danger" disabled={busy} onClick={() => { void deleteWithoutBackup() }}>Ohne Sicherung löschen</button><button className="button primary" disabled={busy} onClick={() => { void backupAndDelete() }}>{busy ? 'Sichert …' : '💾 Vor dem Löschen als JSON sichern & dann löschen'}</button></div>
    </Dialog>}
  </div>
}
