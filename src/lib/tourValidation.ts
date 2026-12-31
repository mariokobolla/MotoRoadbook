import type { Accommodation, ChecklistItem, CountryInfo, ImportedTrack, PearlChainPlan, PearlChainStreetRouting, PolarstepsDraft, ResearchNote, ResearchNoteTag, Routepoint, Stage, StageCuttingOptions, StreetRouteCache, StreetRoutingAvoidOptions, StreetRoutingProfileId, TravelerProfile, Trip } from '../types/tour'
import { validCoordinates, trackDistanceKm } from './geo'
import { optionalHttpUrl, parseIdeaValues } from './ideaImport'
import { addCalendarDays, validateCuttingOptions } from './stageCutter'
import { timeMinutes } from './sunset'
import { object, textValue, numberValue, list, timestamp } from './validation'
import { parseEscapeWeatherCache, parseStageWeatherCache } from './weather'
import { parseDayRules } from './daySchedule'
export { object, textValue, numberValue, list, timestamp } from './validation'

function strings(value: unknown, label: string) { return list(value, label).map((item) => textValue(item, label, true)) }
function choice<const T extends readonly string[]>(value: unknown, values: T, label: string): T[number] {
  if (typeof value !== 'string' || !values.includes(value)) throw new Error(`${label}: erlaubt sind ${values.join(', ')}.`)
  return value as T[number]
}
function date(value: unknown, label: string) {
  const result = textValue(value, label)
  addCalendarDays(result, 0)
  return result
}
function checkUrl(value: string, label: string) { optionalHttpUrl(value, label); return value }
function coordinates(lat: number, lon: number) {
  if (!validCoordinates({ lat, lon })) throw new Error('GPS außerhalb von lat ±90 / lon ±180.')
}

export function parseAccommodation(value: unknown): Accommodation {
  const row = object(value, 'Unterkunft')
  const result: Accommodation = {
    id: textValue(row.id, 'id', true), tripId: textValue(row.tripId, 'tripId', true), name: textValue(row.name, 'Name', true),
    type: choice(row.type, ['hotel', 'apartment', 'camping', 'other'], 'Unterkunftstyp'),
    address: textValue(row.address, 'Adresse'), status: choice(row.status, ['idea', 'booked', 'paid'], 'Buchungsstatus'), notes: textValue(row.notes, 'Notizen'),
  }
  if ((row.lat === undefined) !== (row.lon === undefined)) throw new Error('GPS: lat und lon gemeinsam angeben oder beide leer lassen.')
  if (row.lat !== undefined && row.lon !== undefined) {
    result.lat = numberValue(row.lat, 'lat'); result.lon = numberValue(row.lon, 'lon')
    coordinates(result.lat, result.lon)
  }
  if (row.bookingUrl !== undefined) result.bookingUrl = checkUrl(textValue(row.bookingUrl, 'Buchungs-URL'), 'Buchungs-URL')
  if (row.bookingNumber !== undefined) result.bookingNumber = textValue(row.bookingNumber, 'Buchungsnummer')
  return result
}

export function parseRoutepoint(value: unknown): Routepoint {
  const row = object(value, 'Ziel')
  const idea = parseIdeaValues([row])[0]!
  const result: Routepoint = {
    ...idea, id: textValue(row.id, 'id', true), tripId: textValue(row.tripId, 'tripId', true),
    name: textValue(row.name, 'Name', true), description: textValue(row.description, 'Beschreibung'),
    links: list(row.links, 'Eigene Links').map((item) => {
      const link = object(item, 'Link')
      return { label: textValue(link.label, 'Link-Beschriftung'), url: checkUrl(textValue(link.url, 'Link-URL', true), 'Link-URL') }
    }),
  }
  if (row.status !== undefined) result.status = choice(row.status, ['active', 'parked'], 'Zielstatus')
  if (row.wikipediaUrl !== undefined) result.wikipediaUrl = textValue(row.wikipediaUrl, 'Wikipedia-URL')
  if (row.googleMapsUrl !== undefined) result.googleMapsUrl = checkUrl(textValue(row.googleMapsUrl, 'Maps-URL'), 'Maps-URL')
  if (row.roadSurface !== undefined) result.roadSurface = choice(row.roadSurface, ['asphalt', 'mixed', 'gravel', 'unknown'], 'Straßenbelag')
  if (row.roadConditionNote !== undefined) result.roadConditionNote = textValue(row.roadConditionNote, 'Belagshinweis')
  if (row.sourceUrl !== undefined) result.sourceUrl = checkUrl(textValue(row.sourceUrl, 'Quellen-URL'), 'Quellen-URL')
  if (row.sourceYear !== undefined) {
    result.sourceYear = numberValue(row.sourceYear, 'Quellenjahr', 1900)
    if (!Number.isInteger(result.sourceYear) || result.sourceYear > 9999) throw new Error('Quellenjahr muss eine ganze Jahreszahl sein.')
  }
  return result
}

