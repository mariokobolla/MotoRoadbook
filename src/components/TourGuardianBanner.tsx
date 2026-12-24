import { useMemo } from 'react'
import type { Accommodation, CountryInfo, Routepoint, Stage } from '../types/tour'
import { evaluatePosition, type GuardianPosition } from '../lib/tourGuardian'
import { formatKm } from '../lib/format'
import { SpeakButton } from './SpeakButton'

export default function TourGuardianBanner({ position, lastFix, active, stale, error, stages, points, accommodations, countries, onJump, onStop }: {
  position: GuardianPosition | null; lastFix: GuardianPosition | null; active: boolean; stale: boolean; error: string
  stages: Stage[]; points: Routepoint[]; accommodations: Accommodation[]; countries: CountryInfo[]
  onJump: (stage: Stage | undefined, point: Routepoint | undefined) => void; onStop: () => void
}) {
  const evaluated = useMemo(() => {
    try { return { result: position ? evaluatePosition(position.lat, position.lon, stages, points, accommodations, countries) : null, error: '' } }
    catch (reason) { return { result: null, error: `GPS-Auswertung nicht möglich: ${reason instanceof Error ? reason.message : String(reason)}` } }
  }, [position, stages, points, accommodations, countries])
  const { result } = evaluated
  const target = result?.nearestRoutepoint, stay = !target ? result?.nearestAccommodation : undefined
  const warning = result && result.level !== 'safe_wz1'
    ? `Roaming-Alarm: ${result.country?.name ?? result.nearestWz3.name} ${result.level === 'inside_wz3' ? 'vermutlich erreicht' : 'in Grenznähe'} – Datenroaming & Mailbox deaktivieren!`
    : ''
  return <section className="guardian-panel" aria-label="Tour-Wächter-Status">
    <div className="guardian-summary" role="status"><strong>{stale ? 'Standort veraltet – keine aktuelle GPS-Auswertung.' : !active ? 'Tour-Wächter ausgeschaltet.' : !position ? 'Tour-Wächter aktiv · warte auf einen neuen Standort …' : evaluated.error ? 'Tour-Wächter: Auswertung der Reisedaten fehlgeschlagen.' : target ? `${formatKm(target.distanceKm)} km bis ${target.point.name}${result?.matchingStage ? ` · Tag ${String(result.matchingStage.dayNumber).padStart(2, '0')}` : ' · noch keiner Etappe zugeordnet'}` : stay ? `${formatKm(stay.distanceKm)} km bis Unterkunft ${stay.accommodation.name}` : 'Keine Ziele oder Unterkünfte mit GPS hinterlegt.'}</strong>
      {result && (target || result.matchingStage) && <button className="button secondary small" onClick={() => onJump(result.matchingStage, target?.point)}>Zur passenden Etappe / Ziel springen</button>}
      {active && <button className="button secondary small" onClick={onStop}>GPS ausschalten</button>}
    </div>
    {(error || evaluated.error) && <p className="notice error" role="alert">{error || evaluated.error}</p>}
    {warning && <div className="notice guardian-alarm" role="alert"><div><strong>{warning}</strong><p>{result?.instruction}</p><SpeakButton text={`${warning} ${result?.instruction}`} label="Roaming-Alarm" /></div></div>}
    {result && !warning && <p className={`guardian-advice ${result.coverage === 'unknown' ? 'guardian-unknown' : ''}`}>{result.instruction}{result.coverage === 'reference_wz1' && result.country ? ` Grobe Referenz: ${result.country.name}.` : ''}</p>}
    {position && position.accuracyMeters > 1000 && <p className="notice" role="alert">GPS ungenau: ±{Math.round(position.accuracyMeters).toLocaleString('de-DE')} m. Länderzuordnung und Grenzabstand sind besonders unsicher.</p>}
    <details className="guardian-details"><summary>GPS-Details &amp; Grenzen des Tour-Wächters</summary>
      {lastFix && <p>Letzter Fix: {new Date(lastFix.timestamp).toLocaleTimeString('de-DE')} · ±{Math.round(lastFix.accuracyMeters).toLocaleString('de-DE')} m · lat {lastFix.lat.toFixed(5)}, lon {lastFix.lon.toFixed(5)}.{stale ? ' Älter als 60 Sekunden; blauer Punkt und alte Warnung werden ausgeblendet.' : ''}</p>}
      <p>Browser-GPS misst nur bei geöffneter, laufender App. Auf dem iPhone pausiert iOS im Standby; keine zuverlässige Hintergrundüberwachung. Nach Rückkehr auf einen frischen Fix achten. Ein GPS-Fix kann offline länger dauern oder geräteabhängig ausbleiben.</p>
      <p>Grobe, handgerundete Länderumrisse und Grenz-Referenzpunkte, keine exakten Staatsgrenzen. Warnung bei weniger als 15 km zu diesen Punkten / Umrisslinien oder innerhalb einer Nicht-EU-Warnskizze (Balkan sowie CH, TR, GE, GB, MA). Warnzone ist keine bestätigte Anbieter-Weltzone. Nicht alle Gebiete / Inseln sind abgedeckt. Fehlwarnungen und verpasste Warnungen sind möglich. „Voraus“ ist reine Nähe, keine Fahrtrichtung. Außerhalb der Abdeckung keine Entwarnung; Netzwahl und Tarif immer selbst prüfen. Die App kann Roaming und Mailbox nicht abschalten.</p>
      <p>Entfernungen sind Luftlinie, keine Straßennavigation. Mehrfach zugeordnete Ziele: erste passende Etappe nach Tag-Nummer, kein automatischer Reisefortschritt. Ohne Ziele dient die nächste Unterkunft als Ersatz. Standort und Verlauf werden weder gespeichert noch ins Backup geschrieben oder von der App an einen Geocoding-Dienst gesendet. Browser-/Systemortung kann eigene Netzdienste verwenden; eine Online-Karte lädt weiterhin OSM-Kacheln für ihren Kartenausschnitt. Hohe GPS-Genauigkeit benötigt Akku. Nur im sicheren Stand bedienen.</p>
    </details>
  </section>
}
