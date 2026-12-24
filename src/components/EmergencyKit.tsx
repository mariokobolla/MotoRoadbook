import { useEffect, useRef, useState } from 'react'
import type { Accommodation, CountryInfo, Routepoint, Stage, Trip } from '../types/tour'
import type { GuardianPosition } from '../lib/tourGuardian'
import { buildEvacuationPrompt, evacuationTriggers } from '../lib/emergency'
import { compassDirections, fetchEscapeWeather, parseCoordinates, rankEscapeWeather, stageWeatherLocation, type CompassDirection, type EscapeWeatherCache } from '../lib/weather'
import { copyToClipboard } from '../lib/clipboard'
import { readApiKey } from '../lib/settings'
import { generateGeminiEmergency } from '../lib/gemini'
import { saveEmergencyNotes, saveEscapeWeather } from '../db/weather'
import { defaultTravelerProfile } from '../lib/travelerProfile'
import { mapsCheckUrl } from '../lib/geo'
import { localCalendarDate } from '../lib/booking'
import { IdeaImporter } from './IdeaImporter'
import { WeatherLinks, WeatherValue } from './WeatherLinks'

export default function EmergencyKit({ trip, stages, points, accommodations, countries, selectedId, onSelect, online, gpsPosition }: {
  trip: Trip; stages: Stage[]; points: Routepoint[]; accommodations: Accommodation[]; countries: CountryInfo[];
  selectedId: string; onSelect: (id: string) => void; online: boolean; gpsPosition?: GuardianPosition
}) {
  const stage = stages.find((stage) => stage.id === selectedId) ?? stages[0]
  const stageLocation = stage ? stageWeatherLocation(stage, points, accommodations) : undefined
  const initial = gpsPosition ?? stageLocation ?? trip.escapeWeatherCache?.origin
  const [lat, setLat] = useState(initial ? String(initial.lat) : ''), [lon, setLon] = useState(initial ? String(initial.lon) : '')
  const [originLabel, setOriginLabel] = useState(gpsPosition ? 'Übernommener GPS-Standort beim Öffnen' : stageLocation?.name ?? 'Manuelle Koordinaten / letzter Vergleich')
  const [radiusKm, setRadiusKm] = useState(trip.escapeWeatherCache?.radiusKm ?? 150)
  const [preferred, setPreferred] = useState<CompassDirection | ''>('')
  const [cache, setCache] = useState<EscapeWeatherCache | undefined>(trip.escapeWeatherCache)
  const [trigger, setTrigger] = useState<keyof typeof evacuationTriggers>('storm')
  const [obstacle, setObstacle] = useState(''), [destination, setDestination] = useState('')
  const [startDate, setStartDate] = useState(localCalendarDate)
  const [settings] = useState(readApiKey)
  const [consent, setConsent] = useState(false), [busy, setBusy] = useState<'weather' | 'ai' | null>(null)
  const [message, setMessage] = useState(''), [result, setResult] = useState('')
  const [importing, setImporting] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  let origin: ReturnType<typeof parseCoordinates> | undefined, coordinateError = ''
  try {
    if (!lat.trim() || !lon.trim()) throw new Error('Breiten- und Längengrad eingeben oder einen Ausgangspunkt übernehmen.')
    origin = parseCoordinates({ lat: Number(lat), lon: Number(lon) })
  } catch (error) { coordinateError = error instanceof Error ? error.message : String(error) }
  const matches = !!origin && !!cache && cache.origin.lat === origin.lat && cache.origin.lon === origin.lon && cache.radiusKm === radiusKm
  const ranked = cache ? rankEscapeWeather(cache, preferred || undefined) : []
  const best = matches ? ranked.find((reading) => reading.complete) : undefined
  const prompt = origin && startDate ? buildEvacuationPrompt({
    origin, radiusKm, trigger, obstacle, destination, startDate,
    profile: trip.travelerProfile ?? defaultTravelerProfile, ...(preferred ? { preferred } : {}), ...(matches && cache ? { weather: cache } : {}),
  }) : ''
  async function load() {
    if (!origin || !online || busy) return
    const controller = new AbortController()
    request.current = controller; setBusy('weather'); setMessage('')
    try {
      const forecast = await fetchEscapeWeather(origin, radiusKm, controller.signal)
      if (controller.signal.aborted) return
      await saveEscapeWeather(trip.id, forecast)
      if (!controller.signal.aborted) { setCache(forecast); setMessage('Ein Batch-Abruf abgeschlossen; letzter Vergleich lokal gespeichert.') }
    } catch (error) {
      if (!controller.signal.aborted) setMessage(`Wettervergleich fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}. Der letzte Stand bleibt erhalten.`)
    } finally { if (!controller.signal.aborted) setBusy(null) }
  }
  async function generate() {
    if (!origin || !online || !settings.key || !consent || busy) { setMessage('Gültiger Ausgangspunkt, Internet, Key und ausdrückliche Zustimmung erforderlich.'); return }
    const controller = new AbortController()
    request.current = controller; setBusy('ai'); setMessage('')
    try {
      const value = await generateGeminiEmergency(prompt, settings.key, controller.signal)
      if (!controller.signal.aborted) { setResult(JSON.stringify(value, null, 2)); setMessage('KI-Paket bereit. Es wurde noch nichts importiert. Vorschau und amtliche Informationen prüfen.') }
    } catch (error) {
      if (!controller.signal.aborted) setMessage(`KI-Abruf fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}. Das bisherige Ergebnis bleibt erhalten.`)
    } finally { if (!controller.signal.aborted) setBusy(null) }
  }
  function applyLocation(location: { lat: number; lon: number }, label: string) {
    setLat(String(location.lat)); setLon(String(location.lon)); setOriginLabel(label); setConsent(false)
  }
  return <div className="emergency-kit space-y-5">
    <div className="notice"><strong>Bei akuter Gefahr: geschützten Ort aufsuchen, örtliche Rettung / Behörden verständigen (EU: 112).</strong> Dieser Koffer ist eine Planungshilfe, keine Notrufverbindung, keine amtliche Evakuierung und keine Freigabe zur Weiterfahrt. Hochwasser oder gesperrte Straßen niemals durchfahren.</div>
    <section className="panel" aria-label="8-Richtungen-Wetter"><h2>A · Wo ist es trockener?</h2>
      <p>Vergleicht Modellprognosen an acht Luftlinien-Zielpunkten, nicht das Wetter auf der Strecke. Zielpunkte können im Meer oder unzugänglichen Gelände liegen. Keine Straßen-, Fähr- oder Grenzprüfung.</p>
      <fieldset className="story-fields" disabled={busy !== null}><legend>Ausgangspunkt & Wetter-Radius</legend>
        <label className="story-field">Etappe als Ausgangspunkt<select value={stage?.id ?? ''} disabled={!stages.length} onChange={(event) => {
          onSelect(event.target.value)
          const selected = stages.find((stage) => stage.id === event.target.value)
          const location = selected ? stageWeatherLocation(selected, points, accommodations) : undefined
          if (location) applyLocation(location, location.name)
          else { setLat(''); setLon(''); setOriginLabel('Etappe ohne Zielkoordinaten') }
        }}>{stages.map((stage) => <option value={stage.id} key={stage.id}>Tag {stage.dayNumber}: {stage.title}</option>)}</select></label>
        <div className="point-actions"><button className="button secondary" disabled={!gpsPosition} onClick={() => { if (gpsPosition) applyLocation(gpsPosition, `GPS übernommen: ${new Date(gpsPosition.timestamp).toLocaleTimeString('de-DE')} · Genauigkeit ±${Math.round(gpsPosition.accuracyMeters)} m`) }}>GPS-Standort übernehmen</button><button className="button secondary" disabled={!stageLocation} onClick={() => { if (stageLocation) applyLocation(stageLocation, stageLocation.name) }}>Etappenziel übernehmen</button></div>
        <p className="page-hint">{originLabel}. GPS wird nur aus dem aktiven Tour-Wächter übernommen; ein übernommener Standort bewegt sich hier nicht automatisch mit.</p>
        <div className="story-input-grid"><label className="story-field">Ausgangspunkt Breitengrad<input type="number" step="any" min="-90" max="90" value={lat} onChange={(event) => { setLat(event.target.value); setOriginLabel('Manuell eingegeben') }} /></label><label className="story-field">Ausgangspunkt Längengrad<input type="number" step="any" min="-180" max="180" value={lon} onChange={(event) => { setLon(event.target.value); setOriginLabel('Manuell eingegeben') }} /></label>
          <label className="story-field">Wetter-Radius<select value={radiusKm} onChange={(event) => setRadiusKm(Number(event.target.value))}><option value={150}>150 km Luftlinie</option><option value={300}>300 km Luftlinie</option>{radiusKm !== 150 && radiusKm !== 300 && <option value={radiusKm}>{radiusKm} km (Backup)</option>}</select></label>
          <label className="story-field">Bevorzugte Heimat-/Fluchtrichtung<select value={preferred} onChange={(event) => { const value = compassDirections.find((direction) => direction === event.target.value); setPreferred(value ?? '') }}><option value="">Keine</option>{compassDirections.map((direction) => <option key={direction}>{direction}</option>)}</select></label></div>
        {coordinateError && <p className="notice error" role="alert">{coordinateError}</p>}
        <p className="page-hint">Nur der nächste Button sendet die acht berechneten Koordinaten und deine IP-Adresse an Open-Meteo. Letzter Ausgangspunkt, Radius und Prognosen werden lokal und im JSON-Backup gespeichert, keine GPS-Historie.</p>
        <button className="button primary" disabled={!origin || !online} onClick={() => { void load() }}>{busy === 'weather' ? 'Richtungen werden verglichen …' : '48-h-Wetter für 8 Richtungen laden'}</button>
      </fieldset>
      {!online && <p className="notice">Offline: letzter gespeicherter Vergleich, Prompt und Notfallkarte bleiben verfügbar.</p>}
      {cache && <section className="weather-summary" aria-label="Letzter Wettervergleich"><h3>Letzter gespeicherter Vergleich</h3><p>Abruf {new Date(cache.fetchedAt).toLocaleString('de-DE')} · Ausgangspunkt {cache.origin.lat}, {cache.origin.lon} · Radius {cache.radiusKm} km</p><p>48-h-Fenster (UTC, Stundenraster): {cache.startAt} bis {cache.endAt}. Open-Meteo-Modellprognose, keine Messung. Ältere Prognosen können überholt sein.</p>
        {!matches && <><p className="notice error">Ausgangspunkt / Radius geändert: Dieser archivierte Vergleich wird nicht für den aktuellen Prompt oder eine beste Richtung verwendet.</p><button className="button secondary" disabled={busy !== null} onClick={() => { applyLocation(cache.origin, 'Ausgangspunkt des letzten Wettervergleichs'); setRadiusKm(cache.radiusKm) }}>Ausgangspunkt des letzten Vergleichs übernehmen</button></>}
        {best ? <p className="notice"><strong>Relativ günstigste Wetter-Richtung: {best.point.direction}</strong> · <WeatherValue value={best.rainMm} unit="mm Niederschlag" /> · <WeatherValue value={best.gustKmh} unit="km/h max. Böen" />. Keine sichere Flucht- oder Fahrtrichtung!</p> : matches && <p className="notice error">Kein vollständiger 48-h-Datensatz verfügbar. Keine beste Richtung bestimmbar.</p>}
        {best && (best.gustKmh! >= 60 || best.rainMm! >= 30 || best.minC! <= 0) && <p className="notice error" role="alert">Auch die relativ günstigste Richtung zeigt starken Wind, hohe Niederschläge oder Frost. Keine Entwarnung; Schutz und amtliche Warnungen haben Vorrang.</p>}
        <p className="page-hint">Transparentes relatives Ranking: 10 × Niederschlag (mm) + Böen (km/h) + 8 × Temperaturdefizit unter 5 °C. Kleinere Werte zuerst; Wunschrichtung nur bei Gleichstand. Unvollständige Reihen kommen zuletzt. Keine medizinischen oder sicherheitstechnischen Grenzwerte.</p>
        <div className="table-scroll"><table><thead><tr><th>Rang / Richtung</th><th>Niederschlag 48 h</th><th>Max. Böen</th><th>Temperatur</th><th>Zielpunkt</th></tr></thead><tbody>{ranked.map((reading, index) => <tr key={reading.point.direction}><td>{reading.complete ? `${index + 1}.` : 'Unvollständig'} {reading.point.direction}</td><td><WeatherValue value={reading.rainMm} unit="mm" /></td><td><WeatherValue value={reading.gustKmh} unit="km/h" /></td><td><WeatherValue value={reading.minC} unit="°C" /> bis <WeatherValue value={reading.maxC} unit="°C" /></td><td><a className="external-link" target="_blank" rel="noopener noreferrer" href={mapsCheckUrl(reading.point)}>Maps-Check {reading.point.direction}</a></td></tr>)}</tbody></table></div>
        <p className="page-hint">Daten: <a className="external-link" href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a> · CC BY 4.0.</p>
      </section>}
      {origin && <WeatherLinks location={origin} name={originLabel} />}
    </section>
    <section className="panel" aria-label="Evakuierungs-Assistent"><h2>B · Evakuierungs- & Umleitungs-Assistent</h2>
      <fieldset className="story-fields" disabled={busy !== null}><legend>Vorbereitung des prüfbaren Umplanungs-Prompts</legend>
        <label className="story-field">Auslöser<select value={trigger} onChange={(event) => { const value = event.target.value; if (value === 'storm' || value === 'flood' || value === 'home') setTrigger(value) }}>{Object.entries(evacuationTriggers).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
        <label className="story-field">Wunsch-Startdatum<input type="date" required value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
        {!startDate && <p className="notice error" role="alert">Startdatum für den Umplanungsvorschlag eingeben.</p>}
        <label className="story-field">Hindernis / Region<textarea rows={3} value={obstacle} onChange={(event) => setObstacle(event.target.value)} placeholder="z. B. Unwetter an der Westküste Portugals; behördlich gemeldete Sperrung …" /></label>
        <label className="story-field">Wunschziel<input value={destination} onChange={(event) => setDestination(event.target.value)} placeholder="z. B. Heimat / trockenes Inland; bei Gefahr vor Ort Schutz suchen" /></label>
        <label className="story-field">Evakuierungs-Prompt<textarea readOnly rows={12} value={prompt} /></label>
        <button className="button secondary" disabled={!prompt} onClick={() => { void copyToClipboard(prompt).then(() => setMessage('Evakuierungs-Prompt kopiert.')).catch((error: unknown) => setMessage(`Kopieren fehlgeschlagen: ${String(error)}. Bitte manuell kopieren.`)) }}>Evakuierungs-Prompt kopieren</button>
        {settings.message && <p className="notice error" role="alert">{settings.message}</p>}
        {settings.key ? <><label className="story-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>Den sichtbaren Prompt mit Standort, Wettervergleich, Bikes und meinen Freitexten an Google Gemini senden. Mögliche Kosten und Google-Datenverarbeitung gelten. Policen-/Notfallnotizen werden nicht übertragen.</span></label><button className="button primary" disabled={!online || !consent || !prompt} onClick={() => { void generate() }}>{busy === 'ai' ? 'Vorschlag wird erstellt …' : 'Notfallplan direkt mit Gemini vorbereiten'}</button></> : <p className="page-hint">Optionaler Direktabruf nach Key-Einrichtung unter Polarsteps-Story. Kein Key nötig für Prompt, Editor oder Import.</p>}
        <label className="story-field">Notfall-JSON-Ergebnis<textarea rows={8} value={result} onChange={(event) => setResult(event.target.value)} placeholder="JSON-Etappenpaket aus Gemini / ChatGPT hier einfügen. Kein vollständiges Backup." /></label>
        <button className="button secondary" onClick={() => setImporting(true)}>Notfall-Paket prüfen & importieren</button>
      </fieldset>
      <p className="page-hint">Es wird niemals automatisch importiert. Die bekannte Ziele-Importvorschau zeigt nun auch zusätzliche Etappen. Bestehende Tage werden nicht ersetzt; Datumsüberschneidungen sind manuell aufzulösen.</p>
    </section>
    <p className="feedback" role="status">{message}</p>
    <section className="panel" aria-label="Offline-Notfallkarte"><h2>C · Offline-Notfallkarte</h2><p>Ungeprüfte Planungsnotizen für die aktiven Reiseländer. Nummern und Deckung vor Abreise offiziell bestätigen. Diese App setzt keinen Notruf ab.</p>
      {!countries.length && <p>Keine Länderinfos vorhanden. Reiseländer in der Reiseverwaltung ergänzen.</p>}
      <div className="emergency-country-grid">{countries.map((country) => <article className="weather-card" key={country.id}><h3>{country.country} ({country.countryCode})</h3><ul>{country.emergencyNumbers.map((entry, index) => <li key={index}><strong>{entry.label}: {entry.number}</strong></li>)}</ul><p>{country.insuranceAndAdac}</p><p>{country.greenCardNote}</p>{country.foreignOfficeUrl && <a className="external-link" href={country.foreignOfficeUrl} target="_blank" rel="noopener noreferrer">Auswärtiges Amt: {country.country}</a>}</article>)}</div>
      <EmergencyNotes key={trip.id} trip={trip} />
    </section>
    {importing && <IdeaImporter emergency tripId={trip.id} initialJson={result} stages={stages} onClose={() => setImporting(false)} onImported={(points) => { setImporting(false); setResult(''); setMessage(`${points.length} Notfall-Ziele und zusätzliche Etappen atomar angehängt. Bestehende Planung blieb erhalten. Im Etappen-Planer prüfen.`) }} />}
  </div>
}

function EmergencyNotes({ trip }: { trip: Trip }) {
  const [notes, setNotes] = useState(trip.emergencyNotes ?? ''), [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  return <div className="story-fields"><label className="story-field">Eigene Policen-/Notfall-Infos<textarea rows={6} disabled={busy} value={notes} onChange={(event) => setNotes(event.target.value)} /></label><p className="notice">Unverschlüsselt auf diesem Gerät und im JSON-Backup gespeichert. Backups vertraulich behandeln. Dieses Feld wird nie in den KI-Prompt aufgenommen oder an Wetterdienste gesendet.</p><button className="button secondary" disabled={busy} onClick={() => {
    setBusy(true); setMessage('')
    void saveEmergencyNotes(trip.id, notes).then(() => setMessage('Notfallnotizen lokal gespeichert.')).catch((error: unknown) => setMessage(`Speichern fehlgeschlagen: ${String(error)}`)).finally(() => setBusy(false))
  }}>Notfallnotizen speichern</button><p className="feedback" role="status">{message}</p></div>
}