export function parseImportedTrack(value: unknown): ImportedTrack {
  const row = object(value, 'GPX-Spur')
  const segments = list(row.segments, 'GPX-Segmente').map((item) => {
    const segment = list(item, 'GPX-Segment').map((entry) => {
      const point = object(entry, 'Trackpoint')
      const lat = numberValue(point.lat, 'Trackpoint lat'), lon = numberValue(point.lon, 'Trackpoint lon')
      coordinates(lat, lon)
      return { lat, lon, ...(point.elevation === undefined ? {} : { elevation: numberValue(point.elevation, 'Höhe') }) }
    })
    if (!segment.length) throw new Error('GPX-Segmente dürfen nicht leer sein.')
    return segment
  })
  if (!segments.length) throw new Error('Eine GPX-Spur braucht mindestens ein Segment.')
  const distanceKm = numberValue(row.distanceKm, 'GPX-Distanz', 0)
  const computed = trackDistanceKm(segments)
  const distanceSource = row.distanceSource === undefined ? undefined : choice(row.distanceSource, ['street-routing'], 'Distanzquelle')
  if (row.partial !== undefined && (row.partial !== true || !distanceSource)) throw new Error('Teilrouten sind nur für berechnete Straßenrouten zulässig.')
  if (!distanceSource && Math.abs(distanceKm - computed) > Math.max(1e-8, computed * 1e-10)) throw new Error('Gespeicherte GPX-Distanz passt nicht zu den Trackpoints.')
  if (distanceSource && (distanceKm <= 0 || segments.some((segment) => segment.length < 2))) throw new Error('Eine Straßenroute braucht eine positive Distanz und Liniensegmente.')
  return { name: textValue(row.name, 'Spurname', true), source: choice(row.source, ['track', 'route'], 'GPX-Quelle'), ...(distanceSource ? { distanceSource } : {}), ...(row.partial === true ? { partial: true } : {}), segments, distanceKm, importedAt: timestamp(row.importedAt, 'GPX-Importzeit') }
}

export function parsePolarstepsDraft(value: unknown): PolarstepsDraft {
  const row = object(value, 'Story-Entwurf')
  const result: PolarstepsDraft = {
    selectedPointIds: strings(row.selectedPointIds, 'Story-Ziele'), anecdotes: textValue(row.anecdotes, 'Anekdoten'),
    tone: choice(row.tone, ['magazine_humor', 'photobook_short', 'adventure'], 'Story-Stil'),
  }
  for (const key of ['motorcycle', 'companions', 'generatedTitle', 'generatedText'] as const) if (row[key] !== undefined) result[key] = textValue(row[key], key)
  if (row.updatedAt !== undefined) result.updatedAt = timestamp(row.updatedAt, 'Story-Speicherzeit')
  return result
}

