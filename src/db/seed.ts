import type { Accommodation, CountryInfo, Routepoint, Stage, Trip } from '../types/tour'

const tripId = 'balkan-test-tour'

export const seedTrip: Trip = {
  id: tripId,
  name: 'Balkan Test-Tour',
  region: 'Balkan',
  startDate: '2026-09-21',
  endDate: '2026-09-27',
  countryCodes: ['HR', 'BA', 'ME'],
  notes: 'Eine Woche zwischen Adria und Bergpässen. Kleine Straßen, Zeit für Kaffee und genug Luft für spontane Abstecher.\n\nBeispielplanung: Unterkünfte und Buchungsdaten sind fiktiv. Vor der Abfahrt Wetter, Straßen, Fährzeiten und Einreisebedingungen prüfen. Reise- und Tarifhinweise sind keine verifizierte Reiseberatung.',
}

export const seedCountries: CountryInfo[] = [
  {
    id: 'country-hr', tripId, countryCode: 'HR', country: 'Kroatien',
    tollsAndVignette: 'Streckenmaut auf Autobahnen einplanen. Aktuelle Motorrad-Kategorie und Gebühren beim Betreiber prüfen.',
    roamingAndMobile: 'EU-Roaming: Fair-Use-Regeln und den eigenen Tarif prüfen. Vorsicht bei Netzen benachbarter Nicht-EU-Länder.',
    entryAndDocuments: 'Gültiges Reisedokument, Führerschein und Zulassungsbescheinigung mitnehmen. Aktuelle Regeln beim Auswärtigen Amt prüfen.',
    insuranceAndAdac: 'Geltungsbereich von Haftpflicht, Kasko, Auslandskrankenversicherung und Schutzbrief vorab bestätigen lassen.',
    emergencyNumbers: [{ label: 'Europäischer Notruf', number: '112' }],
    foreignOfficeUrl: 'https://www.auswaertiges-amt.de/de/reiseundsicherheit/kroatiensicherheit-210072',
    notes: 'Ungeprüfte Planungsnotizen nach der beigefügten Reisevorlage. Keine verbindlichen Gebühren- oder Tarifangaben.',
  },
  {
    id: 'country-ba', tripId, countryCode: 'BA', country: 'Bosnien-Herzegowina',
    tollsAndVignette: 'Maut auf Autobahnabschnitten möglich. Zahlungsmittel und aktuelle Gebühren vorab prüfen.',
    roamingAndMobile: 'Nicht Teil des EU-Roamings. Datenroaming vor der Grenze ausschalten oder passendes Paket aktivieren.',
    entryAndDocuments: 'Aktuelle Einreisebedingungen und benötigte Fahrzeugpapiere prüfen. Bei fremdem Fahrzeug an eine Vollmacht denken.',
    insuranceAndAdac: 'Versicherungsdeckung und benötigten Nachweis direkt beim Versicherer erfragen. Schutzbrief auf Länderdeckung prüfen.',
    emergencyNumbers: [
      { label: 'Polizei', number: '122' },
      { label: 'Feuerwehr', number: '123' },
      { label: 'Rettungsdienst', number: '124' },
    ],
    foreignOfficeUrl: 'https://www.auswaertiges-amt.de/de/reiseundsicherheit/bosnienundherzegowinasicherheit-207694',
    notes: 'Ungeprüfte Planungsnotizen. Auf markierten Wegen bleiben; aktuelle Sicherheitshinweise vor der Reise offline sichern.',
  },
  {
    id: 'country-me', tripId, countryCode: 'ME', country: 'Montenegro',
    tollsAndVignette: 'Gebühren für einzelne Autobahnabschnitte und Tunnel möglich. Route und aktuelle Preise prüfen.',
    roamingAndMobile: 'Kein reguläres EU-Roaming. Regionale eSIM oder lokale SIM prüfen; enthaltenes Roaming ist anbieterabhängig.',
    entryAndDocuments: 'Reisedokumente, Fahrzeugpapiere und aktuelle Einreisebedingungen vor Abfahrt prüfen.',
    insuranceAndAdac: 'Deckung für Montenegro, Pannenhilfe und Rücktransport schriftlich bestätigen lassen.',
    emergencyNumbers: [{ label: 'Allgemeiner Notruf', number: '112' }],
    foreignOfficeUrl: 'https://www.auswaertiges-amt.de/de/reiseundsicherheit/montenegrosicherheit-216330',
    notes: 'Ungeprüfte Planungsnotizen. Im Durmitor Wetterumschwünge und eingeschränkte Mobilfunkabdeckung einplanen.',
  },
]

