import type { CountryInfo } from '../types/tour'

// Reserved scope for reference information, not an actual trip.
export const COUNTRY_REFERENCE_SCOPE = '__country_reference__'

const sourceNote = 'Quelle: Gemini_Initiale_Info_Balkan_Baltkum.md, Planung September 2026 / Tarifstand Mai 2026. Ungeprüfte Richtwerte, keine aktuelle Reiseberatung. Regeln, Preise und Deckung vor Abfahrt bestätigen.'
const expensiveWarning = 'Drillisch WZ3 laut Vorlage: 0,12 € je 10 kB, ca. 12 €/MB! Datenroaming und Mailbox vor der Grenze ausschalten. Auch angenommene Anrufe können kostenpflichtig sein.'
const simTip = 'Balkan-eSIM als Alternative prüfen (Vorlage: ca. 15–25 €). Montenegro Tourist-SIM von Telekom/One prüfen (Vorlage: ca. 10–15 €). Westbalkan-Roaming, Länder, Fair-Use und enthaltenes Datenvolumen ausdrücklich beim Anbieter prüfen; das gesamte Inlandsvolumen gilt nicht automatisch im Ausland.'
const greenCardNote = 'Laut Vorlage Grüne Karte einplanen: HUK24-PDF vorsorglich zweimal auf Papier ausdrucken. Länderkürzel dürfen nicht gestrichen sein. Individuelle Haftpflicht-/Kaskodeckung und aktuelle Nachweispflicht bestätigen lassen; dies ist keine allgemeine HUK24-Deckungszusage.'

interface CountryDefinition {
  code: string
  name: string
  toll: string
  cost: string
  nonEu?: boolean
  kosovo?: boolean
  adviceUrl: string
}

const definitions: CountryDefinition[] = [
  { code: 'A', name: 'Österreich', toll: 'Motorrad-Vignette auf Autobahnen/Schnellstraßen; zusätzliche Streckenmaut z. B. Tauern/Katschberg.', cost: 'Vorlage: ca. 5,10 € / 10 Tage + ca. 11 € Streckenmaut; zusammen ca. 16,10 €. Aktuelle Preise prüfen.', adviceUrl: 'oesterreichsicherheit-210962' },
  { code: 'SLO', name: 'Slowenien', toll: 'E-Vignette für Motorräder auf Autobahnen/Schnellstraßen erforderlich.', cost: 'Vorlage: ca. 8 € / 7 Tage, ca. 16 € bei längerem Aufenthalt. Gültigkeitsdauer und aktuelle Tarife prüfen.', adviceUrl: 'sloweniensicherheit-210644' },
  { code: 'H', name: 'Ungarn', toll: 'E-Matrica Kategorie D1M für Motorräder. Auf nicht mautpflichtigen Landstraßen vermeidbar.', cost: 'Vorlage: ca. 9 € für 10 Tage; aktuelle D1M-Tarife prüfen.', adviceUrl: 'ungarnsicherheit-210332' },
  { code: 'HR', name: 'Kroatien', toll: 'Streckenmaut auf Autobahnen, Motorrad-Kategorie 1A; Bar, Karte oder ENC.', cost: 'Vorlage: Zagreb–Lipovac ca. 12 € pro Motorrad, einfache Strecke; routenabhängig.', adviceUrl: 'kroatiensicherheit-210072' },
  { code: 'BIH', name: 'Bosnien-Herzegowina', nonEu: true, toll: 'Streckenmaut auf ausgebauten Autobahnabschnitten, z. B. A1; Bar oder Karte.', cost: 'Streckenabhängig; die Vorlage enthält keinen belastbaren Gesamtbetrag.', adviceUrl: 'bosnienundherzegowinasicherheit-207694' },
  { code: 'MNE', name: 'Montenegro', nonEu: true, toll: 'Keine Flächenmaut; A1 und Sozina-Tunnel sind laut Vorlage gebührenpflichtig.', cost: 'Einzelgebühren nach Route prüfen; kein Gesamtbetrag in der Vorlage.', adviceUrl: 'montenegrosicherheit-216330' },
  { code: 'AL', name: 'Albanien', nonEu: true, toll: 'Laut Vorlage überwiegend mautfrei; Sondermaut am Kalimash-Tunnel / A1. Weitere aktuelle Mautabschnitte prüfen.', cost: 'Sondermaut streckenabhängig; keine verifizierte Summe in der Vorlage.', adviceUrl: 'albaniensicherheit-216248' },
  { code: 'SRB', name: 'Serbien', nonEu: true, toll: 'Streckenmaut auf Autobahnen; Bar, Karte oder E-Tolling.', cost: 'Vorlage: Durchfahrt Richtung Bulgarien ca. 8,50 € pro Motorrad; routenabhängig.', adviceUrl: 'serbiensicherheit-207502' },
  { code: 'RKS', name: 'Kosovo', nonEu: true, kosovo: true, toll: 'Laut Vorlage keine Maut. Zusätzliche Grenzversicherung einplanen.', cost: 'Maut laut Vorlage 0 €; Grenzversicherung als eigene Ausgabe ca. 10–15 € für 15 Tage prüfen.', adviceUrl: 'kosovosicherheit-207442' },
  { code: 'RO', name: 'Rumänien', toll: 'Motorräder laut Vorlage von der Rovinieta befreit. Gebühren für einzelne Brücken/Fähren gesondert prüfen.', cost: 'Straßenmaut laut Vorlage 0 €; Donauüberquerung nach Bulgarien ggf. ca. 2–6 €.', adviceUrl: 'rumaeniensicherheit-210822' },
  { code: 'BG', name: 'Bulgarien', toll: 'Keine BGToll-Vignette für Motorräder laut Vorlage; mögliche Gebühren an Donaubrücken.', cost: 'Straßenmaut laut Vorlage 0 €; Brücken/Fähren ggf. ca. 2–6 €.', adviceUrl: 'bulgariensicherheit-211834' },
  { code: 'EST', name: 'Estland', toll: 'Laut Vorlage keine Maut für Motorräder.', cost: 'Laut Vorlage 0 € Straßenmaut.', adviceUrl: 'estlandsicherheit-200570' },
  { code: 'LV', name: 'Lettland', toll: 'Laut Vorlage keine Maut für Motorräder.', cost: 'Laut Vorlage 0 € Straßenmaut.', adviceUrl: 'lettlandsicherheit-200674' },
  { code: 'LT', name: 'Litauen', toll: 'Laut Vorlage keine Straßenmaut für Motorräder; Sondergebühren auf der Kurischen Nehrung möglich.', cost: 'Laut Vorlage 0 € Straßenmaut; Kurische Nehrung gesondert prüfen.', adviceUrl: 'litauensicherheit-200620' },
  { code: 'NMK', name: 'Nordmazedonien', nonEu: true, toll: 'Streckenmaut an Autobahnstationen; Bar, Karte oder Prepaid-Chipkarte.', cost: 'Streckenabhängig; keine verifizierte Summe in der Vorlage.', adviceUrl: 'nordmazedoniensicherheit-207612' },
  { code: 'GR', name: 'Griechenland', toll: 'Streckenmaut an Autobahnstationen, Motorrad-Kategorie 1 laut Vorlage.', cost: 'Routenabhängig; keine verifizierte Gesamtsumme in der Vorlage.', adviceUrl: 'griechenlandsicherheit-211534' },
  { code: 'CZ', name: 'Tschechien', toll: 'Laut Vorlage keine Maut/Vignettenpflicht für Motorräder.', cost: 'Laut Vorlage 0 € Straßenmaut.', adviceUrl: 'tschechiensicherheit-210456' },
  { code: 'SK', name: 'Slowakei', toll: 'Motorräder laut Vorlage von der E-Vignettenpflicht befreit.', cost: 'Laut Vorlage 0 € Straßenmaut.', adviceUrl: 'slowakeisicherheit-206360' },
]

