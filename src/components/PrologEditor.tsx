import { useEffect, useRef, useState } from 'react'
import type { Trip } from '../types/tour'
import { buildPrologPrompt, storyStats } from '../lib/polarsteps'
import { saveNotebookField } from '../db/notebook'
import { useAutoSavedValue } from '../hooks/useAutoSavedValue'
import { AutoSaveStatus } from './AutoSaveStatus'
import { copyToClipboard } from '../lib/clipboard'
import { generateGeminiStory } from '../lib/gemini'
import { SpeakButton } from './SpeakButton'

export default function PrologEditor({ trip, apiKey, online }: { trip: Trip; apiKey: string; online: boolean }) {
  const draft = useAutoSavedValue(trip.prologDraft ?? { title: '', text: '' }, (value, expected) => saveNotebookField(trip.id, 'prologDraft', value, expected))
  const [consent, setConsent] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const prompt = buildPrologPrompt(trip), stats = storyStats(draft.value.text, 'magazine_humor')
  async function copy(text: string) {
    try { await copyToClipboard(text); setMessage('Prolog-Material kopiert.') } catch (error) { setMessage(`Kopieren fehlgeschlagen: ${String(error)}`) }
  }
  async function generate() {
    if (!apiKey || !online || !consent || busy) { setMessage('Internet, Key und Zustimmung erforderlich.'); return }
    const controller = new AbortController(); request.current = controller; setBusy(true); setMessage('')
    try {
      const result = await generateGeminiStory(prompt, apiKey, controller.signal)
      if (!controller.signal.aborted) { draft.change(result); setMessage('Prolog eingesetzt; wird automatisch lokal gespeichert. Vor Veröffentlichung prüfen.') }
    } catch (error) { if (!controller.signal.aborted) setMessage(`Prolog-Abruf fehlgeschlagen: ${String(error)}`) } finally { if (!controller.signal.aborted) setBusy(false) }
  }
  return <section className="panel" aria-label="Polarsteps-Prolog"><h2>Prolog aus Planungs-Log generieren</h2><p>Optionaler Rückblick auf eure Vorfreude und Vorbereitung. Das Tagebuch findest du in der Reise-Übersicht und im Etappen-Planer. Kein Eintrag ist Pflicht.</p>
    <label className="story-field">Prolog-Prompt<textarea readOnly rows={12} value={prompt} /></label><button className="button secondary" onClick={() => { void copy(prompt) }}>Prolog-Prompt kopieren</button>
    {apiKey && <><label className="story-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} /><span>Den sichtbaren Planungs-Log und das Tour-Profil an Google Gemini senden. Mögliche Kosten; der Abruf ersetzt den Prolog-Entwurf, nicht die Tagesgeschichten.</span></label><button className="button primary" disabled={!online || !consent || busy} onClick={() => { void generate() }}>{busy ? 'Prolog wird erstellt …' : 'Prolog direkt mit Gemini generieren'}</button></>}
    <fieldset className="story-fields" disabled={busy}><label className="story-field">Prolog-Titel<input value={draft.value.title} onChange={(event) => draft.change({ ...draft.value, title: event.target.value })} /></label><label className="story-field">Prolog-Text<textarea rows={10} value={draft.value.text} onChange={(event) => draft.change({ ...draft.value, text: event.target.value })} /></label></fieldset>
    <p>{stats.words} Wörter · ~{stats.readingTime} Min. Lesezeit</p><SpeakButton label="Polarsteps-Prolog" text={`${draft.value.title}\n${draft.value.text}`} />
    <div className="point-actions"><button className="button secondary" onClick={() => { void draft.flush().catch((error: unknown) => setMessage(`Speichern fehlgeschlagen: ${String(error)}`)) }}>Prolog jetzt speichern</button><button className="button secondary" disabled={!draft.value.text.trim()} onClick={() => { void copy(`${draft.value.title}\n\n${draft.value.text}`) }}>Prolog für Polarsteps kopieren</button></div>
    <AutoSaveStatus state={draft.state} onRetry={() => { void draft.flush().catch(() => {}) }} onDiscard={draft.discard} /><p className="feedback" role="status">{message}</p>
  </section>
}