export function parseStage(value: unknown): Stage {
  const row = object(value, 'Etappe')
  const result: Stage = {
    id: textValue(row.id, 'id', true), tripId: textValue(row.tripId, 'tripId', true),
    dayNumber: numberValue(row.dayNumber, 'Tag-Nummer', 1), date: date(row.date, 'Etappendatum'), title: textValue(row.title, 'Etappentitel', true),
    type: choice(row.type, ['tour', 'ferry', 'rest', 'roundtrip'], 'Etappentyp'), averageSpeedKmh: numberValue(row.averageSpeedKmh, 'Geschwindigkeit', 0),
    estimatedDistanceKm: numberValue(row.estimatedDistanceKm, 'Distanz', 0), routepointIds: strings(row.routepointIds, 'Etappenziele'), notes: textValue(row.notes, 'Etappennotizen'),
  }
  if (!Number.isSafeInteger(result.dayNumber)) throw new Error('Tag-Nummer muss ganzzahlig sein.')
  if (result.estimatedDistanceKm > 0 && result.averageSpeedKmh <= 0) throw new Error('Für Fahrstrecken muss die Geschwindigkeit größer als 0 sein.')
  if (result.type === 'rest' && result.estimatedDistanceKm !== 0) throw new Error('Ruhetage müssen 0 km haben.')
  for (const key of ['startAccommodationId', 'endAccommodationId'] as const) if (row[key] !== undefined) result[key] = textValue(row[key], key, true)
  for (const key of ['departureTime', 'sunsetTime'] as const) {
    if (row[key] !== undefined) {
      const time = textValue(row[key], key)
      if (timeMinutes(time) === undefined) throw new Error(`${key}: Uhrzeit im Format HH:mm erforderlich.`)
      result[key] = time
    }
  }
  if (row.kurvigerUrl !== undefined) result.kurvigerUrl = checkUrl(textValue(row.kurvigerUrl, 'Kurviger-URL'), 'Kurviger-URL')
  if (row.ferry !== undefined) {
    const ferry = object(row.ferry, 'Fährdetails')
    result.ferry = { operator: textValue(ferry.operator, 'Fährbetreiber'), route: textValue(ferry.route, 'Fährroute'), notes: textValue(ferry.notes, 'Fährnotizen') }
    for (const key of ['checkInTime', 'departureTime'] as const) if (ferry[key] !== undefined) {
      const time = textValue(ferry[key], key)
      if (timeMinutes(time) === undefined) throw new Error('Ungültige Fährzeit.')
      result.ferry[key] = time
    }
    if (ferry.ticketNumber !== undefined) result.ferry.ticketNumber = textValue(ferry.ticketNumber, 'Ticketnummer')
  }
  if (row.polarstepsDraft !== undefined) result.polarstepsDraft = parsePolarstepsDraft(row.polarstepsDraft)
  if (row.weatherCache !== undefined) result.weatherCache = parseStageWeatherCache(row.weatherCache)
  if (row.dayNotes !== undefined) result.dayNotes = textValue(row.dayNotes, 'Unterwegs-Notiz')
  if (row.dayRules !== undefined) result.dayRules = parseDayRules(row.dayRules)
  if (row.importedTrack !== undefined) {
    result.importedTrack = parseImportedTrack(row.importedTrack)
    const difference = result.estimatedDistanceKm - result.importedTrack.distanceKm
    const tolerance = Math.max(1e-8, result.importedTrack.distanceKm * 1e-10)
    if (result.importedTrack.partial ? difference < -tolerance : Math.abs(difference) > tolerance) throw new Error('Die Etappen-Kilometer passen nicht zur gespeicherten GPX-Distanz.')
  }
  return result
}

function parsePearlChain(value: unknown): PearlChainPlan {
  const row = object(value, 'Perlenkette'), options = object(row.options, 'Schnitt-Richtwerte')
  const checked: StageCuttingOptions = {
    mode: choice(options.mode, ['distance', 'drivingTime'], 'Schnittmodus'),
    maxKm: numberValue(options.maxKm, 'Max. km', 0), maxDrivingMinutes: numberValue(options.maxDrivingMinutes, 'Max. Fahrzeit', 0),
    averageSpeedKmh: numberValue(options.averageSpeedKmh, 'Geschwindigkeit', 0),
    departureTime: textValue(options.departureTime, 'Abfahrt'), sunsetTime: textValue(options.sunsetTime, 'Sonnenuntergang'),
    sunsetBufferMinutes: numberValue(options.sunsetBufferMinutes, 'Puffer', 0),
  }
  validateCuttingOptions(checked)
  const result: PearlChainPlan = { pointIds: strings(row.pointIds, 'Perlenketten-Ziele'), cutAfterPointIds: strings(row.cutAfterPointIds, 'Schnittmarken'), options: checked }
  for (const key of ['startPointId', 'endPointId'] as const) if (row[key] !== undefined) result[key] = textValue(row[key], key, true)
  if (row.streetRouting !== undefined) result.streetRouting = parsePearlChainStreetRouting(row.streetRouting)
  return result
}

function parseStreetAvoidOptions(value: unknown): StreetRoutingAvoidOptions {
  const row = object(value, 'Straßenrouting-Vermeiden')
  const keys = ['avoidMotorways', 'avoidToll', 'avoidFerries', 'avoidUnpaved', 'avoidTownsAndSignals'] as const
  const result = {} as StreetRoutingAvoidOptions
  for (const key of keys) {
    if (typeof row[key] !== 'boolean') throw new Error(`${key}: Wahrheitswert erforderlich.`)
    result[key] = row[key]
  }
  return result
}