export function canonicalCountryCode(code: string) {
  const aliases: Record<string, string> = { AT: 'A', SI: 'SLO', HU: 'H', BA: 'BIH', ME: 'MNE', RS: 'SRB', XK: 'RKS', EE: 'EST', MK: 'NMK' }
  return aliases[code] ?? code
}

export const referenceCountries: CountryInfo[] = definitions.map((definition) => ({
  id: `reference-${definition.code.toLowerCase()}`,
  tripId: COUNTRY_REFERENCE_SCOPE,
  countryCode: definition.code,
  country: definition.name,
  roamingZone: definition.nonEu ? 'WZ3_EXPENSIVE' : 'WZ1_EU',
  roamingWarning: definition.nonEu ? expensiveWarning : 'Drillisch WZ1 / EU-Inlandskonditionen laut Vorlage. Tarif, Fair-Use und Netzwahl an Nicht-EU-Grenzen prüfen.',
  roamingAndMobile: definition.nonEu ? simTip : 'EU-Roaming laut Vorlage. Inklusivvolumen und Fair-Use sind tarifabhängig.',
  greenCardRequired: !!definition.nonEu && !definition.kosovo,
  greenCardNote: definition.kosovo
    ? 'Die Grüne Karte gilt laut Vorlage nicht im Kosovo. Lokale Grenz-Haftpflichtversicherung abschließen: Richtwert ca. 10–15 € für 15 Tage. Aktuelle Anerkennung, Preise und Deckung vorher prüfen.'
    : definition.nonEu ? greenCardNote : 'Keine zusätzliche Grüne-Karte-Pflicht laut Vorlage. Versicherungsnachweis und individuelle Deckung vor Abfahrt prüfen.',
  tollMotorcycle: definition.toll,
  tollCostEstimate: definition.cost,
  tollsAndVignette: definition.toll,
  entryAndDocuments: 'Gültiges Reisedokument, Führerschein und Zulassungsbescheinigung Teil I im Original mitführen. Bei fremdem Fahrzeug Nutzungsvollmacht prüfen. Aktuelle Einreiseregeln beim Auswärtigen Amt bestätigen.',
  insuranceAndAdac: 'Haftpflicht, Kasko/Diebstahl, Auslandskrankenversicherung, Rücktransport und ADAC-/Schutzbrief-Länderdeckung individuell bestätigen lassen.',
  emergencyNumbers: definition.code === 'BIH'
    ? [{ label: 'Polizei', number: '122' }, { label: 'Feuerwehr', number: '123' }, { label: 'Rettungsdienst', number: '124' }]
    : [{ label: 'Allgemeiner Notruf (vor Abfahrt prüfen)', number: '112' }],
  foreignOfficeUrl: `https://www.auswaertiges-amt.de/de/reiseundsicherheit/${definition.adviceUrl}`,
  notes: sourceNote,
}))

export function countryReference(code: string) {
  return referenceCountries.find((country) => country.countryCode === canonicalCountryCode(code))
}
