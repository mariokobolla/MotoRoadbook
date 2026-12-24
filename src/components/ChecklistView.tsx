import { useState, type FormEvent } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import type { ChecklistContext, ChecklistGroup, ChecklistItem, ChecklistPhase } from '../types/tour'
import { checklistContexts, checklistGroups, checklistPhases, filterChecklist, type ChecklistFilters } from '../lib/checklist'
import { deleteChecklistItem, loadStandardChecklist, saveChecklistItem, setChecklistChecked } from '../db/planning'
import { ConfirmDialog, Dialog } from './Dialog'

function ChecklistCheckbox({ item, disabled }: { item: ChecklistItem; disabled: boolean }) {
  const [source, setSource] = useState(item), [checked, setChecked] = useState(item.checked)
  const [saving, setSaving] = useState(false), [error, setError] = useState('')
  if (!saving && source !== item) { setSource(item); setChecked(item.checked) }
  async function toggle(next: boolean) {
    setChecked(next); setSaving(true); setError('')
    try { await setChecklistChecked(item.tripId, item.id, next) }
    catch (reason) { setChecked(item.checked); setError(`Status nicht gespeichert: ${reason instanceof Error ? reason.message : String(reason)}`) }
    finally { setSaving(false) }
  }
  return <>
    <label><input type="checkbox" checked={checked} disabled={disabled || saving} aria-busy={saving} onChange={(event) => { void toggle(event.target.checked) }} /><strong>{item.title}</strong></label>
    {error && <p className="notice error" role="alert">{error}</p>}
  </>
}

