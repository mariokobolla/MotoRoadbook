import { useState, type FormEvent } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import type { CountryInfo, Trip } from '../types/tour'
import { canonicalCountryCode } from '../db/countries'
import { deleteTrip, saveTrip } from '../db/planning'
import { defaultTravelerProfile } from '../lib/travelerProfile'
import { localCalendarDate } from '../lib/booking'
import { Dialog, ConfirmDialog } from './Dialog'
import { TravelerProfileFields } from './TravelerProfileForm'
import { flushAllAutoSaves } from '../lib/autoSave'
import { db } from '../db/database'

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
  const [editing, setEditing] = useState<Trip | 'new' | null>(null), [deleting, setDeleting] = useState(false), [error, setError] = useState('')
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
  return <div className="trip-actions">
    <button className="button secondary small" onClick={() => { void openEditing(true) }}><Plus size={16} aria-hidden="true" />Neue Reise anlegen</button>
    {trip && <>    <button className="button secondary small" onClick={() => { void openEditing(false) }}><Pencil size={15} aria-hidden="true" />Reise bearbeiten</button><button className="button secondary small" onClick={() => setDeleting(true)}><Trash2 size={15} aria-hidden="true" />Reise löschen</button></>}
    {error && <p className="notice error" role="alert">{error}</p>}
    {editing && <TripForm {...(editing !== 'new' ? { trip: editing } : {})} catalog={catalog} onClose={() => setEditing(null)} onSaved={(saved) => { setEditing(null); onSaved(saved) }} />}
    {deleting && trip && <ConfirmDialog title="Reise endgültig löschen?" confirmLabel="Reise endgültig löschen" onClose={() => setDeleting(false)} onConfirm={async () => {
      await deleteTrip(trip.id, true); setDeleting(false); onDeleted()
    }}><p>„{trip.name}“ mit allen Etappen, Zielen, Unterkünften, Buchungen, Länderinfos, Checklisten, GPX-Spuren und Story-Entwürfen endgültig löschen?</p><p>Nur diese Reise wird atomar entfernt. Andere Reisen und der Referenzkatalog bleiben erhalten. Dies ist nur mit einem vorher exportierten JSON-Backup rückgängig zu machen. Nach der letzten Reise bleibt die App leer; eine neue Reise lässt sich jederzeit anlegen.</p></ConfirmDialog>}
  </div>
}