function parseStreetRouteCache(value: unknown): StreetRouteCache {
  const row = object(value, 'Straßenroute')
  const from = object(row.from, 'Straßenroute Start'), to = object(row.to, 'Straßenroute Ziel')
  const fromPoint = { lat: numberValue(from.lat, 'Straßenroute Start lat'), lon: numberValue(from.lon, 'Straßenroute Start lon') }
  const toPoint = { lat: numberValue(to.lat, 'Straßenroute Ziel lat'), lon: numberValue(to.lon, 'Straßenroute Ziel lon') }
  coordinates(fromPoint.lat, fromPoint.lon); coordinates(toPoint.lat, toPoint.lon)
  const geometry = list(row.geometry, 'Straßenrouten-Geometrie').map((item) => {
    const point = object(item, 'Straßenrouten-Koordinate')
    const lat = numberValue(point.lat, 'Routenpunkt lat'), lon = numberValue(point.lon, 'Routenpunkt lon')
    coordinates(lat, lon)
    return { lat, lon }
  })
  if (geometry.length < 2) throw new Error('Straßenrouten-Geometrie braucht mindestens zwei Punkte.')
  return {
    fromId: textValue(row.fromId, 'Straßenroute Start-ID', true),
    toId: textValue(row.toId, 'Straßenroute Ziel-ID', true),
    from: fromPoint,
    to: toPoint,
    profile: choice(row.profile, ['moto_smooth', 'moto_curvy', 'transit_fast', 'enduro_gravel'], 'Motorradprofil'),
    avoid: parseStreetAvoidOptions(row.avoid),
    distanceKm: numberValue(row.distanceKm, 'Straßenrouten-Distanz', 0),
    geometry,
    engine: choice(row.engine, ['brouter', 'brouter_builtin', 'osrm'], 'Routing-Quelle'),
    calculatedAt: timestamp(row.calculatedAt, 'Straßenrouten-Berechnungszeit'),
  }
}

function parsePearlChainStreetRouting(value: unknown): PearlChainStreetRouting {
  const row = object(value, 'Perlenketten-Straßenrouting')
  const overrides = object(row.legOverrides, 'Abschnittsprofile')
  const legOverrides: PearlChainStreetRouting['legOverrides'] = {}
  for (const [key, value] of Object.entries(overrides)) {
    const override = object(value, 'Abschnittsprofil')
    const parsed: { profile?: StreetRoutingProfileId; avoid?: StreetRoutingAvoidOptions } = {}
    if (override.profile !== undefined) parsed.profile = choice(override.profile, ['moto_smooth', 'moto_curvy', 'transit_fast', 'enduro_gravel'], 'Abschnittsprofil')
    if (override.avoid !== undefined) parsed.avoid = parseStreetAvoidOptions(override.avoid)
    legOverrides[textValue(key, 'Abschnitts-ID', true)] = parsed
  }
  const routesRecord = object(row.routes, 'Gespeicherte Straßenrouten')
  const routes: PearlChainStreetRouting['routes'] = {}
  for (const [key, value] of Object.entries(routesRecord)) {
    const parsed = parseStreetRouteCache(value)
    if (key !== JSON.stringify([parsed.fromId, parsed.toId])) throw new Error('Straßenrouten-Schlüssel passt nicht zu Start und Ziel.')
    routes[textValue(key, 'Straßenrouten-Schlüssel', true)] = parsed
  }
  return {
    defaultProfile: choice(row.defaultProfile, ['moto_smooth', 'moto_curvy', 'transit_fast', 'enduro_gravel'], 'Standard-Motorradprofil'),
    defaultAvoid: parseStreetAvoidOptions(row.defaultAvoid),
    legOverrides,
    routes,
  }
}

export function parseTravelerProfile(value: unknown): TravelerProfile {
  const row = object(value, 'Tour-Profil')
  return { greeting: textValue(row.greeting, 'Begrüßung'), farewell: textValue(row.farewell, 'Verabschiedung'), ridersAndBikes: textValue(row.ridersAndBikes, 'Fahrer & Bikes', true) }
}

