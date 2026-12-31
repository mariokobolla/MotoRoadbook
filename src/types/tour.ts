import type { EscapeWeatherCache, StageWeatherCache } from '../lib/weather'

/** Local calendar date (YYYY-MM-DD), without UTC conversion. */
export type LocalDate = string
/** Local time at the location (HH:mm). */
export type LocalTime = string
export type Id = string

export interface TravelerProfile {
  greeting: string
  farewell: string
  ridersAndBikes: string
}
export interface JournalEntry { id: Id; date: LocalDate; text: string; source: 'manual' | 'automatic' }
export interface PrologDraft { title: string; text: string }

export type ResearchNoteTag = 'route' | 'accommodation' | 'ferry' | 'culture' | 'region' | 'tech' | 'other'

export interface ResearchNoteRegion {
  lat: number
  lon: number
  radiusKm: number
  label?: string
}

export interface ResearchNote {
  id: Id
  title: string
  tag: ResearchNoteTag
  content: string
  countryCodes?: string[]
  linkedPointIds?: Id[]
  region?: ResearchNoteRegion
  showOnMap?: boolean
  sourceUrl?: string
  createdAt: string
  updatedAt: string
}

export interface Trip {
  id: Id
  name: string
  region: string
  startDate: LocalDate
  endDate: LocalDate
  notes: string
  countryCodes: string[]
  version?: number
  commitMessage?: string
  parentTripName?: string
  parentVersion?: number
  branchedAt?: string
  pearlChain?: PearlChainPlan
  travelerProfile?: TravelerProfile
  emergencyNotes?: string
  escapeWeatherCache?: EscapeWeatherCache
  journalEntries?: JournalEntry[]
  logPlanningChanges?: boolean
  prologDraft?: PrologDraft
  researchNotes?: ResearchNote[]
}

export interface StageCuttingOptions {
  mode: 'distance' | 'drivingTime'
  maxKm: number
  maxDrivingMinutes: number
  averageSpeedKmh: number
  departureTime: LocalTime
  sunsetTime: LocalTime
  sunsetBufferMinutes: number
}

export interface PearlChainPlan {
  pointIds: Id[]
  startPointId?: Id
  endPointId?: Id
  roundtripToStart?: boolean
  cutAfterPointIds: Id[]
  options: StageCuttingOptions
  streetRouting?: PearlChainStreetRouting
}

export type StreetRoutingProfileId = 'moto_smooth' | 'moto_curvy' | 'transit_fast' | 'enduro_gravel'
export type StreetRoutingAvoidOptions = {
  avoidMotorways: boolean
  avoidToll: boolean
  avoidFerries: boolean
  avoidUnpaved: boolean
  avoidTownsAndSignals: boolean
}

export interface StreetRouteCache {
  fromId: Id
  toId: Id
  from: Pick<Routepoint, 'lat' | 'lon'>
  to: Pick<Routepoint, 'lat' | 'lon'>
  profile: StreetRoutingProfileId
  avoid: StreetRoutingAvoidOptions
  distanceKm: number
  geometry: Pick<Routepoint, 'lat' | 'lon'>[]
  engine: 'brouter' | 'brouter_builtin' | 'osrm'
  calculatedAt: string
}

export interface PearlChainStreetRouting {
  defaultProfile: StreetRoutingProfileId
  defaultAvoid: StreetRoutingAvoidOptions
  legOverrides: Record<string, { profile?: StreetRoutingProfileId; avoid?: StreetRoutingAvoidOptions }>
  routes: Record<string, StreetRouteCache>
}

export interface CountryInfo {
  id: Id
  tripId: Id
  countryCode: string
  country: string
  /** Undefined for unknown countries migrated from an older database. */
  roamingZone?: 'WZ1_EU' | 'WZ3_EXPENSIVE'
  roamingWarning: string
  greenCardRequired?: boolean
  greenCardNote: string
  tollMotorcycle: string
  tollCostEstimate: string
  tollsAndVignette: string
  roamingAndMobile: string
  entryAndDocuments: string
  insuranceAndAdac: string
  emergencyNumbers: { label: string; number: string }[]
  foreignOfficeUrl: string
  notes: string
  creditCardAndCash?: string
  countryCheck?: {
    checkedAt: string
    sources: { title: string; url: string }[]
  }
}

export type StageType = 'tour' | 'ferry' | 'rest' | 'roundtrip'

export interface PolarstepsDraft {
  selectedPointIds: Id[]
  anecdotes: string
  tone: 'magazine_humor' | 'photobook_short' | 'adventure'
  motorcycle?: string
  companions?: string
  generatedTitle?: string
  generatedText?: string
  updatedAt?: string
}

export interface FerryInfo {
  operator: string
  route: string
  checkInTime?: LocalTime
  departureTime?: LocalTime
  ticketNumber?: string
  notes: string
}

export interface TrackPoint {
  lat: number
  lon: number
  elevation?: number
}

export interface ImportedTrack {
  name: string
  source: 'track' | 'route'
  distanceSource?: 'street-routing'
  partial?: boolean
  segments: TrackPoint[][]
  distanceKm: number
  importedAt: string
}

export interface Stage {
  id: Id
  tripId: Id
  dayNumber: number
  date: LocalDate
  title: string
  type: StageType
  startAccommodationId?: Id
  endAccommodationId?: Id
  departureTime?: LocalTime
  sunsetTime?: LocalTime
  averageSpeedKmh: number
  estimatedDistanceKm: number
  kurvigerUrl?: string
  ferry?: FerryInfo
  /** Ordered references; a point can be used by multiple stages. */
  routepointIds: Id[]
  notes: string
  polarstepsDraft?: PolarstepsDraft
  importedTrack?: ImportedTrack
  weatherCache?: StageWeatherCache
  dayNotes?: string
  dayRules?: DayRules
}

export type PauseKind = 'coffee' | 'lunch' | 'afternoon'
export interface DayRules {
  latestArrival: LocalTime
  pauseTimes: Record<PauseKind, LocalTime>
  eveningFuelStop: boolean
}

export type AccommodationType = 'hotel' | 'apartment' | 'camping' | 'other'
export type BookingStatus = 'idea' | 'booked' | 'paid'

export interface Accommodation {
  id: Id
  tripId: Id
  name: string
  type: AccommodationType
  address: string
  lat?: number
  lon?: number
  bookingUrl?: string
  bookingNumber?: string
  status: BookingStatus
  notes: string
}

export type RoutepointCategory =
  | 'sight'
  | 'pass'
  | 'fuel'
  | 'food'
  | 'ferry'
  | 'accommodation'
  | 'other'

export interface Routepoint {
  id: Id
  tripId: Id
  name: string
  category: RoutepointCategory
  status?: 'active' | 'parked'
  lat: number
  lon: number
  stayMinutes: number
  description: string
  links: { label: string; url: string }[]
  wikipediaUrl?: string
  googleMapsUrl?: string
  roadSurface?: 'asphalt' | 'mixed' | 'gravel' | 'unknown'
  roadConditionNote?: string
  sourceUrl?: string
  sourceYear?: number
}

export type ChecklistGroup = 'moto_check' | 'documents' | 'tech' | 'clothing' | 'camping' | 'hygiene' | 'food' | 'other'
export type ChecklistPhase = 'weeks_before' | 'days_before' | 'departure_day'
export type ChecklistContext = 'always' | 'camping' | 'ferry' | 'non_eu'

export interface ChecklistItem {
  id: Id
  tripId: Id
  title: string
  group: ChecklistGroup
  phase: ChecklistPhase
  context: ChecklistContext
  checked: boolean
  note?: string
}