function ChecklistForm({ tripId, item, onSaved, onClose }: { tripId: string; item?: ChecklistItem; onSaved: () => void; onClose: () => void }) {
  const [form, setForm] = useState(() => ({
    title: item?.title ?? '', group: item?.group ?? 'other', phase: item?.phase ?? 'days_before', context: item?.context ?? 'always', note: item?.note ?? '',
  }))
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      await saveChecklistItem({ ...form, id: item?.id ?? crypto.randomUUID(), tripId, checked: item?.checked ?? false }, !item)
      onSaved()
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
  }
  return <Dialog title={item ? 'Checklisten-Punkt bearbeiten' : 'Eigenen Checklisten-Punkt hinzufügen'} onClose={onClose} busy={busy}><form onSubmit={submit}>
    <fieldset className="story-fields" disabled={busy}>
      <label className="story-field">Titel<input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
      <label className="story-field">Zeitphase<select value={form.phase} onChange={(event) => setForm({ ...form, phase: event.target.value as ChecklistPhase })}>{Object.entries(checklistPhases).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="story-field">Gruppe<select value={form.group} onChange={(event) => setForm({ ...form, group: event.target.value as ChecklistGroup })}>{Object.entries(checklistGroups).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="story-field">Kontext<select value={form.context} onChange={(event) => setForm({ ...form, context: event.target.value as ChecklistContext })}>{Object.entries(checklistContexts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="story-field">Notiz<textarea rows={3} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} /></label>
    </fieldset>
    {error && <p className="notice error" role="alert">{error}</p>}
    <div className="dialog-actions"><button type="button" className="button secondary" disabled={busy} onClick={onClose}>Abbrechen</button><button className="button primary" disabled={busy}>{busy ? 'Speichert …' : 'Checklisten-Punkt speichern'}</button></div>
  </form></Dialog>
}

export default function ChecklistView({ tripId, items }: { tripId: string; items: ChecklistItem[] }) {
  const [filters, setFilters] = useState<ChecklistFilters>({ phase: 'all', group: 'all', context: 'all', hideCamping: false })
  const [editing, setEditing] = useState<ChecklistItem | 'new' | null>(null), [deleting, setDeleting] = useState<ChecklistItem | null>(null)
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('')
  const visible = filterChecklist(items, filters), done = items.filter((item) => item.checked).length
  async function loadTemplate() {
    setBusy(true); setMessage(''); setError('')
    try { setMessage(`${await loadStandardChecklist(tripId)} fehlende Vorlagen-Punkte hinzugefügt. Bestehende Einträge unverändert.`) }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
  }
  return <div className="checklist-view">
    <section className="panel checklist-overview"><h2>Packliste &amp; Motorrad-Check</h2><p role="status">{done} / {items.length} erledigt · Gesamtfortschritt dieser Reise</p><progress value={done} max={Math.max(1, items.length)} aria-label="Gesamtfortschritt der Packliste" />
      <div className="manager-toolbar"><button className="button primary" disabled={busy} onClick={() => { void loadTemplate() }}>Standard-Packliste &amp; Moto-Check laden</button><button className="button secondary" disabled={busy} onClick={() => setEditing('new')}><Plus size={17} aria-hidden="true" />Eigenen Punkt hinzufügen</button></div>
      <p className="page-hint">Alles lokal und im JSON-Backup enthalten. Die Vorlage ergänzt nur fehlende stabile Vorlagen-IDs: eigene Texte, Notizen und Häkchen bleiben erhalten. Gelöschte Vorlagen-Punkte können beim erneuten Laden wiederkommen. Eine Planungshilfe, keine vollständige Wartungsanleitung.</p>
    </section>
    <section className="panel checklist-filters" aria-label="Checklisten-Filter">
      <label className="story-field">Zeitphase filtern<select value={filters.phase} onChange={(event) => setFilters({ ...filters, phase: event.target.value as ChecklistPhase | 'all' })}><option value="all">Alle Zeitphasen</option>{Object.entries(checklistPhases).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="story-field">Gruppe filtern<select value={filters.group} onChange={(event) => setFilters({ ...filters, group: event.target.value as ChecklistGroup | 'all' })}><option value="all">Alle Gruppen</option>{Object.entries(checklistGroups).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="story-field">Kontext filtern<select value={filters.context} onChange={(event) => setFilters({ ...filters, context: event.target.value as ChecklistContext | 'all' })}><option value="all">Alle Kontexte</option>{Object.entries(checklistContexts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="checklist-camping"><input type="checkbox" checked={filters.hideCamping} onChange={(event) => setFilters({ ...filters, hideCamping: event.target.checked })} />Camping-Items ausblenden</label>
      <p>{visible.filter((item) => item.checked).length} / {visible.length} sichtbare Punkte erledigt. Filter ändern weder Daten noch Gesamtfortschritt.</p>
    </section>
    {error && <p className="notice error" role="alert">{error}</p>}<p className="feedback" role="status">{busy ? 'Speichert …' : message}</p>
    {Object.entries(checklistPhases).map(([phase, label]) => {
      const rows = visible.filter((item) => item.phase === phase).sort((a, b) => a.group.localeCompare(b.group) || a.title.localeCompare(b.title, 'de'))
      return rows.length > 0 && <section className="panel checklist-phase" key={phase} aria-label={label}><h2>{label}<span>{rows.filter((item) => item.checked).length} / {rows.length}</span></h2><ul>{rows.map((item) => <li key={item.id} className={item.checked ? 'is-checked' : ''}>
        <div className="checklist-item-copy"><ChecklistCheckbox item={item} disabled={busy} /><p className="checklist-item-meta">{checklistGroups[item.group]} · {checklistContexts[item.context]}</p>{item.note && <p>{item.note}</p>}</div>
        <div className="checklist-item-actions"><button className="icon-button" disabled={busy} aria-label={`${item.title} bearbeiten`} onClick={() => setEditing(item)}><Pencil size={18} /></button><button className="icon-button" disabled={busy} aria-label={`${item.title} löschen`} onClick={() => setDeleting(item)}><Trash2 size={18} /></button></div>
      </li>)}</ul></section>
    })}
    {!visible.length && <div className="panel empty-state">{items.length ? 'Keine Punkte für diese Filter. Filter anpassen oder Camping-Items wieder einblenden.' : 'Noch keine Checkliste. Standard-Vorlage laden oder eigene Punkte hinzufügen.'}</div>}
    {editing && <ChecklistForm tripId={tripId} {...(editing === 'new' ? {} : { item: editing })} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setMessage('Checklisten-Punkt gespeichert. Gegebenenfalls Filter anpassen.'); setError('') }} />}
    {deleting && <ConfirmDialog title="Checklisten-Punkt löschen?" onClose={() => setDeleting(null)} onConfirm={async () => {
      await deleteChecklistItem(tripId, deleting.id); setDeleting(null); setMessage('Checklisten-Punkt gelöscht.'); setError('')
    }}><p>„{deleting.title}“ samt Notiz und Häkchen aus dieser Reise entfernen? Vorlagen-Punkte lassen sich später erneut laden.</p></ConfirmDialog>}
  </div>
}
