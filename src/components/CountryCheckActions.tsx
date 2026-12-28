import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { CountryInfo } from '../types/tour'
import { buildRegulationsPrompt } from '../lib/regulations'
import { parseCountryCheckJson, type CountryCheckResult } from '../lib/countryCheck'
import { generateGeminiCountryCheck } from '../lib/gemini'
import { copyToClipboard } from '../lib/clipboard'
import { saveCountryCheckText, saveManualCountryInfo, countryCheckNotes } from '../db/regulations'
import { Dialog } from './Dialog'

const editableFields = [
  ['tollMotorcycle', 'Motorrad-Maut & Vignette'],
  ['tollCostEstimate', 'Maut-Kostenschätzung'],
  ['tollsAndVignette', 'Weitere Mautnotiz'],
  ['roamingWarning', 'Roaming-Warnung'],
  ['roamingAndMobile', 'Roaming & Mobilfunk'],
  ['greenCardNote', 'Grüne Karte / Versicherungsnachweis'],
  ['entryAndDocuments', 'Einreise & Dokumente'],
  ['insuranceAndAdac', 'Versicherung & ADAC'],
  ['creditCardAndCash', 'Kreditkarte & Bargeld'],
  ['notes', 'Notizen'],
] as const

type EditableField = typeof editableFields[number][0]
type ManualForm = Record<EditableField, string> & { greenCardRequired: string }

function initialForm(country: CountryInfo): ManualForm {
  return {
    tollMotorcycle: country.tollMotorcycle,
    tollCostEstimate: country.tollCostEstimate,
    tollsAndVignette: country.tollsAndVignette,
    roamingWarning: country.roamingWarning,
    roamingAndMobile: country.roamingAndMobile,
    greenCardNote: country.greenCardNote,
    entryAndDocuments: country.entryAndDocuments,
    insuranceAndAdac: country.insuranceAndAdac,
    creditCardAndCash: country.creditCardAndCash ?? '',
    notes: country.notes,
    greenCardRequired: country.greenCardRequired === undefined ? 'unknown' : String(country.greenCardRequired),
  }
}

export function CountryCheckProposal({ country, result, onApply, busy = false }: {
  country: CountryInfo; result: CountryCheckResult; onApply: () => void; busy?: boolean
}) {
  const proposedNotes = countryCheckNotes(country.notes, result)
  const rows: [string, string, string][] = [
    ['Motorrad-Maut & Vignette', country.tollMotorcycle, result.tollMotorcycle],
    ['Bisherige / eigene Mautnotiz · unverändert', country.tollsAndVignette, country.tollsAndVignette],
    ['Maut-Kostenschätzung', country.tollCostEstimate, result.tollCostEstimate],
    ['Roaming-Warnung · unverändert', country.roamingWarning, country.roamingWarning],
    ['Roaming & Mobilfunk', country.roamingAndMobile, result.roamingAndMobile],
    ['Einreise & Dokumente', country.entryAndDocuments, result.entryAndDocuments],
    ['Versicherung & ADAC', country.insuranceAndAdac, result.insuranceAndAdac],
    ['Kreditkarte & Bargeld', country.creditCardAndCash ?? '', result.creditCardAndCash],
    ['Ländernotizen', country.notes, proposedNotes],
  ]
  return <section className="country-check-preview" aria-label={`Vorher-Nachher-Vorschau ${country.country}`}>
    <h3>Vorher / Nachher · geprüft am {new Date(result.checkedAt).toLocaleDateString('de-DE')}</h3>
    <div className="country-grid">{rows.map(([label, oldValue, newValue]) => <div key={label}>
      <h4>{label}</h4><p><strong>Alt</strong><br />{oldValue || '—'}</p><p><strong>Neu</strong><br />{newValue || '—'}</p>
    </div>)}
      <div><h4>Grüne Karte · unverändert</h4><p>{country.greenCardRequired === true ? 'Einplanen' : country.greenCardRequired === false ? 'Sonderregel' : 'Noch ungeklärt'} · {country.greenCardNote}</p></div>
    </div>
    <h4>Quellen</h4><ul>{result.sources.map((source) => <li key={source.url}><a className="external-link" target="_blank" rel="noopener noreferrer" href={source.url}>{source.title}</a></li>)}</ul>
    <button type="button" className="button primary" disabled={busy} onClick={onApply}>{busy ? 'Wird übernommen …' : 'Vorschlag übernehmen'}</button>
  </section>
}

