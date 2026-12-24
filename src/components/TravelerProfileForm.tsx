import { useState, type FormEvent } from 'react'
import { db } from '../db/database'
import { defaultTravelerProfile } from '../lib/travelerProfile'
import { parseTravelerProfile } from '../lib/tourValidation'
import type { TravelerProfile, Trip } from '../types/tour'

export function TravelerProfileFields({ profile, onChange }: { profile: TravelerProfile; onChange: (profile: TravelerProfile) => void }) {
  return <>
    <label className="story-field">Begrüßung<input value={profile.greeting} onChange={(event) => onChange({ ...profile, greeting: event.target.value })} /></label>
    <label className="story-field">Verabschiedung<input value={profile.farewell} onChange={(event) => onChange({ ...profile, farewell: event.target.value })} /></label>
    <label className="story-field">Fahrer &amp; Bikes<textarea required rows={5} value={profile.ridersAndBikes} onChange={(event) => onChange({ ...profile, ridersAndBikes: event.target.value })} /></label>
  </>
}

export function TravelerProfileForm({ trip }: { trip: Trip }) {
  const [profile, setProfile] = useState(() => ({ ...(trip.travelerProfile ?? defaultTravelerProfile) }))
  const [message, setMessage] = useState(''), [busy, setBusy] = useState(false)
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage('')
    try {
      const count = await db.trips.update(trip.id, { travelerProfile: parseTravelerProfile(profile) })
      if (count !== 1) throw new Error('Die Reise wurde nicht gefunden.')
      setMessage('Tour-Profil gespeichert. Story- und Bild-Prompts verwenden jetzt diese Angaben.')
    } catch (error) { setMessage(`Tour-Profil nicht gespeichert: ${error instanceof Error ? error.message : String(error)}`) } finally { setBusy(false) }
  }
  return <details className="panel story-settings"><summary>Tour-Profil · Fahrer &amp; Motorräder</summary><form onSubmit={save}><fieldset className="story-fields" disabled={busy}>
    <p className="page-hint">Gilt für diese Reise und wird im JSON-Backup mitgesichert. Ohne eigenes Profil gelten die unten vorbelegten Angaben. Vor einem Wechsel bitte speichern.</p>
    <TravelerProfileFields profile={profile} onChange={setProfile} />
    <button className="button secondary" type="submit">Tour-Profil speichern</button>
  </fieldset><p className="feedback" role="status">{message}</p></form></details>
}
