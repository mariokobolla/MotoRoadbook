import { useMemo, useState, type FormEvent } from 'react'
import { ClipboardPaste, MapPinned, Pencil, Plus, Search, Sparkles, Trash2 } from 'lucide-react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { deleteResearchNote, saveResearchNote } from '../db/planning'
import { formatDate } from '../lib/format'
import type { ResearchNote, ResearchNoteTag, Routepoint, Trip } from '../types/tour'
import { ConfirmDialog, Dialog } from './Dialog'
import { IdeaImporter } from './IdeaImporter'
import { SmartGpsInput } from './SmartGpsInput'
import { SpeakButton } from './SpeakButton'

const tagLabels: Record<ResearchNoteTag, string> = {
  route: 'Route', accommodation: 'Unterkunft', ferry: 'Fähre', culture: 'Kultur',
  region: 'Region', tech: 'Technik', other: 'Sonstiges',
}
const radiusChoices = [15, 30, 60, 100, 150]

function safeExternalUrl(href: string | undefined) {
  if (!href) return undefined
  try {
    const url = new URL(href)
    return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password ? url.href : undefined
  } catch { return undefined }
}

const markdownComponents: Components = {
  a({ href, children }) {
    const safeHref = safeExternalUrl(href)
    return safeHref ? <a href={safeHref} target="_blank" rel="noopener noreferrer">{children}</a> : <span>{children}</span>
  },
  table({ children }) { return <div className="table-scroll research-markdown-table"><table>{children}</table></div> },
  img() { return null },
}

export function ResearchMarkdown({ content }: { content: string }) {
  return <div className="research-markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{content}</ReactMarkdown></div>
}