export const seedAccommodations: Accommodation[] = [
  { id: 'stay-dubrovnik', tripId, name: 'Gästehaus Dubrovnik', type: 'apartment', address: 'Dubrovnik, Kroatien (Beispiel)', lat: 42.6507, lon: 18.0944, status: 'idea', notes: 'Fiktive Unterkunft. Sicheren Motorradstellplatz suchen.' },
  { id: 'stay-mostar', tripId, name: 'Altstadt-Apartment Mostar', type: 'apartment', address: 'Mostar, Bosnien-Herzegowina (Beispiel)', lat: 43.3373, lon: 17.815, status: 'idea', notes: 'Fiktive Unterkunft, noch nicht gebucht.' },
  { id: 'stay-sarajevo', tripId, name: 'Stadthotel Sarajevo', type: 'hotel', address: 'Sarajevo, Bosnien-Herzegowina (Beispiel)', lat: 43.8563, lon: 18.4131, status: 'idea', notes: 'Fiktive Unterkunft, noch nicht gebucht.' },
  { id: 'stay-zabljak', tripId, name: 'Bergcamp Žabljak', type: 'camping', address: 'Žabljak, Montenegro (Beispiel)', lat: 43.1555, lon: 19.1226, status: 'idea', notes: 'Fiktive Unterkunft. Zwei Nächte als Basis für die Panoramarunde.' },
  { id: 'stay-kotor', tripId, name: 'Gästehaus an der Bucht', type: 'apartment', address: 'Kotor, Montenegro (Beispiel)', lat: 42.4247, lon: 18.7712, status: 'idea', notes: 'Fiktive Unterkunft, noch nicht gebucht.' },
  { id: 'stay-herceg', tripId, name: 'Küstenhotel Herceg Novi', type: 'hotel', address: 'Herceg Novi, Montenegro (Beispiel)', lat: 42.4531, lon: 18.5375, status: 'idea', notes: 'Fiktive Unterkunft. Zwei Nächte zum Ausklang.' },
]

export const seedRoutepoints: Routepoint[] = [
  {
    id: 'point-stari-most', tripId, name: 'Stari Most', category: 'sight',
    lat: 43.3373, lon: 17.8148, stayMinutes: 60,
    description: 'Die alte Brücke und die Gassen von Mostar entdecken. Zeit für einen bosnischen Kaffee am Fluss lassen.',
    links: [], wikipediaUrl: 'https://de.wikipedia.org/wiki/Stari_most',
    googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=43.3373,17.8148',
  },
  {
    id: 'point-blagaj', tripId, name: 'Quelle der Buna', category: 'sight',
    lat: 43.2564, lon: 17.903, stayMinutes: 45,
    description: 'Ein kurzer Abstecher zur smaragdgrünen Karstquelle bei Blagaj, direkt unter der Felswand.',
    links: [], wikipediaUrl: 'https://de.wikipedia.org/wiki/Buna_(Neretva)',
    googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=43.2564,17.903',
  },
  {
    id: 'point-sarajevo', tripId, name: 'Baščaršija', category: 'food',
    lat: 43.8591, lon: 18.4314, stayMinutes: 90,
    description: 'Zu Fuß durch Sarajevos alten Basar und zum Abendessen einkehren. Das Motorrad bleibt an der Unterkunft.',
    links: [], googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=43.8591,18.4314',
  },
  {
    id: 'point-piva', tripId, name: 'Piva-Schlucht', category: 'sight',
    lat: 43.1689, lon: 18.85, stayMinutes: 30,
    description: 'Türkisblaues Wasser, steile Felsen und Tunnel. Nur an sicheren Haltebuchten für Fotos anhalten.',
    links: [], googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=43.1689,18.85',
  },
  {
    id: 'point-sedlo', tripId, name: 'Sedlo-Pass', category: 'pass',
    lat: 43.1003, lon: 19.0505, stayMinutes: 30,
    description: 'Die große Durmitor-Panoramarunde: schmale Straßen, weite Bergwiesen und ein Pass auf rund 1.900 Metern.',
    links: [], wikipediaUrl: 'https://de.wikipedia.org/wiki/Durmitor',
    googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=43.1003,19.0505',
  },
  {
    id: 'point-fuel', tripId, name: 'Tankstopp Žabljak', category: 'fuel',
    lat: 43.1555, lon: 19.1226, stayMinutes: 15,
    description: 'Vor der Bergstrecke volltanken. Konkrete Tankstelle und Öffnungszeiten vor Ort prüfen.',
    links: [],
  },
  {
    id: 'point-kotor', tripId, name: 'Bucht von Kotor', category: 'sight',
    lat: 42.4247, lon: 18.7712, stayMinutes: 60,
    description: 'Von den Bergen ans Meer. An der Bucht ankommen und am Wasser den Tag ausklingen lassen.',
    links: [], wikipediaUrl: 'https://de.wikipedia.org/wiki/Bucht_von_Kotor',
    googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=42.4247,18.7712',
  },
  {
    id: 'point-ferry', tripId, name: 'Fähre Kamenari', category: 'ferry',
    lat: 42.4667, lon: 18.675, stayMinutes: 30,
    description: 'Die Bucht von Lepetane nach Kamenari queren. Betrieb und Wartezeit aktuell prüfen.',
    links: [], googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=42.4667,18.675',
  },
  {
    id: 'point-lovcen', tripId, name: 'Lovćen-Nationalpark', category: 'pass',
    lat: 42.3997, lon: 18.835, stayMinutes: 60,
    description: 'Eine Idee für einen zusätzlichen Abstecher: Serpentinen und Aussicht über die Bucht. Noch keiner Etappe zugeordnet.',
    links: [], wikipediaUrl: 'https://de.wikipedia.org/wiki/Lov%C4%87en',
  },
]