export function parseResearchNote(value: unknown): ResearchNote {
  const row = object(value, 'Recherche-Notiz')
  const result: ResearchNote = {
    id: textValue(row.id, 'Notiz-ID', true),
    title: textValue(row.title, 'Notiz-Titel', true),
    tag: choice(row.tag, ['route', 'accommodation', 'ferry', 'culture', 'region', 'tech', 'other'] satisfies ResearchNoteTag[], 'Notiz-Thema'),
    content: textValue(row.content, 'Notiz-Inhalt'),
    createdAt: timestamp(row.createdAt, 'Notiz-Erstellzeit'),
    updatedAt: timestamp(row.updatedAt, 'Notiz-Änderungszeit'),
  }
  if (row.countryCodes !== undefined) result.countryCodes = strings(row.countryCodes, 'Notiz-Länder')
  if (row.linkedPointIds !== undefined) result.linkedPointIds = strings(row.linkedPointIds, 'Verknüpfte Ziele')
  if (row.showOnMap !== undefined) {
    if (typeof row.showOnMap !== 'boolean') throw new Error('Notiz-Kartenanzeige muss true oder false sein.')
    result.showOnMap = row.showOnMap
  }
  if (row.region !== undefined) {
    const region = object(row.region, 'Notiz-Region')
    const lat = numberValue(region.lat, 'Regions-lat'), lon = numberValue(region.lon, 'Regions-lon')
    coordinates(lat, lon)
    const radiusKm = numberValue(region.radiusKm, 'Regionsradius', 0)
    if (radiusKm <= 0) throw new Error('Regionsradius muss größer als 0 km sein.')
    result.region = { lat, lon, radiusKm }
    if (region.label !== undefined) result.region.label = textValue(region.label, 'Regionsbezeichnung')
  }
  if (row.sourceUrl !== undefined) result.sourceUrl = checkUrl(textValue(row.sourceUrl, 'Notiz-Quelllink'), 'Notiz-Quelllink')
  return result
}

export function parseTrip(value: unknown): Trip {
  const row = object(value, 'Reise')
  const result: Trip = {
    id: textValue(row.id, 'id', true), name: textValue(row.name, 'Reisename', true), region: textValue(row.region, 'Region'),
    startDate: date(row.startDate, 'Reisestart'), endDate: date(row.endDate, 'Reiseende'), notes: textValue(row.notes, 'Reisenotizen'), countryCodes: strings(row.countryCodes, 'Länderliste'),
  }
  if (result.startDate > result.endDate) throw new Error('Reiseende liegt vor dem Start.')
  if (row.version !== undefined) {
    const version = numberValue(row.version, 'Reiseversion', 1)
    if (!Number.isSafeInteger(version)) throw new Error('Reiseversion muss eine positive ganze Zahl sein.')
    result.version = version
  }
  if (row.commitMessage !== undefined) result.commitMessage = textValue(row.commitMessage, 'Versionsnotiz')
  if (row.parentTripName !== undefined) result.parentTripName = textValue(row.parentTripName, 'Vorgänger-Reisename', true)
  if (row.parentVersion !== undefined) {
    const version = numberValue(row.parentVersion, 'Vorgängerversion', 1)
    if (!Number.isSafeInteger(version)) throw new Error('Vorgängerversion muss eine positive ganze Zahl sein.')
    result.parentVersion = version
  }
  if (row.branchedAt !== undefined) result.branchedAt = timestamp(row.branchedAt, 'Abzweig-Zeitpunkt')
  if (row.pearlChain !== undefined) result.pearlChain = parsePearlChain(row.pearlChain)
  if (row.travelerProfile !== undefined) result.travelerProfile = parseTravelerProfile(row.travelerProfile)
  if (row.emergencyNotes !== undefined) result.emergencyNotes = textValue(row.emergencyNotes, 'Notfallnotizen')
  if (row.escapeWeatherCache !== undefined) result.escapeWeatherCache = parseEscapeWeatherCache(row.escapeWeatherCache)
  if (row.journalEntries !== undefined) {
    result.journalEntries = list(row.journalEntries, 'Planungs-Log').map((value) => {
      const entry = object(value, 'Logeintrag')
      return { id: textValue(entry.id, 'Log-ID', true), date: date(entry.date, 'Logdatum'), text: textValue(entry.text, 'Logtext', true), source: choice(entry.source, ['manual', 'automatic'], 'Logquelle') }
    })
    if (new Set(result.journalEntries.map((entry) => entry.id)).size !== result.journalEntries.length) throw new Error('Planungs-Log enthält doppelte IDs.')
  }
  if (row.logPlanningChanges !== undefined) {
    if (typeof row.logPlanningChanges !== 'boolean') throw new Error('Automatisches Planungs-Log muss true oder false sein.')
    result.logPlanningChanges = row.logPlanningChanges
  }
  if (row.prologDraft !== undefined) {
    const draft = object(row.prologDraft, 'Prolog-Entwurf')
    result.prologDraft = { title: textValue(draft.title, 'Prolog-Titel'), text: textValue(draft.text, 'Prolog-Text') }
  }
  if (row.researchNotes !== undefined) {
    result.researchNotes = list(row.researchNotes, 'Recherche-Notizen').map(parseResearchNote)
    if (new Set(result.researchNotes.map((note) => note.id)).size !== result.researchNotes.length) throw new Error('Recherche-Notizen enthalten doppelte IDs.')
  }
  return result
}

