import { useState, type FormEvent } from 'react'
import { Dialog } from './Dialog'
import type { Accommodation } from '../types/tour'
import { accommodationTypeLabels, bookingStatusLabels } from '../lib/format'
import { deleteAccommodation, saveAccommodation } from '../db/transfers'
import { SmartGpsInput } from './SmartGpsInput'

export function AccommodationForm({ tripId, stageId, field, stay, onClose, onSaved }: {
  tripId: string; stageId: string; field: 'startAccommodationId' | 'endAccommodationId'; stay?: Accommodation; onClose: () => void; onSaved: (deleted?: boolean) => void
}) {
  const [form, setForm] = useState(() => ({
    name: stay?.name ?? '', type: stay?.type ?? 'hotel', address: stay?.address ?? '',
    lat: stay?.lat?.toString() ?? '', lon: stay?.lon?.toString() ?? '', bookingUrl: stay?.bookingUrl ?? '', bookingNumber: stay?.bookingNumber ?? '',
    status: stay?.status ?? 'idea', notes: stay?.notes ?? '',
  }))
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      if (!!form.lat.trim() !== !!form.lon.trim()) throw new Error('Breiten- und Längengrad gemeinsam ausfüllen oder beide leer lassen.')
      const saved: Accommodation = {
        id: stay?.id ?? crypto.randomUUID(), tripId, name: form.name.trim(), type: form.type, address: form.address,
        status: form.status, notes: form.notes,
        ...(form.lat.trim() && form.lon.trim() ? { lat: Number(form.lat), lon: Number(form.lon) } : {}),
        ...(form.bookingUrl.trim() ? { bookingUrl: form.bookingUrl.trim() } : {}),
        ...(form.bookingNumber.trim() ? { bookingNumber: form.bookingNumber.trim() } : {}),
      }
      await saveAccommodation(saved, stageId, field, !stay)
      onSaved()
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
  }
  return <Dialog title={stay ? 'Unterkunft bearbeiten' : 'Unterkunft anlegen und zuordnen'} onClose={onClose} busy={busy}><form onSubmit={submit}><fieldset disabled={busy} className="story-fields">
    <p className="page-hint">{stay ? 'Diese Unterkunft kann von mehreren Etappen gemeinsam verwendet werden. Änderungen gelten überall, wo ihre ID zugeordnet ist.' : `Die neue Unterkunft wird dieser Etappe als ${field === 'startAccommodationId' ? 'Start' : 'Ziel'} zugeordnet. Andere Unterkunfts-Zuordnungen und bisherige Buchungen bleiben unverändert.`}</p>
    <label className="story-field">Name<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
    <label className="story-field">Unterkunftstyp<select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as Accommodation['type'] })}>{Object.entries(accommodationTypeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <label className="story-field">Adresse<textarea rows={2} value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /></label>
    <SmartGpsInput disabled={busy} onCoordinates={({ lat, lon }) => setForm((current) => ({ ...current, lat: String(lat), lon: String(lon) }))} />
    <div className="story-input-grid"><label className="story-field">Breitengrad (lat, optional)<input type="number" step="any" min="-90" max="90" value={form.lat} onChange={(event) => setForm({ ...form, lat: event.target.value })} /></label><label className="story-field">Längengrad (lon, optional)<input type="number" step="any" min="-180" max="180" value={form.lon} onChange={(event) => setForm({ ...form, lon: event.target.value })} /></label></div>
    <label className="story-field">Booking.com / Buchungs-URL<input type="url" value={form.bookingUrl} onChange={(event) => setForm({ ...form, bookingUrl: event.target.value })} /></label>
    <div className="story-input-grid"><label className="story-field">Buchungsnummer<input value={form.bookingNumber} onChange={(event) => setForm({ ...form, bookingNumber: event.target.value })} /></label><label className="story-field">Buchungsstatus<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as Accommodation['status'] })}>{Object.entries(bookingStatusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label></div>
    <label className="story-field">Unterkunftsnotizen<textarea rows={4} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Parkplatz / Garage, Check-in, Stornofrist …" /></label>
    </fieldset>{stay && <details><summary>Unterkunft und alle Zuordnungen löschen</summary><p>Diese Unterkunft wird aus allen Etappen entfernt. Buchungsdaten gehen verloren, können aber in dieser Sitzung mit Rückgängig wiederhergestellt werden.</p><label className="story-consent"><input type="checkbox" disabled={busy} checked={confirmDelete} onChange={(event) => setConfirmDelete(event.target.checked)} /><span>Ich bestätige das Löschen dieser Unterkunft und aller Start-/Ziel-Zuordnungen.</span></label><button type="button" className="button secondary" disabled={busy || !confirmDelete} onClick={() => {
      setBusy(true); setError('')
      void deleteAccommodation(tripId, stay.id, confirmDelete).then(() => onSaved(true)).catch((error: unknown) => setError(String(error))).finally(() => setBusy(false))
    }}>Unterkunft löschen</button></details>}{error && <p className="notice error" role="alert">{error}</p>}<div className="dialog-actions"><button type="button" className="button secondary" disabled={busy} onClick={onClose}>Abbrechen</button><button className="button primary" disabled={busy}>{busy ? 'Speichert …' : 'Unterkunft speichern'}</button></div></form></Dialog>
}
