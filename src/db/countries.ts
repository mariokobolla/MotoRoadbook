import type { CountryInfo } from '../types/tour'

// Reserved scope for reference information, not an actual trip.
export const COUNTRY_REFERENCE_SCOPE = '__country_reference__'

const sourceNote = 'Quelle: Gemini_Initiale_Info_Balkan_Baltkum.md, Planung September 2026 / Tarifstand Mai 2026. Ungeprüfte Richtwerte, keine aktuelle Reiseberatung. Regeln, Preise und Deckung vor Abfahrt bestätigen.'
const expensiveWarning = 'Drillisch WZ3 laut Vorlage: 0,12 € je 10 kB, ca. 12 €/MB! Datenroaming und Mailbox vor der Grenze ausschalten. Auch angenommene Anrufe können kostenpflichtig sein.'
const simTip = 'Balkan-eSIM als Alternative prüfen (Vorlage: ca. 15–25 €). Montenegro Tourist-SIM von Telekom/One prüfen (Vorlage: ca. 10–15 €). Westbalkan-Roaming, Länder, Fair-Use und enthaltenes Datenvolumen ausdrücklich beim Anbieter prüfen; das gesamte Inlandsvolumen gilt nicht automatisch im Ausland.'
const greenCardNote = 'Laut Vorlage Grüne Karte einplanen: HUK24-PDF vorsorglich zweimal auf Papier ausdrucken. Länderkürzel dürfen nicht gestrichen sein. Individuelle Haftpflicht-/Kaskodeckung und aktuelle Nachweispflicht bestätigen lassen; dies ist keine allgemeine HUK24-Deckungszusage.'
export const creditCardPlanningNote = 'Ungeprüfte Planungsnotiz: Vor Abreise Kreditkarten-Länderfreigabe / Geo-Blocking bei der Bank prüfen und nötigenfalls aktivieren lassen. Kartenakzeptanz, PIN, Limits und Abhebe-/Fremdwährungsgebühren prüfen; Bargeldreserve und zweite Zahlungsmöglichkeit mitnehmen.'
const extendedSourceNote = 'Ungeprüfte Planungsnotizen, keine aktuelle Reise-, Tarif- oder Versicherungsberatung. Maut, Einreise, Notrufnummern, Kartenfreigabe und Deckung vor Abreise bei offiziellen Stellen / Anbietern bestätigen. Keine bestätigte Drillisch-Weltzonen-Zuordnung für diese Ergänzungen.'
const planningCost = 'Kein verifizierter Preis hinterlegt. Aktuelle Motorradklasse, Strecke und Gebühren vor Abfahrt prüfen.'

const bipAndGoPlanningNote = 'Bewährte Planungsoption: Bip&Go-Mautbox für Frankreich, Spanien, Portugal und Italien. Motorrad-Nutzung, Länder-/Vertragsfreischaltung und Gebühren vorab bei Bip&Go bestätigen. In Frankreich korrekte Motorradklasse (Klasse 5) und eine für Motorräder / alle Klassen geeignete Spur ohne Höhenbeschränkung wählen, nicht blind die Pkw-Spur. Befestigung, einzelne Netze und abweichende Länderklassen prüfen; keine pauschale Abdeckungs- oder Preisgarantie.'
export function bipAndGoNote(code: string) { return ['F', 'E', 'P', 'I'].includes(canonicalCountryCode(code)) ? bipAndGoPlanningNote : undefined }

