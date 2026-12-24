import { useEffect, useRef, useState } from 'react'
import type { CountryInfo } from '../types/tour'
import { buildRegulationsPrompt, countryCheckLinks, type RegulationsResult } from '../lib/regulations'
import { readApiKey } from '../lib/settings'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { generateGeminiRegulations } from '../lib/gemini'
import { copyToClipboard } from '../lib/clipboard'
import { saveCountryResearch } from '../db/regulations'

export default function RegulationsCheck({ country }: { country: CountryInfo }) {
  const [settings] = useState(readApiKey), online = useOnlineStatus()
  const [consent, setConsent] = useState(false), [busy, setBusy] = useState(false), [saving, setSaving] = useState(false)
  const [result, setResult] = useState<RegulationsResult | null>(null), [saved, setSaved] = useState(false), [message, setMessage] = useState('')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const prompt = buildRegulationsPrompt(country)
  async function generate() {
    if (!online || !settings.key || !consent || busy) { setMessage('Internet, Key und ausdrückliche Websuche-Zustimmung erforderlich.'); return }
    const controller = new AbortController(); request.current = controller; setBusy(true); setMessage('')
    try {
      const checked = await generateGeminiRegulations(prompt, settings.key, controller.signal)
      if (!controller.signal.aborted) { setResult(checked); setSaved(false); setMessage('Webprüfung mit Quellen geladen. Originalquellen und Gültigkeit vor der Reise kontrollieren.') }
    } catch (error) { if (!controller.signal.aborted) setMessage(`Webprüfung fehlgeschlagen: ${String(error)}. Eine ältere erfolgreiche Antwort bleibt unverändert.`) } finally { if (!controller.signal.aborted) setBusy(false) }
  }
  return <section className="regulations-check" aria-label={`Vorschriften-Check ${country.country}`}>
    <p className="notice">Keine automatische Recherche und keine verbindliche Rechtsberatung. Direktlinks benötigen Internet. Für die individuelle Route und Motorradklasse die Originalquellen prüfen.</p>
    <div className="keyword-chips">{countryCheckLinks(country).map((link) => <a className="button secondary small" href={link.url} key={link.url} target="_blank" rel="noopener noreferrer">{link.title}</a>)}</div>
    <label className="story-field">Prüf-Prompt<textarea readOnly rows={8} value={prompt} /></label><button className="button secondary" onClick={() => { void copyToClipboard(prompt).then(() => setMessage('Prüf-Prompt kopiert.')).catch((error: unknown) => setMessage(`Kopieren fehlgeschlagen: ${String(error)}`)) }}>Prüf-Prompt kopieren</button>
    {settings.message && <p className="notice error" role="alert">{settings.message}</p>}
    {settings.key ? <><label className="story-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} /><span>Den sichtbaren Länder-/Motorrad-Prüf-Prompt an Google Gemini senden und Google Search aktivieren. Keine eigenen Ländernotizen werden übertragen. KI und einzelne Suchanfragen können Kosten verursachen; Google-Datenverarbeitung gilt.</span></label><button className="button primary" disabled={!online || !consent || busy} onClick={() => { void generate() }}>{busy ? 'Aktuelle Quellen werden geprüft …' : 'Mit Gemini & Google Search prüfen'}</button></> : <p className="page-hint">Optionaler Direktabruf nach Gemini-Key-Einrichtung unter Polarsteps-Story. Prompt und Quellenlinks bleiben auch ohne Key verfügbar.</p>}
    {result && <div className="weather-summary"><h3>Letzte erfolgreiche KI-Webprüfung</h3><p>Abrufdatum: {new Date(result.checkedAt).toLocaleString('de-DE')}. Abrufdatum ist nicht automatisch der Gültigkeitsstand einer Vorschrift.</p><label className="story-field">Hinweise aus der Webprüfung<textarea readOnly rows={12} value={result.text} /></label><h4>Quellen aus der Google-Suche</h4><ul>{result.sources.map((source) => <li key={source.url}><a className="external-link" target="_blank" rel="noopener noreferrer" href={source.url}>{source.title}</a></li>)}</ul>
      {result.searchSuggestions && <iframe title={`Google-Suchvorschläge ${country.country}`} className="search-suggestions" sandbox="allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src https://www.gstatic.com data:; base-uri 'none'; form-action 'none';">${result.searchSuggestions}`} />}
      <button className="button secondary" disabled={saving || saved} onClick={() => {
        setSaving(true); setMessage('')
        void saveCountryResearch(country, result).then(() => { setSaved(true); setMessage('Webprüfung an die Ländernotizen angehängt. Vorhandene Notizen blieben erhalten.') }).catch((error: unknown) => setMessage(`Speichern fehlgeschlagen: ${String(error)}`)).finally(() => setSaving(false))
      }}>{saved ? 'In Ländernotizen gespeichert' : saving ? 'Wird gespeichert …' : 'Prüfung in Ländernotizen speichern'}</button>
    </div>}<p className="feedback" role="status">{message}</p>
  </section>
}