export function ResearchNoteModal({ note, points, onClose, onEdit }: {
  note: ResearchNote; points: Routepoint[]; onClose: () => void; onEdit: () => void
}) {
  const linked = (note.linkedPointIds ?? []).flatMap((id) => {
    const point = points.find((item) => item.id === id)
    return point ? [point] : []
  })
  return <Dialog title={note.title} onClose={onClose} wide>
    <div className="research-reader-meta"><span className="badge">{tagLabels[note.tag]}</span><span>{formatDate(note.updatedAt.slice(0, 10), { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
    <div className="research-reader-actions"><SpeakButton text={`${note.title}\n\n${note.content}`} label={`Recherche-Notiz vorlesen: ${note.title}`} /><button type="button" className="button secondary small" onClick={onEdit}><Pencil size={15} aria-hidden="true" />Bearbeiten</button></div>
    <ResearchMarkdown content={note.content} />
    {linked.length > 0 && <section className="research-linked"><h3>Verknüpfte Ziele</h3><ul>{linked.map((point) => <li key={point.id}>{point.name} · {point.lat.toFixed(4)}, {point.lon.toFixed(4)}</li>)}</ul></section>}
    {note.countryCodes?.length ? <p className="page-hint">Länder: {note.countryCodes.join(', ')}</p> : null}
    {note.sourceUrl && <p><a className="external-link" href={safeExternalUrl(note.sourceUrl)} target="_blank" rel="noopener noreferrer">Quelle öffnen</a></p>}
  </Dialog>
}

export function ResearchNoteEditor({ trip, points, note, onClose, onSaved }: {
  trip: Trip; points: Routepoint[]; note?: ResearchNote; onClose: () => void; onSaved: (note: ResearchNote) => void
}) {
  const [title, setTitle] = useState(note?.title ?? '')
  const [tag, setTag] = useState<ResearchNoteTag>(note?.tag ?? 'other')
  const [content, setContent] = useState(note?.content ?? '')
  const [countries, setCountries] = useState(() => new Set(note?.countryCodes ?? []))
  const [linked, setLinked] = useState(() => new Set(note?.linkedPointIds ?? []))
  const [showOnMap, setShowOnMap] = useState(note?.showOnMap ?? true)
  const [lat, setLat] = useState(note?.region ? String(note.region.lat) : '')
  const [lon, setLon] = useState(note?.region ? String(note.region.lon) : '')
  const [radiusKm, setRadiusKm] = useState(String(note?.region?.radiusKm ?? 30))
  const [regionLabel, setRegionLabel] = useState(note?.region?.label ?? '')
  const [sourceUrl, setSourceUrl] = useState(note?.sourceUrl ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [clipboardMessage, setClipboardMessage] = useState('')
  const radiusValues = [...new Set([...radiusChoices, ...(radiusChoices.includes(Number(radiusKm)) ? [] : [Number(radiusKm)])])].sort((a, b) => a - b)

  async function pasteContent() {
    setClipboardMessage('')
    try {
      if (!navigator.clipboard?.readText) throw new Error('Dieser Browser bietet keinen Zugriff auf die Zwischenablage. Bitte manuell einfügen.')
      const pasted = await navigator.clipboard.readText()
      if (!pasted.trim()) throw new Error('Die Zwischenablage ist leer.')
      setContent((current) => current ? `${current}\n\n${pasted}` : pasted)
      setClipboardMessage('Text aus der Zwischenablage angefügt.')
    } catch (reason) { setClipboardMessage(`Zwischenablage konnte nicht gelesen werden: ${reason instanceof Error ? reason.message : String(reason)}. Manuelles Einfügen bleibt möglich.`) }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      if ((lat.trim().length > 0) !== (lon.trim().length > 0)) throw new Error('Für eine Regionsposition müssen Breitengrad und Längengrad gemeinsam angegeben werden.')
      const now = new Date().toISOString()
      const noteValue: ResearchNote = {
        id: note?.id ?? crypto.randomUUID(), title, tag, content,
        countryCodes: [...countries], linkedPointIds: [...linked], showOnMap,
        createdAt: note?.createdAt ?? now, updatedAt: now,
        ...(lat.trim() || lon.trim() ? { region: {
          lat: Number(lat), lon: Number(lon), radiusKm: Number(radiusKm), ...(regionLabel.trim() ? { label: regionLabel.trim() } : {}),
        } } : {}),
        ...(sourceUrl.trim() ? { sourceUrl: sourceUrl.trim() } : {}),
      }
      const saved = await saveResearchNote(trip.id, noteValue, !note)
      onSaved(saved)
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
  }

  return <Dialog title={note ? 'Recherche-Notiz bearbeiten' : 'Recherche-Notiz anlegen'} onClose={onClose} busy={busy} wide>
    <form onSubmit={(event) => { void submit(event) }}>
      <fieldset className="story-fields" disabled={busy}>
        <label className="story-field">Titel<input required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="z. B. Bulgarien Küste – Biker-Check" /></label>
        <label className="story-field">Thema<select value={tag} onChange={(event) => setTag(event.target.value as ResearchNoteTag)}>{Object.entries(tagLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
        <label className="story-field">Markdown-Text<textarea rows={13} value={content} onChange={(event) => setContent(event.target.value)} placeholder={'## Vergleich\n\n| Ort | Stärke | Haken |\n| --- | --- | --- |\n| Küste | Kurven | Verkehr |'} /></label>
        <button type="button" className="button primary clipboard-import-button" onClick={() => { void pasteContent() }}><ClipboardPaste size={20} aria-hidden="true" />📋 Aus Zwischenablage einfügen</button>
        <p className="feedback" role="status">{clipboardMessage}</p>
        <fieldset className="research-choice-list"><legend>Länder zuordnen</legend>{trip.countryCodes.length ? trip.countryCodes.map((code) => <label key={code}><input type="checkbox" checked={countries.has(code)} onChange={(event) => setCountries((current) => { const next = new Set(current); if (event.target.checked) next.add(code); else next.delete(code); return next })} />{code}</label>) : <p className="page-hint">Für diese Reise sind keine Länder ausgewählt.</p>}</fieldset>
        <fieldset className="research-choice-list"><legend>Bestehende Ziele verknüpfen</legend>{points.length ? points.map((point) => <label key={point.id}><input type="checkbox" checked={linked.has(point.id)} onChange={(event) => setLinked((current) => { const next = new Set(current); if (event.target.checked) next.add(point.id); else next.delete(point.id); return next })} />{point.name}</label>) : <p className="page-hint">Noch keine Ziele im Ziele-Pool.</p>}</fieldset>
        <label className="story-consent"><input type="checkbox" checked={showOnMap} onChange={(event) => setShowOnMap(event.target.checked)} /><span>Region auf Karte anzeigen</span></label>
        {showOnMap && <section className="research-region-editor">
          <h3>Optionale Regions-Position</h3><p className="page-hint">Verknüpfte Ziele bestimmen die Kartenregion automatisch. Ohne gültige Zielposition wird diese manuelle Region verwendet.</p>
          <SmartGpsInput onCoordinates={(coordinates) => { setLat(String(coordinates.lat)); setLon(String(coordinates.lon)) }} disabled={busy} />
          <div className="story-input-grid">
            <label className="story-field">Breitengrad<input type="number" step="any" min="-90" max="90" value={lat} onChange={(event) => setLat(event.target.value)} /></label>
            <label className="story-field">Längengrad<input type="number" step="any" min="-180" max="180" value={lon} onChange={(event) => setLon(event.target.value)} /></label>
          </div>
          <label className="story-field">Regionslabel<input maxLength={100} value={regionLabel} onChange={(event) => setRegionLabel(event.target.value)} placeholder="z. B. Bulgarien Küste" /></label>
          <label className="story-field">Umkreis · {radiusKm} km<select value={radiusKm} onChange={(event) => setRadiusKm(event.target.value)}>{radiusValues.map((radius) => <option value={radius} key={radius}>{radius} km</option>)}</select></label>
        </section>}
        <label className="story-field">Quell-URL<input type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://…" /></label>
      </fieldset>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="button secondary" disabled={busy} onClick={onClose}>Abbrechen</button><button className="button primary" disabled={busy}>{busy ? 'Speichert …' : 'Notiz speichern'}</button></div>
    </form>
  </Dialog>
}

export function ResearchNotesView({ trip, points, onShowOnMap, onOpenNote }: {
  trip: Trip; points: Routepoint[]; onShowOnMap: (note: ResearchNote) => void; onOpenNote?: (note: ResearchNote) => void
}) {
  const [query, setQuery] = useState('')
  const [tag, setTag] = useState<ResearchNoteTag | 'all'>('all')
  const [country, setCountry] = useState('all')
  const [editing, setEditing] = useState<ResearchNote | 'new' | null>(null)
  const [reading, setReading] = useState<ResearchNote | null>(null)
  const [deleting, setDeleting] = useState<ResearchNote | null>(null)
  const [importing, setImporting] = useState<ResearchNote | null>(null)
  const [message, setMessage] = useState('')
  const notes = useMemo(() => trip.researchNotes ?? [], [trip.researchNotes])
  const availableCountries = useMemo(() => [...new Set([...trip.countryCodes, ...notes.flatMap((note) => note.countryCodes ?? [])])].sort(), [notes, trip.countryCodes])
  const filtered = useMemo(() => notes.filter((note) =>
    (tag === 'all' || note.tag === tag) &&
    (country === 'all' || note.countryCodes?.includes(country)) &&
    `${note.title} ${note.content}`.toLocaleLowerCase('de-DE').includes(query.toLocaleLowerCase('de-DE')),
  ), [notes, tag, country, query])

  async function remove(note: ResearchNote) {
    await deleteResearchNote(trip.id, note.id, true)
    setDeleting(null)
    setMessage('Recherche-Notiz gelöscht. Mit „Rückgängig“ wiederherstellbar.')
  }

  return <>
    <div className="manager-toolbar"><button type="button" className="button primary" onClick={() => setEditing('new')}><Plus size={17} aria-hidden="true" />Notiz anlegen</button></div>
    <div className="filter-bar">
      <label className="search-field"><Search size={19} aria-hidden="true" /><span className="sr-only">Recherche-Notizen durchsuchen</span><input type="search" placeholder="Titel oder Inhalt durchsuchen" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <label className="category-select"><span className="sr-only">Thema filtern</span><select value={tag} onChange={(event) => setTag(event.target.value as ResearchNoteTag | 'all')}><option value="all">Alle Themen</option>{Object.entries(tagLabels).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
      <label className="category-select"><span className="sr-only">Land filtern</span><select value={country} onChange={(event) => setCountry(event.target.value)}><option value="all">Alle Länder</option>{availableCountries.map((code) => <option value={code} key={code}>{code}</option>)}</select></label>
      <span className="muted text-sm" role="status">{filtered.length} von {notes.length} Notizen</span>
    </div>
    <p className="feedback" role="status">{message}</p>
    <div className="research-note-grid">{filtered.map((note) => {
      const preview = note.content.replace(/[#>*_`|~-]/g, ' ').replace(/\s+/g, ' ').trim()
      const linkedCount = note.linkedPointIds?.length ?? 0
      return <article className="panel research-note-card" key={note.id}>
        <div className="section-title"><span className="badge">{tagLabels[note.tag]}</span><time dateTime={note.updatedAt}>{formatDate(note.updatedAt.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' })}</time></div>
        <button type="button" className="research-note-title" onClick={() => onOpenNote ? onOpenNote(note) : setReading(note)}><h2>{note.title}</h2></button>
        <p className="research-note-preview">{preview || 'Noch kein Inhalt.'}</p>
        <p className="page-hint">{linkedCount} verknüpfte Ziele · {note.countryCodes?.length ?? 0} Länder</p>
        <div className="research-note-actions">
          <SpeakButton text={`${note.title}. ${note.content}`} label={`Recherche-Notiz vorlesen: ${note.title}`} />
          <button type="button" className="button secondary small" disabled={note.showOnMap === false} onClick={() => onShowOnMap(note)}><MapPinned size={15} aria-hidden="true" />Auf Karte zeigen</button>
          <button type="button" className="button secondary small" onClick={() => setEditing(note)} aria-label={`${note.title} bearbeiten`}><Pencil size={15} aria-hidden="true" />Bearbeiten</button>
          <button type="button" className="button secondary small" onClick={() => setImporting(note)}><Sparkles size={15} aria-hidden="true" />Orte aus dieser Notiz in Ziele-Pool holen</button>
          <button type="button" className="button secondary small" onClick={() => setDeleting(note)} aria-label={`${note.title} löschen`}><Trash2 size={15} aria-hidden="true" />Löschen</button>
        </div>
      </article>
    })}</div>
    {!filtered.length && <div className="panel empty-state">Keine passenden Recherche-Notizen gefunden.</div>}
    {editing && <ResearchNoteEditor trip={trip} points={points} {...(editing === 'new' ? {} : { note: editing })} onClose={() => setEditing(null)} onSaved={(saved) => { setEditing(null); setMessage('Recherche-Notiz auf diesem Gerät gespeichert. Mit „Rückgängig“ wiederherstellbar.'); if (reading?.id === saved.id) setReading(saved) }} />}
    {reading && <ResearchNoteModal note={reading} points={points} onClose={() => setReading(null)} onEdit={() => { setEditing(reading); setReading(null) }} />}
    {deleting && <ConfirmDialog title="Recherche-Notiz löschen?" onClose={() => setDeleting(null)} onConfirm={() => remove(deleting)}><p>„{deleting.title}“ endgültig löschen? Die Änderung lässt sich anschließend mit „Rückgängig“ wiederherstellen.</p></ConfirmDialog>}
    {importing && <IdeaImporter tripId={trip.id} initialIdeas={importing.content} onClose={() => setImporting(null)} onImported={(added) => { setImporting(null); setMessage(`${added.length} Ziele aus der Recherche-Notiz importiert.`) }} />}
  </>
}