interface CountryDefinition {
  code: string
  name: string
  toll: string
  cost: string
  nonEu?: boolean
  kosovo?: boolean
  adviceUrl?: string
  eeaRoaming?: boolean
  planningOnly?: boolean
  entry?: string
  cardNote?: string
  emergencyNumbers?: CountryInfo['emergencyNumbers']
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

const extendedDefinitions: CountryDefinition[] = [
  { code: 'E', name: 'Spanien', toll: 'Motorräder: Maut auf einzelnen Autobahnen / Sonderstrecken möglich; viele Abschnitte mautfrei. Konkrete Route prüfen.', cost: planningCost },
  { code: 'P', name: 'Portugal', toll: 'Motorräder: gebührenpflichtige Autobahnen, elektronische Maut / Kennzeichenregistrierung je Strecke prüfen.', cost: planningCost },
  { code: 'F', name: 'Frankreich', toll: 'Motorräder: auf vielen Autobahnen Streckenmaut, üblicherweise Motorradklasse; Free-Flow-/Kennzeichenmaut und Sondertunnel beachten.', cost: planningCost },
  { code: 'I', name: 'Italien', toll: 'Motorräder: Streckenmaut auf vielen Autobahnen; Motorrad-Einstufung, Free-Flow-Abschnitte und Sonderstrecken prüfen.', cost: planningCost },
  { code: 'CH', name: 'Schweiz', nonEu: true, toll: 'Motorräder: Autobahnvignette einplanen; Passstraßen, Tunnel, Verlad und Sondergebühren separat prüfen.', cost: planningCost, cardNote: 'Versicherungsnachweis und Deckung für CH prüfen; eine zusätzliche Grüne-Karte-Pflicht nicht pauschal voraussetzen.' },
  { code: 'NO', name: 'Norwegen', nonEu: true, eeaRoaming: true, toll: 'Motorräder sind von vielen Straßenmaut-Systemen ausgenommen; Fähren, Sonderstrecken und Ausnahmen prüfen.', cost: planningCost, cardNote: 'EWR-Länderdeckung, Rücktransport und Versicherungsnachweis für NO bestätigen lassen.' },
  { code: 'GB', name: 'Großbritannien', nonEu: true, toll: 'Motorräder: meist keine allgemeine Autobahnmaut; Ausnahmen an Strecken, Brücken, Tunneln und Stadt-/Umweltzonen prüfen.', cost: planningCost, entry: 'Pass, gegebenenfalls ETA / Visum sowie aktuelle Einreisevorgaben prüfen. Führerschein, Fahrzeugdokumente, Halternachweis und Versicherungsdeckung mitführen.', cardNote: 'Versicherungsdeckung für GB prüfen; Grüne-Karte-Nachweis und aktuelle Mitführpflicht bestätigen, nicht aus EU-Regeln ableiten.', emergencyNumbers: [{ label: 'Notruf (vor Abfahrt prüfen)', number: '999' }, { label: 'Alternativer Notruf (prüfen)', number: '112' }] },
  { code: 'TR', name: 'Türkei', nonEu: true, toll: 'Motorräder: elektronische Streckenmaut / HGS auf bestimmten Autobahnen und Brücken; Fahrzeugklasse, Registrierung und Zahlungsfristen prüfen.', cost: planningCost, entry: 'Pass / zulässiges Reisedokument, gegebenenfalls Visum, Halternachweis und vorübergehende Fahrzeugeinfuhr prüfen; persönliche Einreiseberechtigung klären.', cardNote: 'Grüne Karte mit nicht gestrichenem TR und räumlicher Deckung (auch asiatischer Teil) prüfen; sonst lokale Versicherung vorab klären.' },
  { code: 'GE', name: 'Georgien', nonEu: true, toll: 'Keine allgemeine Motorrad-Straßenmaut als Planungsannahme; aktuelle Sondergebühren, Straßenlage und Grenzübergänge prüfen.', cost: planningCost, entry: 'Zulässige Reisedokumente, Aufenthaltsregeln und vorübergehende Fahrzeugeinfuhr prüfen; bei fremdem Motorrad Vollmacht klären.', cardNote: 'Örtliche Pflicht-Haftpflicht für ausländische Fahrzeuge und Abschluss vor / bei Einreise prüfen. Grüne Karte allein nicht als ausreichend voraussetzen.' },
  { code: 'AM', name: 'Armenien', nonEu: true, toll: 'Motorräder: aktuelle Straßen-, Grenz-, Umwelt- und Einfuhrgebühren prüfen; keine verifizierte Mautübersicht vorhanden.', cost: planningCost, cardNote: 'Lokale Pflichtversicherung, Gültigkeit einer Grünen Karte und temporäre Fahrzeugeinfuhr individuell bestätigen lassen.', emergencyNumbers: [] },
  { code: 'MA', name: 'Marokko', nonEu: true, toll: 'Motorräder: Streckenmaut auf Autobahnen einplanen; aktuelle Klasse, Zahlungsmittel und Route prüfen.', cost: planningCost, entry: 'Pass, aktuelle Einreiseregeln und temporäre Fahrzeugeinfuhr / Halternachweis prüfen. Fähr- und Zollvorgaben gesondert klären.', cardNote: 'Grüne Karte: MA darf für die geplante Deckung nicht gestrichen sein; andernfalls lokale Grenzversicherung und Umfang vorab prüfen.', emergencyNumbers: [] },
  { code: 'TN', name: 'Tunesien', nonEu: true, toll: 'Motorräder: gebührenpflichtige Autobahnabschnitte möglich; aktuelle Fahrzeugklasse und Bargeldbedarf prüfen.', cost: planningCost, entry: 'Pass, aktuelle Einreiseregeln, Zoll / temporäre Fahrzeugeinfuhr und Halternachweis prüfen. Fährvorgaben beachten.', cardNote: 'Grüne Karte / Länderdeckung TN und Anerkennung prüfen; gegebenenfalls Grenzversicherung organisieren.', emergencyNumbers: [] },
  { code: 'M', name: 'Malta', toll: 'Keine allgemeine Motorrad-Straßenmaut als Planungsannahme; lokale Zufahrts-/Parkregeln und Fähren prüfen.', cost: planningCost },
  { code: 'CY', name: 'Zypern', toll: 'Keine allgemeine Motorrad-Straßenmaut als Planungsannahme. Sonderregeln, Fähren und Versicherung bei Übergängen in den Nordteil prüfen.', cost: planningCost, cardNote: 'Geltungsbereich der Versicherung auf der Insel und bei Übergängen in den Nordteil gesondert bestätigen lassen.' },
]

export function canonicalCountryCode(code: string) {
  const aliases: Record<string, string> = { AT: 'A', AUT: 'A', SI: 'SLO', SVN: 'SLO', HU: 'H', HUN: 'H', BA: 'BIH', ME: 'MNE', RS: 'SRB', XK: 'RKS', XKX: 'RKS', EE: 'EST', LVA: 'LV', LTU: 'LT', CZE: 'CZ', SVK: 'SK', MK: 'NMK', MKD: 'NMK', ALB: 'AL', HRV: 'HR', GRC: 'GR', BGR: 'BG', ROU: 'RO', ES: 'E', ESP: 'E', PT: 'P', PRT: 'P', FR: 'F', FRA: 'F', IT: 'I', ITA: 'I', CHE: 'CH', NOR: 'NO', UK: 'GB', GBR: 'GB', TUR: 'TR', GEO: 'GE', ARM: 'AM', MAR: 'MA', TUN: 'TN', MT: 'M', MLT: 'M', CYP: 'CY' }
  const normalized = code.trim().toUpperCase()
  return aliases[normalized] ?? normalized
}

export const referenceCountries: CountryInfo[] = [...definitions, ...extendedDefinitions.map((definition) => ({ ...definition, planningOnly: true }))].map((definition) => ({
  id: `reference-${definition.code.toLowerCase()}`,
  tripId: COUNTRY_REFERENCE_SCOPE,
  countryCode: definition.code,
  country: definition.name,
  roamingZone: definition.nonEu && !definition.eeaRoaming ? 'WZ3_EXPENSIVE' : 'WZ1_EU',
  roamingWarning: definition.planningOnly
    ? definition.eeaRoaming ? 'Norwegen ist EWR, nicht EU: EU-/EWR-Roaming nach Tarif / Fair-Use prüfen. Schiffs-, Satelliten- und Flugnetze sind nicht eingeschlossen; ungeprüfte Planungsnotiz.'
      : definition.nonEu ? 'Nicht-EU: EU-Roaming gilt nicht automatisch! Konservative Warnzone, keine bestätigte Drillisch-Weltzone / Preisangabe. Tarif und Netz prüfen; Datenroaming und Mailbox vorsorglich deaktivieren.'
        : 'EU-Roaming nach Tarif / Fair-Use prüfen; Schiffs-, Satelliten- und Flugnetze ausnehmen. Ungeprüfte Planungsnotiz.'
    : definition.nonEu ? expensiveWarning : 'Drillisch WZ1 / EU-Inlandskonditionen laut Vorlage. Tarif, Fair-Use und Netzwahl an Nicht-EU-Grenzen prüfen.',
  roamingAndMobile: definition.planningOnly ? 'Tarif, Länderabdeckung und gegebenenfalls lokale SIM / Reise-eSIM vorab prüfen. Keine verifizierten Anbieterpreise hinterlegt.' : definition.nonEu ? simTip : 'EU-Roaming laut Vorlage. Inklusivvolumen und Fair-Use sind tarifabhängig.',
  ...(!definition.planningOnly ? { greenCardRequired: !!definition.nonEu && !definition.kosovo } : {}),
  greenCardNote: definition.kosovo
    ? 'Die Grüne Karte gilt laut Vorlage nicht im Kosovo. Lokale Grenz-Haftpflichtversicherung abschließen: Richtwert ca. 10–15 € für 15 Tage. Aktuelle Anerkennung, Preise und Deckung vorher prüfen.'
    : definition.cardNote ?? (definition.planningOnly ? 'Grüne Karte / Versicherungsnachweis und aktuelle Länderdeckung vorab beim Versicherer bestätigen lassen.' : definition.nonEu ? greenCardNote : 'Keine zusätzliche Grüne-Karte-Pflicht laut Vorlage. Versicherungsnachweis und individuelle Deckung vor Abfahrt prüfen.'),
  creditCardAndCash: creditCardPlanningNote,
  tollMotorcycle: [definition.toll, bipAndGoNote(definition.code)].filter(Boolean).join(' '),
  tollCostEstimate: definition.cost,
  tollsAndVignette: [definition.toll, bipAndGoNote(definition.code)].filter(Boolean).join(' '),
  entryAndDocuments: definition.entry ?? 'Gültiges Reisedokument, Führerschein und Zulassungsbescheinigung Teil I im Original mitführen. Bei fremdem Fahrzeug Nutzungsvollmacht prüfen. Aktuelle Einreiseregeln beim Auswärtigen Amt bestätigen.',
  insuranceAndAdac: 'Haftpflicht, Kasko/Diebstahl, Auslandskrankenversicherung, Rücktransport und ADAC-/Schutzbrief-Länderdeckung individuell bestätigen lassen.',
  emergencyNumbers: definition.emergencyNumbers ?? (definition.code === 'BIH'
    ? [{ label: 'Polizei', number: '122' }, { label: 'Feuerwehr', number: '123' }, { label: 'Rettungsdienst', number: '124' }]
    : [{ label: 'Allgemeiner Notruf (vor Abfahrt prüfen)', number: '112' }]),
  foreignOfficeUrl: `https://www.auswaertiges-amt.de/de/reiseundsicherheit/${definition.adviceUrl ?? 'reise-und-sicherheitshinweise'}`,
  notes: definition.planningOnly ? extendedSourceNote : sourceNote,
}))

export function countryReference(code: string) {
  return referenceCountries.find((country) => country.countryCode === canonicalCountryCode(code))
}

export function completeCountryCatalog(saved: readonly CountryInfo[]) {
  const codes = new Set(saved.map((country) => canonicalCountryCode(country.countryCode)))
  return [...saved, ...referenceCountries.filter((country) => !codes.has(country.countryCode))]
}

export function countryInfoForTrip(code: string, tripId: string, reference = countryReference(code)): CountryInfo {
  const countryCode = canonicalCountryCode(code)
  return {
    ...(reference ?? {
      country: countryCode, roamingWarning: 'Roamingzone unbekannt: Tarif und Netz vor Abreise prüfen, keine Entwarnung.',
      greenCardNote: 'Länderdeckung, Grüne Karte / örtliche Pflichtversicherung noch prüfen.',
      creditCardAndCash: creditCardPlanningNote, tollMotorcycle: 'Motorrad-Maut noch recherchieren.', tollCostEstimate: 'Unbekannt.',
      tollsAndVignette: '', roamingAndMobile: '', entryAndDocuments: 'Einreise- und Fahrzeugdokumente noch recherchieren.',
      insuranceAndAdac: 'Versicherungen und Rücktransport noch prüfen.', emergencyNumbers: [], foreignOfficeUrl: '', notes: 'Eigenes Länderkürzel. Ungeprüfte Planung, keine verifizierten Länderinfos.',
    }),
    id: crypto.randomUUID(), tripId, countryCode,
  }
}
