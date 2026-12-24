import { memo, useEffect, useRef, useState, type FormEvent } from 'react'
import type { Accommodation, Routepoint, Stage } from '../types/tour'
import { buildDaySchedule, defaultDayRules, pauseKinds, pauseLabels } from '../lib/daySchedule'
import { buildPoiMapsSearchUrl, describeOsmPoi, fetchOverpassPois, osmPoiUrl, surfaceWarning, type PoiSearchKind } from '../lib/overpass'
import { haversineKm, mapsCheckUrl, type Coordinates } from '../lib/geo'
import { formatKm } from '../lib/format'
import { formatArrivalTime } from '../lib/sunset'
import { adoptOsmPoi, saveDayRules } from '../db/dayPlanning'
import { useOnlineStatus } from '../hooks/useOnlineStatus'

function RulesForm({ stage, onMessage }: { stage: Stage; onMessage: (message: string) => void }) {
  const [form, setForm] = useState(() => structuredClone(stage.dayRules ?? defaultDayRules()))
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); onMessage('')
    try { await saveDayRules(stage, form); onMessage('Tagesregeln lokal gespeichert.') } catch (error) { setError(String(error)) } finally { setBusy(false) }
  }
  return <form onSubmit={save}><fieldset className="story-fields" disabled={busy}>
    <legend>Tagesregeln dieser Etappe</legend><div className="day-rule-grid"><label className="story-field">Wunsch-Ankunft spätestens<input type="time" required value={form.latestArrival} onChange={(event) => setForm({ ...form, latestArrival: event.target.value })} /></label>{pauseKinds.map((kind) => <label className="story-field" key={kind}>{pauseLabels[kind]}<input type="time" required value={form.pauseTimes[kind]} onChange={(event) => setForm({ ...form, pauseTimes: { ...form.pauseTimes, [kind]: event.target.value } })} /></label>)}</div>
    <label className="story-consent"><input type="checkbox" checked={form.eveningFuelStop} onChange={(event) => setForm({ ...form, eveningFuelStop: event.target.checked })} /><span>Abend-Tankstopp vor Ziel-Unterkunft einplanen</span></label>
    <button className="button secondary" type="submit">{busy ? 'Speichert …' : 'Tagesregeln speichern'}</button>
  </fieldset>{error && <p className="notice error" role="alert">{error}</p>}</form>
}

