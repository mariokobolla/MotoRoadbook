import { useEffect } from 'react'
import { ArrowLeft, Printer } from 'lucide-react'
import type { Accommodation, CountryInfo, Routepoint, Stage, Trip } from '../types/tour'
import { RoadSurfaceBadge } from './RoadSurfaceBadge'
import { accommodationTypeLabels, bookingStatusLabels, categoryLabels, formatDate, formatKm as km, formatMinutes, stagePoints } from '../lib/format'
import { calculateArrival, checkSunset, formatArrivalTime } from '../lib/sunset'
import { canonicalCountryCode } from '../db/countries'

const printTypes: Record<Stage['type'], string> = { tour: 'Tour', ferry: 'Fähre', roundtrip: 'Rundfahrt', rest: 'Pause' }
function gps(stay: Accommodation) { return stay.lat !== undefined && stay.lon !== undefined ? `${stay.lat}, ${stay.lon}` : 'GPS noch offen' }

export function RoadbookPrint({ trip, stages, points, accommodations, countries, references, onBack }: {
  trip: Trip; stages: Stage[]; points: Routepoint[]; accommodations: Accommodation[]; countries: CountryInfo[]; references: CountryInfo[]; onBack: () => void
}) {
  useEffect(() => {
    const previous = document.title
    document.title = `${trip.name} · A4-Roadbook`
    return () => { document.title = previous }
  }, [trip.name])
  const countryCodes = [...new Set([...trip.countryCodes, ...countries.map((country) => country.countryCode)].map(canonicalCountryCode))]
  const orderedStages = [...stages].sort((a, b) => a.dayNumber - b.dayNumber)
  return <div className="print-preview">
    <header className="print-toolbar"><button className="button secondary" onClick={onBack}><ArrowLeft size={17} aria-hidden="true" />Zurück zur Planung</button><button className="button primary" onClick={() => window.print()}><Printer size={17} aria-hidden="true" />Jetzt drucken / als PDF speichern</button><p>A4 Hochformat. Im Druckdialog Browser-Kopf-/Fußzeilen bei Bedarf ausschalten. Enthält private Buchungsdaten. Lange Inhalte dürfen auf Folgeseiten weiterlaufen; nichts wird abgeschnitten.</p></header>
    <main className="roadbook-document">
      <section className="roadbook-page roadbook-cover">
        <p className="roadbook-brand">MOTOROADBOOK · DEIN REISEBEGLEITER</p><h1>{trip.name}</h1><p className="roadbook-region">{trip.region}</p>
        <div className="roadbook-facts"><strong>{formatDate(trip.startDate, { day: '2-digit', month: '2-digit', year: 'numeric' })} – {formatDate(trip.endDate, { day: '2-digit', month: '2-digit', year: 'numeric' })}</strong><strong>{km(stages.reduce((sum, stage) => sum + stage.estimatedDistanceKm, 0))} km geplant</strong><span>{stages.length} Etappen · {countryCodes.length} Länder</span></div>
        <h2>Länder-Quickcheck</h2>
        <table className="roadbook-countries"><thead><tr><th>Land</th><th>Maut / Motorrad</th><th>Roaming</th><th>Grüne Karte / Nachweis</th><th>Notruf</th><th>Auswärtiges Amt</th></tr></thead><tbody>{countryCodes.map((code) => {
          const country = countries.find((row) => canonicalCountryCode(row.countryCode) === code) ?? references.find((row) => canonicalCountryCode(row.countryCode) === code)
          return country ? <tr key={code}><td><strong>{country.country}</strong><br />{country.countryCode}</td><td>{country.tollMotorcycle}<br /><small>{country.tollCostEstimate}</small></td><td><strong>{country.roamingZone === 'WZ3_EXPENSIVE' ? 'ACHTUNG: mögliche Weltzone 3!' : country.roamingZone === 'WZ1_EU' ? 'EU / EWR – Tarif prüfen' : 'Zone ungeklärt!'}</strong><br />{country.roamingWarning}</td><td><strong>{country.greenCardRequired === true ? 'Grüne Karte einplanen' : country.greenCardRequired === false ? 'Sonderregel / Deckung prüfen' : 'Nachweispflicht ungeklärt'}</strong><br />{country.greenCardNote}</td><td>{country.emergencyNumbers.map((entry) => <p key={`${entry.label}-${entry.number}`}>{entry.label}: <strong>{entry.number}</strong></p>)}</td><td>{country.foreignOfficeUrl ? <a href={country.foreignOfficeUrl}>{country.foreignOfficeUrl}</a> : 'Link noch offen'}{country.countryCheck && <div><small>KI-Prüfung abgerufen: {new Date(country.countryCheck.checkedAt).toLocaleString('de-DE')} (kein Gültigkeitsnachweis)</small>{country.countryCheck.sources.map((source) => <p key={source.url}><a href={source.url}>{source.title}</a></p>)}</div>}</td></tr> : <tr key={code}><td>{code}</td><td colSpan={5}>Länderinformationen fehlen – Maut, Roaming, Nachweise, Notruf und Reisehinweise vor der Abfahrt ergänzen.</td></tr>
        })}</tbody></table>
        <p className="roadbook-caution">Ungeprüfte Planungshinweise, keine aktuelle Reiseberatung. Insbesondere teures Nicht-EU-Roaming, Mailbox, Versicherungsdeckung, HUK24-Papierausdruck und gegebenenfalls Kosovo-Grenzversicherung vor der Reise bestätigen. Länderpreise stammen aus der Reisevorlage.</p>
        {trip.notes && <div className="roadbook-notes"><h2>Allgemeine Reisenotizen</h2><p>{trip.notes}</p></div>}
        <p className="roadbook-caution">Distanz und Ankunft sind Planwerte. Importierte GPX-Distanzen sind Haversine-Summen der Stützpunkte, keine Höhenkorrektur. Grenzen, Verkehr, tatsächliche Unterkunftswege, Fährwarte-/Überfahrtszeit und Zeitzonenwechsel sind nicht automatisch enthalten.</p>
      </section>
      {orderedStages.map((stage) => {
        const selected = stagePoints(stage, points), arrival = calculateArrival(stage, points), sunset = checkSunset(stage, points)
        return <section className="roadbook-page roadbook-stage" key={stage.id}>
          <div className="roadbook-stage-heading"><p>TAG {stage.dayNumber} · {formatDate(stage.date, { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })} · {printTypes[stage.type]}</p><h2>{stage.title}</h2><p>{km(stage.estimatedDistanceKm)} km · Ø {km(stage.averageSpeedKmh)} km/h · {stage.importedTrack?.partial ? 'Straßen-Teilroute und Schätzung' : stage.importedTrack?.distanceSource ? 'berechnete Straßenroute' : stage.importedTrack ? 'importierte GPX-Geometrie' : 'Distanzschätzung'}</p></div>
          <div className="roadbook-stays">{([['Start-Unterkunft', stage.startAccommodationId], ['Ziel-Unterkunft', stage.endAccommodationId]] as const).map(([label, id]) => {
            const stay = accommodations.find((row) => row.id === id)
            return <article key={label}><h3>{label}</h3>{stay ? <><strong>{stay.name}</strong><p>{accommodationTypeLabels[stay.type]} · {bookingStatusLabels[stay.status]}</p><p>{stay.address || 'Adresse noch offen'}</p><p>GPS: {gps(stay)}</p><p><strong>Buchungsnummer: {stay.bookingNumber || 'Noch offen'}</strong></p>{stay.notes && <p className="roadbook-preserve">{stay.notes}</p>}</> : <p>Noch nicht zugeordnet.</p>}</article>
          })}</div>
          <div className="roadbook-timing"><p><strong>Abfahrt:</strong> {stage.departureTime ?? 'Offen'} · <strong>Ankunft:</strong> {arrival.status === 'available' ? formatArrivalTime(arrival.arrivalMinutes) : `Nicht berechenbar: ${arrival.reason}`}</p>{arrival.status === 'available' && <p>{formatMinutes(arrival.drivingMinutes)} Fahrt + {formatMinutes(arrival.stopMinutes)} Aufenthalte</p>}
            <p><strong>Sonnenuntergang:</strong> {stage.sunsetTime ?? 'Offen'} · {sunset.status === 'unavailable' ? `Nicht berechenbar: ${sunset.reason}` : sunset.status === 'warning' ? sunset.bufferMinutes <= 0 ? 'ACHTUNG: Ankunft bei oder nach Sonnenuntergang!' : `ACHTUNG: nur ${sunset.bufferMinutes} Min. Tageslicht – weniger als 30 Min. Puffer!` : `${sunset.bufferMinutes} Min. Tageslicht-Puffer.`}</p>
            <small>Sonnenzeit manuell prüfbarer Ortszeit-Richtwert, keine astronomische Berechnung. Zeitplanung ohne Grenzen, Stau oder Fährüberfahrt.</small>
          </div>
          {stage.type === 'ferry' && <div className="roadbook-ferry"><h3>Fährdaten</h3>{stage.ferry ? <><p><strong>{stage.ferry.operator}</strong> · {stage.ferry.route}</p><p>Check-in: {stage.ferry.checkInTime ?? 'Offen'} · Abfahrt: {stage.ferry.departureTime ?? 'Offen'} · Ticket-Nr.: <strong>{stage.ferry.ticketNumber ?? 'Offen'}</strong></p><p className="roadbook-preserve">{stage.ferry.notes}</p></> : <p>Fährdaten noch ergänzen.</p>}</div>}
          <h3 className="roadbook-table-title">Routenpunkte · Warum bin ich hier / Was gibt es zu sehen?</h3>
          {selected.length ? <table className="roadbook-points"><thead><tr><th>Ziel</th><th>GPS lat / lon</th><th>Verweildauer</th><th>Warum bin ich hier / Was gibt es zu sehen?</th></tr></thead><tbody>{selected.map((point, index) => <tr key={`${point.id}-${index}`}><td><strong>{index + 1}. {point.name}</strong><br /><small>{categoryLabels[point.category]}</small><br /><RoadSurfaceBadge point={point} /></td><td>{point.lat}, {point.lon}</td><td>{point.stayMinutes} Min.</td><td className="roadbook-preserve">{point.description || 'Noch keine Beschreibung.'}</td></tr>)}</tbody></table> : <p>Keine Routenpunkte zugeordnet.</p>}
          {selected.length !== stage.routepointIds.length && <p className="roadbook-caution">Achtung: Eine Zielzuordnung fehlt in der Datenbank.</p>}
          {stage.notes && <div className="roadbook-notes"><h3>Etappennotizen</h3><p>{stage.notes}</p></div>}
        </section>
      })}
    </main>
  </div>
}