export const seedStages: Stage[] = [
  {
    id: 'stage-1', tripId, dayNumber: 1, date: '2026-09-21',
    title: 'Von der Adria nach Mostar', type: 'tour',
    startAccommodationId: 'stay-dubrovnik', endAccommodationId: 'stay-mostar',
    departureTime: '09:00', averageSpeedKmh: 45, estimatedDistanceKm: 145,
    routepointIds: ['point-blagaj', 'point-stari-most'],
    notes: 'Grenzübertritt mit Zeitpuffer planen. Am Nachmittag zu Fuß in die Altstadt.',
  },
  {
    id: 'stage-2', tripId, dayNumber: 2, date: '2026-09-22',
    title: 'Entlang der Neretva', type: 'tour',
    startAccommodationId: 'stay-mostar', endAccommodationId: 'stay-sarajevo',
    departureTime: '09:30', averageSpeedKmh: 45, estimatedDistanceKm: 130,
    routepointIds: ['point-sarajevo'], notes: 'Landstraßen bevorzugen und Zeit für Pausen am Fluss einplanen.',
  },
  {
    id: 'stage-3', tripId, dayNumber: 3, date: '2026-09-23',
    title: 'Durch die Piva-Schlucht', type: 'tour',
    startAccommodationId: 'stay-sarajevo', endAccommodationId: 'stay-zabljak',
    departureTime: '08:30', averageSpeedKmh: 40, estimatedDistanceKm: 185,
    routepointIds: ['point-piva'], notes: 'Längere Bergetappe mit Grenzübertritt. Früh losfahren; Distanzen sind grobe Planwerte.',
  },
  {
    id: 'stage-4', tripId, dayNumber: 4, date: '2026-09-24',
    title: 'Eine Runde Durmitor', type: 'roundtrip',
    startAccommodationId: 'stay-zabljak', endAccommodationId: 'stay-zabljak',
    departureTime: '09:00', averageSpeedKmh: 30, estimatedDistanceKm: 85,
    routepointIds: ['point-fuel', 'point-sedlo'], notes: 'Ohne Gepäck auf die Panoramarunde. Wetter und Befahrbarkeit des Passes prüfen.',
  },
  {
    id: 'stage-5', tripId, dayNumber: 5, date: '2026-09-25',
    title: 'Die Berge im Rückspiegel', type: 'tour',
    startAccommodationId: 'stay-zabljak', endAccommodationId: 'stay-kotor',
    departureTime: '09:00', averageSpeedKmh: 40, estimatedDistanceKm: 165,
    routepointIds: ['point-kotor'], notes: 'Kurvenreich hinunter zur Küste. Entspannt an der Bucht ankommen.',
  },
  {
    id: 'stage-6', tripId, dayNumber: 6, date: '2026-09-26',
    title: 'Mit der Fähre über die Bucht', type: 'ferry',
    startAccommodationId: 'stay-kotor', endAccommodationId: 'stay-herceg',
    departureTime: '10:00', averageSpeedKmh: 35, estimatedDistanceKm: 55,
    routepointIds: ['point-ferry'],
    ferry: {
      operator: 'Betreiber noch prüfen', route: 'Lepetane → Kamenari',
      checkInTime: '11:00', departureTime: '11:30',
      notes: 'Nur beispielhaftes Zeitfenster, kein bestätigter Fahrplan. Ticket vor Ort organisieren.',
    },
    notes: 'Kurze Küstenetappe. Die Fährzeiten sind Platzhalter für die Planung.',
  },
  {
    id: 'stage-7', tripId, dayNumber: 7, date: '2026-09-27',
    title: 'Ein Tag am Meer', type: 'rest',
    startAccommodationId: 'stay-herceg', endAccommodationId: 'stay-herceg',
    averageSpeedKmh: 0, estimatedDistanceKm: 0, routepointIds: [],
    notes: 'Motorrad stehen lassen, schwimmen gehen und die nächste Reise träumen.',
  },
]