function PoiSearch({ stage, center, kind, beforePointId, label, onMessage }: {
  stage: Stage; center: Coordinates; kind: PoiSearchKind; beforePointId?: string; label: string; onMessage: (message: string) => void
}) {
  const online = useOnlineStatus()
  const [radius, setRadius] = useState(5), [minutes, setMinutes] = useState(kind === 'fuel' ? '10' : '20')
  const duration = minutes.trim() ? Number(minutes) : undefined
  const [result, setResult] = useState<(Awaited<ReturnType<typeof fetchOverpassPois>> & { radius: number }) | null>(null)
  const [busy, setBusy] = useState(false), [adopting, setAdopting] = useState(false), [error, setError] = useState(''), [limit, setLimit] = useState(50)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  async function search() {
    if (!online || busy) { setError('Für eine neue OSM-Suche wird Internet benötigt.'); return }
    const controller = new AbortController(); request.current = controller; setBusy(true); setError('')
    try {
      const loaded = await fetchOverpassPois(center, radius, kind, controller.signal)
      if (!controller.signal.aborted) { setResult({ ...loaded, radius }); setLimit(50) }
    } catch (error) { if (!controller.signal.aborted) setError(`OSM-Suche fehlgeschlagen: ${String(error)}. Ein vorheriges Ergebnis bleibt unverändert.`) } finally { if (!controller.signal.aborted) setBusy(false) }
  }
  return <section className="poi-search" aria-label={label}><h4>{label}</h4><p>Suchzentrum: {center.lat.toFixed(5)}, {center.lon.toFixed(5)} · Umkreis = Luftlinie, keine Fahrstrecke.</p>
    <div className="day-rule-grid"><label className="story-field">Suchradius<select value={radius} disabled={busy || adopting} onChange={(event) => setRadius(Number(event.target.value))}><option value={5}>5 km</option><option value={10}>10 km</option></select></label><label className="story-field">Verweildauer bei Übernahme (Min.)<input type="number" min={0} max={1440} step={1} value={minutes} disabled={adopting}     onChange={(event) => setMinutes(event.target.value)} /></label></div>
    <button className="button secondary" disabled={!online || busy || adopting} onClick={() => { void search() }}>{busy ? 'OSM wird abgefragt …' : kind === 'fuel' ? 'Tankstellen in OSM suchen' : 'Pausen-POIs in OSM suchen'}</button>
    {!online && <p className="feedback">Offline: keine neue Suche. Bereits übernommene Ziele und ihre OSM-Infos bleiben lokal verfügbar.</p>}
    {error && <p className="notice error" role="alert">{error} <a className="external-link" target="_blank" rel="noopener noreferrer" href={buildPoiMapsSearchUrl(center, kind)}>Stattdessen in Google Maps suchen</a></p>}
    {result && <><p role="status">{result.pois.length} OSM-Ergebnisse (max. 25, nicht garantiert die nächsten) · {new URL(result.endpoint).hostname} · Abruf {new Date(result.fetchedAt).toLocaleString('de-DE')} · Radius {result.radius} km. Stand der OSM-Einträge ungeprüft.</p>
      {!result.pois.length && <p>Keine passenden OSM-Einträge gefunden. Das beweist nicht, dass es vor Ort keine Angebote gibt.</p>}
      <ul className="poi-results">{result.pois.slice(0, limit).map((poi) => <li key={`${poi.type}-${poi.id}`}><h5>{poi.name}</h5><p>{formatKm(haversineKm(center, poi))} km Luftlinie zum Suchzentrum · OSM {poi.osmValue}</p><p>Marke / Betreiber: {[poi.brand, poi.operator].filter(Boolean).join(' / ') || 'nicht hinterlegt'}</p><p>Öffnungszeiten: {poi.openingHours || 'in OSM nicht hinterlegt'} (nicht auf „jetzt geöffnet“ geprüft)</p><p className={surfaceWarning(poi.surface) ? 'poi-warning' : ''}>Belag am Objekt: {poi.surface || 'unbekannt'}{surfaceWarning(poi.surface) ? ' · Achtung, unbefestigt / Schotter möglich!' : ''} · Zufahrtsstraße ungeprüft.</p><p>Parken: {poi.parking || 'keine Angaben'} · Zugang: {poi.access || 'nicht hinterlegt'}</p>
        <div className="point-actions"><a className="external-link" target="_blank" rel="noopener noreferrer" href={osmPoiUrl(poi)}>OSM-Quelle</a><a className="button secondary" target="_blank" rel="noopener noreferrer" href={mapsCheckUrl(poi)}>Öffnungszeiten &amp; Straße in Google Maps prüfen</a><button className="button primary" disabled={busy || adopting ||         duration === undefined || !Number.isSafeInteger(duration) || duration < 0 || duration > 1440} onClick={() => {
          if (duration === undefined) { setError('Bitte eine gültige Verweildauer eingeben.'); return }
          setAdopting(true); setError('')
          void adoptOsmPoi(stage, poi, duration, beforePointId).then(() => onMessage(`„${poi.name}“ als Etappenziel übernommen (${minutes} Min.). Reihenfolge, Zufahrt, Fahrkilometer und GPX prüfen; zusätzliche Umwege sind noch nicht eingerechnet.`)).catch((error: unknown) => setError(`Übernahme fehlgeschlagen: ${String(error)}`)).finally(() => setAdopting(false))
        }}>Als Etappenziel übernehmen</button></div><details><summary>Gespeicherte Hintergrundinfos</summary><p className="poi-description">{describeOsmPoi(poi)}</p></details>
      </li>)}</ul>{result.pois.length > limit && <button className="button secondary" onClick={() => setLimit(limit + 50)}>Weitere Ergebnisse anzeigen ({limit} / {result.pois.length})</button>}</>}
  </section>
}