export function CountryCheckActions({ country, apiKey, canDirect, batchResult, batchError, onApply }: {
  country: CountryInfo
  apiKey: string
  canDirect: boolean
  batchResult?: CountryCheckResult
  batchError?: string
  onApply: (country: CountryInfo, result: CountryCheckResult) => Promise<void>
}) {
  const [editing, setEditing] = useState(false), [form, setForm] = useState(() => initialForm(country))
  const [editBusy, setEditBusy] = useState(false), [editError, setEditError] = useState('')
  const [inputOpen, setInputOpen] = useState(false), [input, setInput] = useState('')
  const [inputError, setInputError] = useState(''), [inputBusy, setInputBusy] = useState(false)
  const [checking, setChecking] = useState(false), [proposal, setProposal] = useState<CountryCheckResult | null>(null)
  const [message, setMessage] = useState(''), [applying, setApplying] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const prompt = buildRegulationsPrompt(country)
  const displayedProposal = proposal ?? batchResult

  async function checkDirect() {
    if (!apiKey || !canDirect || checking) { setMessage('Internet, eigener API-Key und ausdrückliche Zustimmung erforderlich.'); return }
    const controller = new AbortController()
    request.current = controller
    setChecking(true); setMessage('')
    try {
      const result = await generateGeminiCountryCheck(prompt, country.country, apiKey, controller.signal)
      if (!controller.signal.aborted) { setProposal(result); setMessage('2-Schritt-Webprüfung bereit. Alle Änderungen vor dem Übernehmen kontrollieren.') }
    } catch (error) {
      if (!controller.signal.aborted) setMessage(`Webprüfung fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}. Der gespeicherte Länderstand bleibt unverändert.`)
    } finally { if (!controller.signal.aborted) setChecking(false) }
  }

  async function apply(result: CountryCheckResult) {
    setApplying(true); setMessage('')
    try { await onApply(country, result); setProposal(null); setInputOpen(false); setInput(''); setMessage('Länderinfos mit Prüfdatum und Quellen gespeichert. Rückgängig ist in dieser Sitzung möglich.') }
    catch (error) { setMessage(`Übernahme fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) }
    finally { setApplying(false) }
  }

  async function saveManual(event: FormEvent) {
    event.preventDefault(); setEditBusy(true); setEditError('')
    try {
      const { greenCardRequired, ...values } = form
      const changes: Partial<CountryInfo> = values
      if (greenCardRequired !== 'unknown') changes.greenCardRequired = greenCardRequired === 'true'
      await saveManualCountryInfo(country, changes, undefined, greenCardRequired === 'unknown' ? ['greenCardRequired'] : [])
      setEditing(false)
    } catch (error) { setEditError(error instanceof Error ? error.message : String(error)) } finally { setEditBusy(false) }
  }

  async function savePasted() {
    setInputBusy(true); setInputError('')
    try {
      const trimmed = input.trim()
      if (!trimmed) throw new Error('Bitte ein Länderprüfergebnis einfügen.')
      if (trimmed.startsWith('{')) {
        const parsed = parseCountryCheckJson(JSON.parse(trimmed))
        setProposal(parsed); setInputOpen(false)
      } else {
        await saveCountryCheckText(country, trimmed)
        setInput(''); setInputOpen(false); setMessage('Fließtext als ungeprüfte Notiz gespeichert. Es wurden keine Felder automatisch geändert.')
      }
    } catch (error) { setInputError(error instanceof Error ? error.message : String(error)) } finally { setInputBusy(false) }
  }

  return <div className="country-check-actions">
    <div className="point-actions">
      <button type="button" className="button secondary" onClick={() => { setForm(initialForm(country)); setEditing(true) }}>Land bearbeiten</button>
      <button type="button" className="button secondary" onClick={() => { setInputOpen(!inputOpen); setInputError('') }}>KI-Prüfergebnis einfügen</button>
      {apiKey && <button type="button" className="button primary" disabled={!canDirect || checking} onClick={() => { void checkDirect() }}>{checking ? 'Websuche + Strukturierung laufen …' : 'Mit Gemini & Google Search prüfen'}</button>}
    </div>
    {!apiKey && <p className="page-hint">Direktabruf optional: Gemini-Key unter Polarsteps-Story → Lokale Einstellungen hinterlegen. Prompt kopieren und JSON/Text einfügen funktioniert ohne Key.</p>}
    <details><summary>Strukturierten Prüf-Prompt kopieren</summary><p>Der Prompt enthält keine eigenen Ländernotizen. Er kann ohne API-Key in Gemini mit Websuche genutzt werden.</p><textarea className="story-field" readOnly rows={8} value={prompt} /><button type="button" className="button secondary small" onClick={() => { void copyToClipboard(prompt).then(() => setMessage('Prüf-Prompt kopiert.')).catch((error: unknown) => setMessage(`Kopieren fehlgeschlagen: ${String(error)}`)) }}>Prüf-Prompt kopieren</button></details>
    {inputOpen && <section className="country-check-input"><label className="story-field">JSON-Block oder normaler Fließtext<textarea rows={8} value={input} onChange={(event) => { setInput(event.target.value); setInputError('') }} placeholder='{"format":"motoroadbook-country-check", ...}' /></label><p className="page-hint">Gültiges Länder-JSON zeigt zuerst eine Alt/Neu-Vorschau. Fließtext wird nur als ungeprüfte Notiz gespeichert; keine Kachel wird stillschweigend überschrieben.</p><button type="button" className="button secondary" disabled={inputBusy} onClick={() => { void savePasted() }}>{inputBusy ? 'Wird geprüft …' : 'Einfügen und Vorschau / speichern'}</button>{inputError && <p className="notice error" role="alert">{inputError}</p>}</section>}
    {displayedProposal && <CountryCheckProposal country={country} result={displayedProposal} busy={applying} onApply={() => { void apply(displayedProposal) }} />}
    {batchError && <p className="notice error" role="alert">{batchError}</p>}
    {country.countryCheck && <p className="page-hint">Letzte übernommene Prüfung: {new Date(country.countryCheck.checkedAt).toLocaleString('de-DE')} · {country.countryCheck.sources.length} Quellenlink(s). Abrufdatum ist kein Gültigkeitsnachweis.</p>}
    {message && <p className="feedback" role="status">{message}</p>}
    {editing && <Dialog title={`${country.country} manuell bearbeiten`} onClose={() => setEditing(false)} busy={editBusy} wide>
      <form className="story-fields" onSubmit={(event) => { void saveManual(event) }}>
        {editableFields.map(([key, label]) => <label className="story-field" key={key}>{label}<textarea rows={key === 'notes' ? 5 : 3} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></label>)}
        <label className="story-field">Grüne Karte erforderlich<select value={form.greenCardRequired} onChange={(event) => setForm({ ...form, greenCardRequired: event.target.value })}><option value="unknown">Ungeklärt</option><option value="true">Ja</option><option value="false">Nein / Sonderregel</option></select></label>
        {editError && <p className="notice error" role="alert">{editError}</p>}
        <div className="dialog-actions"><button type="button" className="button secondary" disabled={editBusy} onClick={() => setEditing(false)}>Abbrechen</button><button type="submit" className="button primary" disabled={editBusy}>{editBusy ? 'Speichert …' : 'Landinfos speichern'}</button></div>
      </form>
    </Dialog>}
  </div>
}
