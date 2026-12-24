import { useEffect, useRef, useState } from 'react'
import { Copy, KeyRound, Save, Sparkles } from 'lucide-react'
import { generateGeminiStory } from '../lib/gemini'
import { buildPolarstepsPrompt, initialStoryDraft, storyStats, storyTones } from '../lib/polarsteps'
import { stagePoints } from '../lib/format'
import { GEMINI_API_KEY_STORAGE, readApiKey } from '../lib/settings'
import { copyToClipboard } from '../lib/clipboard'
import type { Accommodation, PolarstepsDraft, Routepoint, Stage, TravelerProfile, Trip } from '../types/tour'
import { defaultTravelerProfile } from '../lib/travelerProfile'
import { TravelerProfileForm } from './TravelerProfileForm'
import { SpeakButton } from './SpeakButton'
import { CoverGenerator } from './CoverGenerator'
import { useAutoSavedValue } from '../hooks/useAutoSavedValue'
import { saveStoryDraft } from '../db/notebook'
import { AutoSaveStatus } from './AutoSaveStatus'
import PrologEditor from './PrologEditor'
import { flushAllAutoSaves } from '../lib/autoSave'

export function PolarstepsStory({ trip, stages, points, accommodations, selectedId, onSelect, online }: {
  trip: Trip; stages: Stage[]; points: Routepoint[]; accommodations: Accommodation[]; selectedId: string; onSelect: (id: string) => void; online: boolean
}) {
  const [settings, setSettings] = useState(readApiKey)
  const [keyInput, setKeyInput] = useState('')
  const [mode, setMode] = useState<'stage' | 'prolog'>('stage'), [modeError, setModeError] = useState('')
  const stage = stages.find((item) => item.id === selectedId) ?? stages[0]
  function storeKey(remove = false) {
    try {
      if (remove) localStorage.removeItem(GEMINI_API_KEY_STORAGE)
      else {
        if (!keyInput.trim()) {
          setSettings((current) => ({ ...current, message: 'Bitte einen API-Key eingeben oder den gespeicherten Key entfernen.' }))
          return
        }
        localStorage.setItem(GEMINI_API_KEY_STORAGE, keyInput.trim())
      }
      setSettings({ key: remove ? '' : keyInput.trim(), message: remove ? 'API-Key von diesem Gerät entfernt.' : 'API-Key lokal gespeichert. Es wurde noch nichts übertragen.' })
      setKeyInput('')
    } catch {
      setSettings((current) => ({ ...current, message: 'Einstellungen konnten nicht gespeichert werden. Bitte Browser-Speicherzugriff prüfen.' }))
    }
  }
  return (
    <div className="space-y-5">
      <div className="panel story-toolbar">
        <label className="story-stage-picker">Beitragstyp<select value={mode} onChange={(event) => {
          const next = event.target.value === 'prolog' ? 'prolog' : 'stage'
          void flushAllAutoSaves().then(() => { setMode(next); setModeError('') }).catch((error: unknown) => setModeError(`Ansichtswechsel nicht möglich: ${String(error)}`))
        }}><option value="stage">Tagesgeschichte</option><option value="prolog">Prolog aus Planungs-Log generieren</option></select></label>
        <label className="story-stage-picker">Etappe für die Story
          <select value={stage?.id ?? ''} onChange={(event) => onSelect(event.target.value)} disabled={!stages.length}>{stages.map((item) => <option key={item.id} value={item.id}>Tag {item.dayNumber}: {item.title}</option>)}</select>
        </label>
        <span className="badge">Prompt & Editor funktionieren offline</span>
      </div>
      {modeError && <p className="notice error" role="alert">{modeError}</p>}
      <TravelerProfileForm key={trip.id} trip={trip} />
      {mode === 'prolog' ? <PrologEditor key={trip.id} trip={trip} apiKey={settings.key} online={online} /> : stage ? <StoryEditor key={stage.id} stage={stage} points={points} accommodations={accommodations} apiKey={settings.key} online={online} profile={trip.travelerProfile ?? defaultTravelerProfile} /> : <div className="panel empty-state">Noch keine Etappe für eine Story vorhanden.</div>}
      <details className="panel story-settings">
        <summary><KeyRound size={18} aria-hidden="true" />Lokale Einstellungen · optionaler Gemini-API-Key{settings.key ? ' hinterlegt' : ''}</summary>
        <div className="notice"><KeyRound size={18} aria-hidden="true" /><p>Der eigene Key liegt unverschlüsselt im localStorage dieses Browser-Ursprungs, nicht in Dexie oder Backups. Andere Anwendungen desselben Ursprungs können grundsätzlich darauf zugreifen – auch andere Projekte auf derselben GitHub-Pages-Domain. Nur auf einem vertrauenswürdigen Gerät verwenden, im Google-Projekt auf die benötigte API und Website einschränken und bei Bedarf widerrufen.</p></div>
        <label className="story-field" htmlFor="gemini-key">Eigener Gemini-API-Key<input id="gemini-key" type="password" autoComplete="off" spellCheck={false} value={keyInput} onChange={(event) => setKeyInput(event.target.value)} placeholder={settings.key ? 'Key hinterlegt · neuen Key zum Ersetzen eingeben' : 'Optional: eigenen Key eingeben'} /></label>
        <div className="story-actions"><button className="button secondary" onClick={() => storeKey()}>API-Key lokal speichern</button>{settings.key && <button className="button secondary" onClick={() => storeKey(true)}>API-Key entfernen</button>}</div>
        <p className="feedback" role="status">{settings.message}</p>
        <p className="page-hint">Text-Direktabruf: Google Gemini, Modell gemini-helium. Bilder: gemini-nano-banana-2.1 mit aktiviertem Billing. Internet erforderlich; mögliche Kosten und Datenverarbeitung nach den Google-Bedingungen. Ohne Key gibt es keinen KI-Netzwerkaufruf.</p>
      </details>
    </div>
  )
}

