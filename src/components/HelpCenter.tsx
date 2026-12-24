import { useEffect, useRef, useState } from 'react'
import { buildHelpContext, helpSections } from '../lib/help'
import { copyToClipboard } from '../lib/clipboard'
import { readApiKey } from '../lib/settings'
import { generateGeminiHelp } from '../lib/gemini'

export default function HelpCenter({ online }: { online: boolean }) {
  const [question, setQuestion] = useState(''), [answer, setAnswer] = useState(''), [message, setMessage] = useState('')
  const [settings] = useState(readApiKey)
  const [consent, setConsent] = useState(false), [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const prompt = question.trim() ? buildHelpContext(question) : ''
  async function copy() {
    try { await copyToClipboard(buildHelpContext(question)); setMessage('Hilfe-Kontext + Frage kopiert.') } catch (error) { setMessage(`Kopieren fehlgeschlagen: ${String(error)}`) }
  }
  async function generate() {
    if (!online || !settings.key || !consent || busy) { setMessage('Internet, eigener Key und Zustimmung erforderlich.'); return }
    const controller = new AbortController(); request.current = controller; setBusy(true); setMessage('')
    try {
      const result = await generateGeminiHelp(buildHelpContext(question), settings.key, controller.signal)
      if (!controller.signal.aborted) { setAnswer(result); setMessage('KI-Hilfe geladen. Hinweise mit der sichtbaren App vergleichen.') }
    } catch (error) { if (!controller.signal.aborted) setMessage(`Hilfe-Abruf fehlgeschlagen: ${String(error)}`) } finally { if (!controller.signal.aborted) setBusy(false) }
  }
  return <div className="space-y-5"><section className="panel"><h2>Hilfe-Center</h2><p>Diese Anleitungen bleiben offline verfügbar. Du brauchst weder Konto noch KI-Key.</p>{helpSections.map((section) => <details className="help-topic" key={section.title}><summary>{section.title}</summary><p>{section.text}</p></details>)}</section>
    <section className="panel"><h2>Deine Frage an die KI zur App-Bedienung</h2><label className="story-field">Bedienungsfrage<textarea rows={4} disabled={busy} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Wie bekomme ich mein Roadbook vom Laptop aufs iPhone?" /></label><p className="page-hint">Nur FAQ und deine Frage gehen in den Prompt, keine automatischen Tour-, GPS- oder Notfalldaten. Keine Zugangsdaten / vertraulichen Angaben eingeben.</p><label className="story-field">Hilfe-Kontext + Frage<textarea readOnly rows={8} value={prompt} /></label><button className="button secondary" disabled={!prompt} onClick={() => { void copy() }}>Hilfe-Kontext + Frage kopieren</button>
      {settings.message && <p className="notice error" role="alert">{settings.message}</p>}
      {settings.key ? <><label className="story-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} /><span>FAQ-Kontext und meine Frage an Google Gemini senden. Mögliche Kosten und Google-Datenverarbeitung gelten.</span></label><button className="button primary" disabled={!online || !consent || !prompt || busy} onClick={() => { void generate() }}>{busy ? 'Hilfe wird geladen …' : 'Bedienungsfrage direkt mit Gemini beantworten'}</button></> : <p className="page-hint">Optional eigenen Gemini-Key unter Polarsteps-Story hinterlegen. Kopieren funktioniert ohne Key und offline.</p>}
      {answer && <label className="story-field">Letzte KI-Hilfe<textarea readOnly rows={12} value={answer} /></label>}<p className="feedback" role="status">{message}</p>
    </section></div>
}
