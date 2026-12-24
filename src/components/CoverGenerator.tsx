import { useEffect, useRef, useState } from 'react'
import { buildCoverPrompt, coverFormats, extractVisualKeywords, uniqueVisualKeywords, type CoverAspectRatio } from '../lib/cover'
import { copyToClipboard } from '../lib/clipboard'
import { generateGeminiCover } from '../lib/gemini'
import { fileStem } from '../lib/files'
import type { Routepoint, Stage, TravelerProfile } from '../types/tour'

export function CoverGenerator({ stage, points, profile, apiKey, online, anecdotes }: { stage: Stage; points: Routepoint[]; profile: Readonly<TravelerProfile>; apiKey: string; online: boolean; anecdotes: string }) {
  const [aspectRatio, setAspectRatio] = useState<CoverAspectRatio>('9:16')
  const [consent, setConsent] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  const [image, setImage] = useState<{ url: string; extension: string } | null>(null)
  const request = useRef<AbortController | null>(null), imageUrl = useRef('')
  const [excluded, setExcluded] = useState<string[]>([]), [custom, setCustom] = useState<string[]>([]), [keywordInput, setKeywordInput] = useState('')
  const suggestions = extractVisualKeywords(stage, points, anecdotes)
  const keywords = uniqueVisualKeywords([...suggestions, ...custom])
  const active = keywords.filter((keyword) => !excluded.includes(keyword.toLocaleLowerCase('de-DE')))
  const prompt = buildCoverPrompt(stage, points, profile, aspectRatio, active)
  useEffect(() => () => { request.current?.abort(); if (imageUrl.current) URL.revokeObjectURL(imageUrl.current) }, [])
  async function copy() {
    try { await copyToClipboard(prompt); setMessage('Bild-Prompt kopiert.') } catch (error) { setMessage(`Kopieren fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}. Bitte manuell kopieren.`) }
  }
  async function generate() {
    if (!online || !consent || !apiKey || busy) { setMessage('Internet, eigener API-Key und ausdrückliche Bild-Zustimmung erforderlich.'); return }
    const controller = new AbortController()
    request.current = controller; setBusy(true); setMessage('')
    try {
      const blob = await generateGeminiCover(prompt, apiKey, aspectRatio, controller.signal)
      if (controller.signal.aborted) return
      const url = URL.createObjectURL(blob)
      try {
        const preview = new Image()
        preview.src = url
        await preview.decode()
      } catch (error) {
        URL.revokeObjectURL(url)
        throw new Error('Die empfangenen Bilddaten können nicht dargestellt werden. Die bisherige Vorschau bleibt erhalten.', { cause: error })
      }
      if (controller.signal.aborted) { URL.revokeObjectURL(url); return }
      if (imageUrl.current) URL.revokeObjectURL(imageUrl.current)
      imageUrl.current = url
      setImage({ url, extension: blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png' })
      setMessage('KI-Cover generiert. Bitte Motorräder, Koffer und Landschaft prüfen und das Bild herunterladen.')
    } catch (error) { if (!controller.signal.aborted) setMessage(`Bildgenerierung fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) } finally { if (!controller.signal.aborted) setBusy(false) }
  }
  return <section className="panel cover-generator" aria-label="Cover-Bild (Nano Banana)"><div className="section-title"><h2>Cover-Bild (Nano Banana)</h2></div>
    <p className="page-hint">Verwendet die oben ausgewählten Highlights und das gespeicherte Tour-Profil. Der Bild-Prompt funktioniert ohne Key und ohne Internet.</p>
    <fieldset className="keyword-selection" disabled={busy}><legend>Visuelle Stichpunkte · an-/abwählen</legend><p className="page-hint">Bis zu acht lokale Vorschläge aus gewählten Zielen, Etappennotizen und deinen aktuellen Anekdoten. Kurzes Material ergibt weniger Vorschläge; fehlende Motive werden nicht erfunden. Die Auswahl wird beim Ansichtswechsel zurückgesetzt.</p>
      <div className="keyword-chips">{keywords.map((keyword) => <button type="button" className={`button small ${active.includes(keyword) ? 'primary' : 'secondary'}`} key={keyword.toLocaleLowerCase('de-DE')} aria-pressed={active.includes(keyword)} onClick={() => {
        const key = keyword.toLocaleLowerCase('de-DE')
        setExcluded((current) => current.includes(key) ? current.filter((value) => value !== key) : [...current, key])
      }}>{keyword}</button>)}</div>
      <label className="story-field">Eigener visueller Stichpunkt<input maxLength={80} value={keywordInput} onChange={(event) => setKeywordInput(event.target.value)} /></label><button type="button" className="button secondary" disabled={!keywordInput.trim()} onClick={() => {
        const word = keywordInput.trim().replace(/\s+/g, ' ')
        setCustom((current) => uniqueVisualKeywords([...current, word])); setExcluded((current) => current.filter((value) => value !== word.toLocaleLowerCase('de-DE'))); setKeywordInput('')
      }}>Stichpunkt ergänzen</button>
    </fieldset>
    <label className="story-field">Bildformat<select disabled={busy} value={aspectRatio} onChange={(event) => {
      const value = event.target.value
      if (value === '9:16' || value === '16:9' || value === '4:3' || value === '1:1') setAspectRatio(value)
    }}>{Object.entries(coverFormats).map(([ratio, label]) => <option value={ratio} key={ratio}>{label}</option>)}</select></label>
    <label className="story-field">Bild-Prompt<textarea readOnly rows={12} value={prompt} /></label>
    <button className="button secondary" onClick={() => { void copy() }}>Bild-Prompt kopieren</button>
    <p className="notice">Direkte API-Bildgenerierung bei Google erfordert aktiviertes Google Cloud Billing. Richtwert ca. 3–4 Cent pro 1K-Bild, zuzüglich möglicher Eingabekosten; Preis, Wechselkurs und Steuern können abweichen. Keine Kostengarantie.</p>
    {apiKey ? <><label className="story-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} /><span>Ich möchte den sichtbaren Bild-Prompt mit Fahrer-/Motorradprofil und aktiven Stichpunkten (gegebenenfalls GPS-Orten) kostenpflichtig an Google senden. Eine bestehende Vorschau wird bei Erfolg ersetzt.</span></label>
      <button className="button primary" disabled={!online || !consent || busy} onClick={() => { void generate() }}>{busy ? 'Bild wird generiert …' : 'Bild direkt generieren'}</button>{!online && <p className="feedback">Du bist offline. Bild-Prompt und Kopieren bleiben verfügbar.</p>}
    </> : <p className="page-hint">Optional einen eigenen Gemini-Key in den lokalen Einstellungen unten hinterlegen, um direkt ein Bild zu generieren.</p>}
    {image && <figure className="cover-preview"><img src={image.url} alt={`KI-Visualisierung der Etappe: ${stage.title}`} onError={() => setMessage('Das empfangene Bild kann nicht dargestellt werden. Bitte erneut generieren; es wurde nichts dauerhaft gespeichert.')} /><figcaption>Letzter erfolgreicher Abruf; bei Änderungen am Prompt neu generieren. KI-Visualisierung, kein Reisefoto.</figcaption><a className="button secondary" href={image.url} download={`motoroadbook-${fileStem(stage.title)}-cover.${image.extension}`}>Cover herunterladen</a></figure>}
    <p className="feedback" role="status">{message}</p><p className="page-hint">Die Vorschau liegt nur vorübergehend im Arbeitsspeicher, nicht im JSON-Backup. Vor Etappen-/Ansichtswechsel herunterladen. Kein automatischer KI-Abruf.</p>
  </section>
}