function StoryEditor({ stage, points, accommodations, apiKey, online, profile }: {
  stage: Stage; points: Routepoint[]; accommodations: Accommodation[]; apiKey: string; online: boolean; profile: Readonly<TravelerProfile>
}) {
  const autosave = useAutoSavedValue(initialStoryDraft(stage), (value, expected) => saveStoryDraft(stage.tripId, stage.id, value, expected))
  const draft = autosave.value, dirty = autosave.dirty
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState<'save' | 'generate' | null>(null)
  const [consent, setConsent] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const availablePoints = stagePoints(stage, points)
  const prompt = buildPolarstepsPrompt(stage, points, draft, accommodations, profile)
  const stats = storyStats(draft.generatedText ?? '', draft.tone)

  function change(patch: Partial<PolarstepsDraft>) {
    autosave.change({ ...draft, ...patch })
    setMessage('')
  }
  async function copy(text: string, label: string) {
    try {
      await copyToClipboard(text)
      setMessage(`${label} kopiert.`)
    } catch (error) {
      setMessage(`Kopieren fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}. Bei gesperrtem Zugriff bitte manuell kopieren.`)
    }
  }
  async function save() {
    setBusy('save')
    setMessage('')
    try {
      await autosave.flush()
      setMessage('Story-Entwurf auf diesem Gerät gespeichert.')
    } catch (error) {
      setMessage(`Speichern fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setBusy(null)
    }
  }
  async function generate() {
    if (!online || !consent || !apiKey) {
      setMessage('Für den Direktabruf sind Internet, ein eigener API-Key und deine Zustimmung erforderlich.')
      return
    }
    const controller = new AbortController()
    request.current = controller
    setBusy('generate')
    setMessage('')
    try {
      const result = await generateGeminiStory(prompt, apiKey, controller.signal)
      if (controller.signal.aborted) return
      autosave.change({ ...draft, generatedTitle: result.title, generatedText: result.text })
      setMessage('KI-Text eingesetzt. Bitte prüfen; der Entwurf wird automatisch lokal gespeichert.')
    } catch (error) {
      if (!controller.signal.aborted) setMessage(`KI-Abruf fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      if (!controller.signal.aborted) setBusy(null)
    }
  }
  return (
    <>
      <div className="story-layout">
        <section className="panel">
          <div className="section-title"><div><span className="eyebrow">DAS MATERIAL FÜR DEINE GESCHICHTE</span><h2>{stage.title}</h2></div></div>
          <fieldset disabled={busy !== null} className="story-fields">
            <fieldset className="story-point-list"><legend>Welche Stopps sollen im Artikel vorkommen?</legend>{availablePoints.map((point, index) => <label key={`${point.id}-${index}`}><input type="checkbox" checked={draft.selectedPointIds.includes(point.id)} onChange={(event) => change({ selectedPointIds: event.target.checked ? [...draft.selectedPointIds, point.id] : draft.selectedPointIds.filter((id) => id !== point.id) })} /><span><strong>{point.name}</strong><small>{point.lat}, {point.lon} · {point.stayMinutes} Min.</small><span>{point.description}</span></span></label>)}{!availablePoints.length && <p className="muted text-sm">Keine Routenpunkte zugeordnet. Die Story kann sich auf deine Anekdoten konzentrieren.</p>}</fieldset>
            <label className="story-field" htmlFor="story-anecdotes">1–2 Anekdoten / Erlebnisse<textarea id="story-anecdotes" rows={5} value={draft.anecdotes} onChange={(event) => change({ anecdotes: event.target.value })} placeholder="Was ist wirklich passiert? Der überraschende Kaffeestopp, ein kleiner Umweg …" /></label>
            <div className="story-input-grid">
              <label className="story-field" htmlFor="story-motorcycle">Motorrad (optional)<input id="story-motorcycle" value={draft.motorcycle ?? ''} onChange={(event) => change({ motorcycle: event.target.value })} placeholder="z. B. Reiseenduro" /></label>
              <label className="story-field" htmlFor="story-companions">Mitfahrer (optional)<input id="story-companions" value={draft.companions ?? ''} onChange={(event) => change({ companions: event.target.value })} placeholder="z. B. zu zweit unterwegs" /></label>
            </div>
            <label className="story-field" htmlFor="story-tone">Schreibstil<select id="story-tone" value={draft.tone} onChange={(event) => change({ tone: event.target.value as PolarstepsDraft['tone'] })}>{Object.entries(storyTones).map(([value, tone]) => <option value={value} key={value}>{tone.label}</option>)}</select></label>
          </fieldset>
        </section>
        <section className="panel">
          <div className="section-title"><div><span className="eyebrow">DEIN OFFLINE-WERKZEUG</span><h2>Fertiger KI-Prompt</h2></div><Sparkles size={20} aria-hidden="true" /></div>
          <label className="sr-only" htmlFor="story-prompt">Live-Prompt</label><textarea id="story-prompt" className="prompt-preview" readOnly rows={19} value={prompt} />
          <button className="button secondary" onClick={() => { void copy(prompt, 'Prompt') }}><Copy size={17} aria-hidden="true" />Prompt kopieren</button>
          {apiKey && <div className="story-ai">
            <label className="story-consent"><input type="checkbox" checked={consent} disabled={busy !== null} onChange={(event) => setConsent(event.target.checked)} /><span>Ich möchte den sichtbaren Prompt             mit Tour-Profil (Fahrer / Motorräder), ausgewählten GPS-Orten, Anekdoten, Unterwegs-Notiz und freiwilligen Angaben an Google Gemini senden. Der Abruf kann Kosten verursachen und ersetzt Titel und Text im Editor.</span></label>
            <button className="button primary" disabled={!online || !consent || busy !== null} onClick={() => { void generate() }}><Sparkles size={17} aria-hidden="true" />{busy === 'generate' ? 'KI schreibt …' : 'Text direkt mit KI generieren'}</button>
            {!online && <p className="feedback">Du bist offline. Prompt, Editor und Speichern bleiben nutzbar.</p>}
          </div>}
          {!apiKey && <p className="page-hint">Prompt in eine KI deiner Wahl einfügen oder unten selbst schreiben. Ein eigener Gemini-Key lässt sich optional in den lokalen Einstellungen hinterlegen.</p>}
        </section>
      </div>
      <section className="panel story-result">
        <div className="section-title"><div><span className="eyebrow">FÜR POLARSTEPS & DEIN FOTOBUCH</span><h2>Deine fertige Geschichte</h2></div><span className="badge">{dirty ? 'Ungespeichert' : draft.updatedAt ? 'Lokal gespeichert' : 'Neuer Entwurf'}</span></div>
        <fieldset disabled={busy !== null} className="story-fields">
          <label className="story-field" htmlFor="story-title">Titel<input id="story-title" value={draft.generatedTitle ?? ''} onChange={(event) => change({ generatedTitle: event.target.value })} placeholder="Ein Titel, der nach Abenteuer klingt" /></label>
          <label className="story-field" htmlFor="story-text">Polarsteps-Text<textarea id="story-text" rows={11} value={draft.generatedText ?? ''} onChange={(event) => change({ generatedText: event.target.value })} placeholder="KI-Ergebnis hier einfügen oder die Geschichte selbst schreiben …" /></label>
        </fieldset>
        <p className="story-counter" role="status">{stats.words} Wörter · ~{stats.readingTime} Min. Lesezeit – {stats.assessment}</p>
        <SpeakButton text={[draft.generatedTitle, draft.generatedText].filter(Boolean).join('\n\n')} label="Polarsteps-Ergebnis" />
        <div className="story-actions"><button className="button primary" disabled={busy !== null} onClick={() => { void save() }}><Save size={17} aria-hidden="true" />{busy === 'save' ? 'Speichert …' : 'Entwurf speichern'}</button><button className="button secondary" disabled={!draft.generatedText?.trim() || busy !== null} onClick={() => { void copy([draft.generatedTitle?.trim(), draft.generatedText?.trim()].filter(Boolean).join('\n\n'), 'Polarsteps-Text') }}><Copy size={17} aria-hidden="true" />Für Polarsteps kopieren</button></div>
        <p className="feedback" role="status">{message}</p>
        <AutoSaveStatus state={autosave.state} onRetry={() => { void autosave.flush().catch(() => {}) }} onDiscard={autosave.discard} />
        <p className="page-hint">Auto-Save nach 800 ms Eingabepause; „Entwurf speichern“ sichert sofort. Bei Speicherfehlern bleiben Eingaben erhalten. Der Fotobuch-Check ist eine Längenempfehlung (180 Wörter/Minute), keine technische Polarsteps-Grenze. KI-Texte vor Veröffentlichung prüfen.</p>
      </section>
      <CoverGenerator stage={stage} points={points.filter((point) => draft.selectedPointIds.includes(point.id))} profile={profile} apiKey={apiKey} online={online} anecdotes={draft.anecdotes} />
    </>
  )
}
