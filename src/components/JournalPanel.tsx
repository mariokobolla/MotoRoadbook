import { useState } from 'react'
import type { Stage, Trip } from '../types/tour'
import { localCalendarDate } from '../lib/booking'
import { saveDayNotes, saveNotebookField } from '../db/notebook'
import { useAutoSavedValue } from '../hooks/useAutoSavedValue'
import { AutoSaveStatus } from './AutoSaveStatus'

export default function JournalPanel({ trip, stage }: { trip: Trip; stage?: Stage }) {
  const entries = useAutoSavedValue(trip.journalEntries ?? [], (value, expected) => saveNotebookField(trip.id, 'journalEntries', value, expected))
  const automatic = useAutoSavedValue(trip.logPlanningChanges ?? false, (value, expected) => saveNotebookField(trip.id, 'logPlanningChanges', value, expected))
  const [text, setText] = useState(''), [date, setDate] = useState(localCalendarDate)
  return <details className="panel journal-panel"><summary>Reisetagebuch & Prolog · optional</summary><p className="page-hint">Nur auf Wunsch ausfüllen. Planungs-Meilensteine liefern Material für den Polarsteps-Prolog; Unterwegs-Notizen für die Tagesgeschichte. Keine Buchungscodes oder vertraulichen Daten eintragen.</p>
    <label className="story-consent"><input type="checkbox" checked={automatic.value} onChange={(event) => automatic.change(event.target.checked)} /><span>Wichtige Planungs-Änderungen automatisch ins Log schreiben (Standard: aus)</span></label>
    <AutoSaveStatus state={automatic.state} onRetry={() => { void automatic.flush().catch(() => {}) }} onDiscard={automatic.discard} />
    <form className="story-fields" onSubmit={(event) => {
      event.preventDefault()
      entries.change([...entries.value, { id: crypto.randomUUID(), date, text: text.trim(), source: 'manual' }]); setText('')
    }}><h3>Planungs-Log / Meilenstein festhalten</h3><div className="story-input-grid"><label className="story-field">Datum des Meilensteins<input type="date" required value={date} onChange={(event) => setDate(event.target.value)} /></label><label className="story-field">Meilenstein<input required maxLength={300} value={text} onChange={(event) => setText(event.target.value)} placeholder="Fähre gebucht, Bikes gepackt …" /></label></div><button className="button secondary" disabled={!text.trim()}>Meilenstein festhalten</button></form>
    <ul className="journal-list">{entries.value.map((entry) => <li key={entry.id}><div className="story-input-grid"><label className="story-field">Logdatum<input type="date" value={entry.date} onChange={(event) => entries.change(entries.value.map((item) => item.id === entry.id ? { ...item, date: event.target.value } : item))} /></label><label className="story-field">Logeintrag<input maxLength={300} value={entry.text} onChange={(event) => entries.change(entries.value.map((item) => item.id === entry.id ? { ...item, text: event.target.value } : item))} /></label></div><span className="badge neutral">{entry.source === 'automatic' ? 'Automatische Planänderung' : 'Eigener Meilenstein'}</span><button type="button" className="button secondary small" onClick={() => entries.change(entries.value.filter((item) => item.id !== entry.id))}>Meilenstein löschen</button></li>)}</ul>
    <AutoSaveStatus state={entries.state} onRetry={() => { void entries.flush().catch(() => {}) }} onDiscard={entries.discard} />
    {stage && <DayNotes key={stage.id} stage={stage} />}
  </details>
}
function DayNotes({ stage }: { stage: Stage }) {
  const notes = useAutoSavedValue(stage.dayNotes ?? '', (value, expected) => saveDayNotes(stage.tripId, stage.id, value, expected))
  return <div className="story-fields"><label className="story-field">Unterwegs-Notiz · Fleisch für die Story<textarea rows={5} value={notes.value} onChange={(event) => notes.change(event.target.value)} /></label><AutoSaveStatus state={notes.state} onRetry={() => { void notes.flush().catch(() => {}) }} onDiscard={notes.discard} /></div>
}
