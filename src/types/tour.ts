/** Local calendar date (YYYY-MM-DD), without UTC conversion. */
export type LocalDate = string
/** Local time at the location (HH:mm). */
export type LocalTime = string
export type Id = string

export interface Trip {
  id: Id
  name: string
  region: string
  startDate: LocalDate
  endDate: LocalDate
  notes: string
  countryCodes: string[]
  pearlChain?: PearlChainPlan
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
  cutAfterPointIds: Id[]
  options: StageCuttingOptions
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
  lat: number
  lon: number
  stayMinutes: number
  description: string
  links: { label: string; url: string }[]
  wikipediaUrl?: string
  googleMapsUrl?: string
}