export function parseCountryInfo(value: unknown): CountryInfo {
  const row = object(value, 'Länderinfo')
  const result: CountryInfo = {
    id: textValue(row.id, 'id', true), tripId: textValue(row.tripId, 'tripId', true),
    countryCode: textValue(row.countryCode, 'Ländercode', true), country: textValue(row.country, 'Land', true),
    roamingWarning: textValue(row.roamingWarning, 'Roaming-Warnung'), greenCardNote: textValue(row.greenCardNote, 'Grüne Karte'),
    tollMotorcycle: textValue(row.tollMotorcycle, 'Motorrad-Maut'), tollCostEstimate: textValue(row.tollCostEstimate, 'Mautkosten'),
    tollsAndVignette: textValue(row.tollsAndVignette, 'Mautnotiz'), roamingAndMobile: textValue(row.roamingAndMobile, 'Mobilfunknotiz'),
    entryAndDocuments: textValue(row.entryAndDocuments, 'Einreise'), insuranceAndAdac: textValue(row.insuranceAndAdac, 'Versicherung'),
    emergencyNumbers: list(row.emergencyNumbers, 'Notrufnummern').map((item) => {
      const entry = object(item, 'Notruf')
      return { label: textValue(entry.label, 'Notruf-Bezeichnung'), number: textValue(entry.number, 'Notrufnummer', true) }
    }),
    foreignOfficeUrl: checkUrl(textValue(row.foreignOfficeUrl, 'Auswärtiges Amt'), 'Auswärtiges Amt'), notes: textValue(row.notes, 'Ländernotizen'),
  }
  if (row.roamingZone !== undefined) result.roamingZone = choice(row.roamingZone, ['WZ1_EU', 'WZ3_EXPENSIVE'], 'Roamingzone')
  if (row.creditCardAndCash !== undefined) result.creditCardAndCash = textValue(row.creditCardAndCash, 'Kreditkarte & Bargeld')
  if (row.countryCheck !== undefined) {
    const check = object(row.countryCheck, 'Länderprüfung')
    result.countryCheck = {
      checkedAt: timestamp(check.checkedAt, 'Prüfdatum'),
      sources: list(check.sources, 'Prüfquellen').map((value) => {
        const source = object(value, 'Prüfquelle')
        return {
          title: textValue(source.title, 'Prüfquellentitel', true),
          url: checkUrl(textValue(source.url, 'Prüfquellen-URL', true), 'Prüfquellen-URL'),
        }
      }),
    }
  }
  if (row.greenCardRequired !== undefined) {
    if (typeof row.greenCardRequired !== 'boolean') throw new Error('greenCardRequired muss true oder false sein.')
    result.greenCardRequired = row.greenCardRequired
  }
  return result
}

export function parseChecklistItem(value: unknown): ChecklistItem {
  const row = object(value, 'Checklisten-Eintrag')
  if (typeof row.checked !== 'boolean') throw new Error('Checklisten-Status muss true oder false sein.')
  return {
    id: textValue(row.id, 'id', true), tripId: textValue(row.tripId, 'tripId', true), title: textValue(row.title, 'Titel', true).trim(),
    group: choice(row.group, ['moto_check', 'documents', 'tech', 'clothing', 'camping', 'hygiene', 'food', 'other'], 'Checklisten-Gruppe'),
    phase: choice(row.phase, ['weeks_before', 'days_before', 'departure_day'], 'Zeitphase'),
    context: choice(row.context, ['always', 'camping', 'ferry', 'non_eu'], 'Kontext'), checked: row.checked,
    ...(row.note === undefined ? {} : { note: textValue(row.note, 'Notiz') }),
  }
}