export default memo(function DayPlanning({ stage, points, accommodations }: { stage: Stage; points: Routepoint[]; accommodations: Accommodation[] }) {
  const [message, setMessage] = useState('')
  let schedule: ReturnType<typeof buildDaySchedule>
  try { schedule = buildDaySchedule(stage, points, accommodations) } catch (error) { return <section className="weather-card"><h3>Tour-Taktung & OSM-Stopps</h3><p className="notice error" role="alert">Tagesplanung nicht berechenbar: {String(error)}</p></section> }
  const rules = stage.dayRules ?? defaultDayRules()
  return <section className="weather-card day-planning" aria-label="Tour-Taktung & OSM-Stopps"><h3>Tour-Taktung &amp; OSM-Stopps</h3>
    <RulesForm key={JSON.stringify(stage.dayRules)} stage={stage} onMessage={setMessage} />
    <p className="notice">Pausen-Anker sind Suchvorschläge, keine automatisch hinzugefügten Pausen. Berechnung mit vorhandenen Verweildauern, ohne Verkehr, Grenzen, Fährdauer oder Zeitzonenwechsel. Erst eine Übernahme fügt Aufenthalt hinzu; Umwege werden nicht automatisch berechnet.</p>
    {schedule.status === 'unavailable' ? <p className="feedback">Taktung nicht berechenbar: {schedule.reason}</p> : <><p className={schedule.lateMinutes > 0 ? 'notice error' : 'notice'} role={schedule.lateMinutes > 0 ? 'alert' : 'status'}>Geschätzte Ankunft: {formatArrivalTime(schedule.arrivalMinutes)} · Wunsch-Zielzeit: {rules.latestArrival}{schedule.lateMinutes > 0 ? ` · Achtung: ${schedule.lateMinutes} Min. zu spät!` : ' · im Zeitrahmen.'}</p><p>{schedule.geometryNote}</p>
      {schedule.anchors.map((anchor) => <div key={anchor.kind} className="pause-anchor"><h4>{anchor.time} · {pauseLabels[anchor.kind]}</h4>{anchor.atStop && <p>Zu dieser Uhrzeit bereits Aufenthalt bei „{anchor.atStop}“. Ein zusätzlich übernommener Stopp verlängert den Tag.</p>}{anchor.position ? <PoiSearch key={`${anchor.time}-${anchor.position.lat}-${anchor.position.lon}-${stage.routepointIds.join(',')}`} stage={stage} center={anchor.position} kind="pause" label={`Pausen-Suche ${anchor.time} · ${pauseLabels[anchor.kind]}`} {...(anchor.insertBeforePointId ? { beforePointId: anchor.insertBeforePointId } : {})} onMessage={setMessage} /> : <p>{anchor.reason}</p>}</div>)}
    </>}
    {rules.eveningFuelStop && (schedule.fuelPosition ? <PoiSearch key={`fuel-${schedule.fuelPosition.lat}-${schedule.fuelPosition.lon}-${stage.routepointIds.join(',')}`} stage={stage} center={schedule.fuelPosition} kind="fuel" label="Abend-Tankstopp vor Ziel-Unterkunft" onMessage={setMessage} /> : <p className="feedback">Abend-Tankstopp-Suche: Bitte gültiges GPS an der Ziel-Unterkunft hinterlegen.</p>)}
    <p className="feedback" role="status">{message}</p><p className="page-hint">Nur ein Suchklick überträgt Suchzentrum, Radius und POI-Art sowie die IP-Adresse zuerst an overpass.private.coffee, bei Zeitlimit / HTTP 5xx einmal an overpass-api.de (je maximal 15 Sekunden). Kein Key und keine Hintergrundabfragen. Höchstens 25 Node-/Way-Treffer, keine vollständige oder garantiert nächstgelegene Auswahl. Öffentliche geteilte Dienste: sparsam nutzen. OSM © OpenStreetMap-Mitwirkende (ODbL), keine Vollständigkeits-/Erreichbarkeitsgarantie. Gebäude-/Flächenmittelpunkte sind keine bestätigten Eingänge. Übernommene Ziele mit Quellen sind offline und im Backup enthalten; übrige Treffer nur in dieser Ansicht.</p>
  </section>
})
