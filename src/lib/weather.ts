import type { Accommodation, Routepoint, Stage } from '../types/tour'
import { validCoordinates, type Coordinates } from './geo'
import { addCalendarDays } from './stageCutter'
import { list, numberValue, object, textValue, timestamp } from './validation'
import { localCalendarDate } from './booking'

export const compassDirections = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'] as const
export type CompassDirection = typeof compassDirections[number]
export interface WeatherDay {
  date: string
  code: number | null
  minC: number | null
  maxC: number | null
  rainMm: number | null
  windKmh: number | null
  gustKmh: number | null
}
export interface WeatherHour {
  time: string
  temperatureC: number | null
  rainMm: number | null
  windKmh: number | null
  code: number | null
}
export interface StageWeatherCache {
  location: Coordinates
  fetchedAt: string
  timezone: string
  utcOffsetSeconds: number
  days: WeatherDay[]
  hours: WeatherHour[]
}
export interface EscapeDestination extends Coordinates { direction: CompassDirection }
export interface EscapeReading {
  point: EscapeDestination
  rainMm: number | null
  gustKmh: number | null
  minC: number | null
  maxC: number | null
}
export interface EscapeWeatherCache {
  origin: Coordinates
  radiusKm: number
  fetchedAt: string
  startAt: string
  endAt: string
  readings: EscapeReading[]
}
export function parseCoordinates(value: unknown): Coordinates {
  const row = object(value, 'Wetter-GPS')
  const location = { lat: numberValue(row.lat, 'Breitengrad'), lon: numberValue(row.lon, 'Längengrad') }
  if (!validCoordinates(location)) throw new Error('Ungültige Wetter-Koordinaten.')
  return location
}
const nullable = (value: unknown, label: string, minimum = -Infinity) => value === null ? null : numberValue(value, label, minimum)
function code(value: unknown) {
  const result = nullable(value, 'Wettercode', 0)
  if (result !== null && (!Number.isInteger(result) || result > 99)) throw new Error('Ungültiger Wettercode.')
  return result
}
function weatherDay(value: unknown): WeatherDay {
  const row = object(value, 'Tagesprognose'), date = textValue(row.date, 'Prognosedatum')
  addCalendarDays(date, 0)
  const day = { date, code: code(row.code), minC: nullable(row.minC, 'Minimum'), maxC: nullable(row.maxC, 'Maximum'), rainMm: nullable(row.rainMm, 'Niederschlag', 0), windKmh: nullable(row.windKmh, 'Wind', 0), gustKmh: nullable(row.gustKmh, 'Böen', 0) }
  if (day.minC !== null && day.maxC !== null && day.minC > day.maxC) throw new Error('Wetterminimum liegt über dem Maximum.')
  return day
}
export function parseStageWeatherCache(value: unknown): StageWeatherCache {
  const row = object(value, 'Wettercache')
  const days = list(row.days, 'Wettertage').map(weatherDay)
  if (!days.length || days.length > 16 || days.some((day, index) => index > 0 && day.date !== addCalendarDays(days[index - 1]!.date, 1))) throw new Error('Wettertage müssen fortlaufend sein (maximal 16).')
  const hours = list(row.hours, 'Wetterstunden').map((value): WeatherHour => {
    const hour = object(value, 'Wetterstunde'), time = textValue(hour.time, 'Ortszeit')
    if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):00$/.test(time)) throw new Error('Ungültige Wetter-Ortszeit.')
    addCalendarDays(time.slice(0, 10), 0)
    return { time, temperatureC: nullable(hour.temperatureC, 'Temperatur'), rainMm: nullable(hour.rainMm, 'Niederschlag', 0), windKmh: nullable(hour.windKmh, 'Wind', 0), code: code(hour.code) }
  })
  if (!hours.length || hours.length > 384 || hours.some((hour, index) => index > 0 && Date.parse(`${hour.time}Z`) - Date.parse(`${hours[index - 1]!.time}Z`) !== 3_600_000)) throw new Error('Wetterstunden müssen lückenlos und stündlich sein.')
  const timezone = textValue(row.timezone, 'Zeitzone', true)
  try { new Intl.DateTimeFormat('de-DE', { timeZone: timezone }).format(0) } catch (error) { throw new Error('Unbekannte Wetter-Zeitzone.', { cause: error }) }
  const utcOffsetSeconds = numberValue(row.utcOffsetSeconds, 'UTC-Versatz')
  if (!Number.isInteger(utcOffsetSeconds) || Math.abs(utcOffsetSeconds) > 86400) throw new Error('Ungültiger UTC-Versatz.')
  return { location: parseCoordinates(row.location), fetchedAt: timestamp(row.fetchedAt, 'Wetterabruf'), timezone, utcOffsetSeconds, days, hours }
}
function column(row: Record<string, unknown>, key: string, length: number) {
  const values = list(row[key], key)
  if (values.length !== length) throw new Error(`Open-Meteo: ${key} hat nicht die erwartete Länge.`)
  return values
}
function units(value: unknown, expected: Record<string, string>) {
  const row = object(value, 'Open-Meteo-Einheiten')
  for (const [key, unit] of Object.entries(expected)) if (row[key] !== unit) throw new Error(`Open-Meteo: unerwartete Einheit für ${key}.`)
}
export function parseOpenMeteoResponse(value: unknown, location: Coordinates, fetchedAt = new Date().toISOString()): StageWeatherCache {
  const row = object(value, 'Open-Meteo'), daily = object(row.daily, 'Tageswerte'), hourly = object(row.hourly, 'Stundenwerte')
  units(row.daily_units, { time: 'iso8601', temperature_2m_min: '°C', temperature_2m_max: '°C', precipitation_sum: 'mm', wind_speed_10m_max: 'km/h', wind_gusts_10m_max: 'km/h', weather_code: 'wmo code' })
  units(row.hourly_units, { time: 'iso8601', temperature_2m: '°C', precipitation: 'mm', wind_speed_10m: 'km/h', weather_code: 'wmo code' })
  const dates = list(daily.time, 'Tageszeiten'), times = list(hourly.time, 'Stundenzeiten')
  const [codes, min, max, rain, wind, gust] = ['weather_code', 'temperature_2m_min', 'temperature_2m_max', 'precipitation_sum', 'wind_speed_10m_max', 'wind_gusts_10m_max'].map((key) => column(daily, key, dates.length))
  const [temperatures, rains, winds, hourCodes] = ['temperature_2m', 'precipitation', 'wind_speed_10m', 'weather_code'].map((key) => column(hourly, key, times.length))
  return parseStageWeatherCache({
    location, fetchedAt, timezone: row.timezone, utcOffsetSeconds: row.utc_offset_seconds,
    days: dates.map((date, index) => ({ date, code: codes![index], minC: min![index], maxC: max![index], rainMm: rain![index], windKmh: wind![index], gustKmh: gust![index] })),
    hours: times.map((time, index) => ({ time, temperatureC: temperatures![index], rainMm: rains![index], windKmh: winds![index], code: hourCodes![index] })),
  })
}
export function forecastAvailable(date: string, now = new Date()) {
  addCalendarDays(date, 0)
  const today = localCalendarDate(now)
  return date >= today && date <= addCalendarDays(today, 15)
}
export function stageWeatherLocation(stage: Stage, points: Routepoint[], stays: Accommodation[]): (Coordinates & { name: string }) | undefined {
  const end = stays.find((stay) => stay.tripId === stage.tripId && stay.id === stage.endAccommodationId)
  if (end?.lat !== undefined && end.lon !== undefined && validCoordinates({ lat: end.lat, lon: end.lon })) return { lat: end.lat, lon: end.lon, name: end.name }
  const point = stage.routepointIds.map((id) => points.find((point) => point.id === id && point.tripId === stage.tripId)).filter((point) => point !== undefined).at(-1)
  if (point) return { lat: point.lat, lon: point.lon, name: point.name }
  const start = stays.find((stay) => stay.tripId === stage.tripId && stay.id === stage.startAccommodationId)
  if (start?.lat !== undefined && start.lon !== undefined && validCoordinates({ lat: start.lat, lon: start.lon })) return { lat: start.lat, lon: start.lon, name: start.name }
  return undefined
}
export function weatherLinks(location: Coordinates, name: string) {
  parseCoordinates(location)
  const slug = name.trim().toLocaleLowerCase('de-DE').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return { windy: `https://www.windy.com/?rain,${location.lat},${location.lon},8`, wetterOnline: `https://www.wetteronline.de/wetter/${slug}` }
}
export function escapeDestinations(origin: Coordinates, radiusKm: number): EscapeDestination[] {
  parseCoordinates(origin)
  if (!Number.isFinite(radiusKm) || radiusKm < 1 || radiusKm > 1000) throw new Error('Wetter-Radius muss zwischen 1 und 1000 km liegen.')
  const radians = (degrees: number) => degrees * Math.PI / 180
  const lat = radians(origin.lat), lon = radians(origin.lon), distance = radiusKm / 6371.0088
  return compassDirections.map((direction, index) => {
    const bearing = radians(index * 45)
    const toLat = Math.asin(Math.max(-1, Math.min(1, Math.sin(lat) * Math.cos(distance) + Math.cos(lat) * Math.sin(distance) * Math.cos(bearing))))
    const toLon = lon + Math.atan2(Math.sin(bearing) * Math.sin(distance) * Math.cos(lat), Math.cos(distance) - Math.sin(lat) * Math.sin(toLat))
    return { direction, lat: toLat * 180 / Math.PI, lon: ((toLon * 180 / Math.PI + 540) % 360) - 180 }
  })
}
export function parseEscapeWeatherCache(value: unknown): EscapeWeatherCache {
  const row = object(value, 'Richtungswetter'), origin = parseCoordinates(row.origin), radiusKm = numberValue(row.radiusKm, 'Radius')
  const destinations = escapeDestinations(origin, radiusKm)
  const startAt = timestamp(row.startAt, 'Beginn'), endAt = timestamp(row.endAt, 'Ende')
  if (Date.parse(endAt) - Date.parse(startAt) !== 48 * 3_600_000) throw new Error('Der Vergleich benötigt ein gemeinsames 48-Stunden-Fenster.')
  const readings = list(row.readings, 'Richtungen').map((value): EscapeReading => {
    const reading = object(value, 'Richtungsprognose'), point = object(reading.point, 'Zielpunkt')
    const expected = destinations.find((destination) => destination.direction === point.direction)
    const coordinates = parseCoordinates(point)
    if (!expected || Math.abs(expected.lat - coordinates.lat) > 1e-8 || Math.abs(expected.lon - coordinates.lon) > 1e-8) throw new Error('Wetter-Zielpunkt passt nicht zu Ursprung und Radius.')
    const result = { point: expected, rainMm: nullable(reading.rainMm, '48-h-Niederschlag', 0), gustKmh: nullable(reading.gustKmh, 'Max. Böen', 0), minC: nullable(reading.minC, 'Minimum'), maxC: nullable(reading.maxC, 'Maximum') }
    if (result.minC !== null && result.maxC !== null && result.minC > result.maxC) throw new Error('Temperaturbereich ist ungültig.')
    return result
  })
  if (readings.length !== 8 || new Set(readings.map((reading) => reading.point.direction)).size !== 8) throw new Error('Acht eindeutige Himmelsrichtungen erforderlich.')
  return { origin, radiusKm, fetchedAt: timestamp(row.fetchedAt, 'Wetterabruf'), startAt, endAt, readings }
}
export function parseEscapeResponse(value: unknown, origin: Coordinates, radiusKm: number, fetchedAt = new Date().toISOString()): EscapeWeatherCache {
  const responses = list(value, 'Open-Meteo-Batch')
  if (responses.length !== 8) throw new Error('Open-Meteo muss alle acht Richtungen liefern.')
  const points = escapeDestinations(origin, radiusKm)
  const rows = responses.map((response) => object(response, 'Open-Meteo-Richtung'))
  const hasIds = rows.some((row) => row.location_id !== undefined)
  if (hasIds && (new Set(rows.map((row) => row.location_id)).size !== 8 || rows.some((row) => !Number.isInteger(row.location_id) || Number(row.location_id) < 0 || Number(row.location_id) > 7))) throw new Error('Open-Meteo hat ungültige Ortszuordnungen geliefert.')
  let start: number | undefined
  const readings = rows.map((row, index): EscapeReading => {
    units(row.hourly_units, { time: 'unixtime', precipitation: 'mm', wind_gusts_10m: 'km/h', temperature_2m: '°C' })
    const hourly = object(row.hourly, 'Stundenwerte'), times = list(hourly.time, 'Stundenzeiten').map((time) => numberValue(time, 'UTC-Sekunden', 0))
    if (times.length !== 49 || times.some((time, index) => !Number.isInteger(time) || time % 3600 !== 0 || (index > 0 && time - times[index - 1]! !== 3600))) throw new Error('Für volle 48 Stunden werden 49 lückenlose Stundenstempel benötigt.')
    start ??= times[0]!
    if (start !== times[0]) throw new Error('Die Richtungen haben unterschiedliche Prognosefenster.')
    const rain = column(hourly, 'precipitation', 49).slice(1).map((value) => nullable(value, 'Niederschlag', 0))
    const gust = column(hourly, 'wind_gusts_10m', 49).slice(1).map((value) => nullable(value, 'Böen', 0))
    const temperatures = column(hourly, 'temperature_2m', 49).map((value) => nullable(value, 'Temperatur'))
    return {
      point: points[hasIds ? Number(row.location_id) : index]!,
      // Precipitation is the preceding hour's sum; the initial timestamp is not part of this window.
      rainMm: rain.includes(null) ? null : rain.reduce<number>((sum, value) => sum + value!, 0),
      gustKmh: gust.includes(null) ? null : Math.max(...gust.filter((value) => value !== null)),
      minC: temperatures.includes(null) ? null : Math.min(...temperatures.filter((value) => value !== null)),
      maxC: temperatures.includes(null) ? null : Math.max(...temperatures.filter((value) => value !== null)),
    }
  })
  const startAt = new Date(start! * 1000).toISOString()
  return parseEscapeWeatherCache({ origin, radiusKm, fetchedAt, startAt, endAt: new Date((start! + 48 * 3600) * 1000).toISOString(), readings })
}
export function rankEscapeWeather(cache: EscapeWeatherCache, preferred?: CompassDirection) {
  return cache.readings.map((reading) => {
    const complete = reading.rainMm !== null && reading.gustKmh !== null && reading.minC !== null && reading.maxC !== null
    const score = complete ? reading.rainMm! * 10 + reading.gustKmh! + Math.max(0, 5 - reading.minC!) * 8 : Infinity
    return { ...reading, complete, score }
  }).sort((a, b) => a.score - b.score || Number(b.point.direction === preferred) - Number(a.point.direction === preferred) || compassDirections.indexOf(a.point.direction) - compassDirections.indexOf(b.point.direction))
}
async function requestWeather(parameters: URLSearchParams, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController(), cancel = () => controller.abort()
  let timedOut = false
  signal?.addEventListener('abort', cancel, { once: true })
  if (signal?.aborted) controller.abort()
  const timeout = setTimeout(() => { timedOut = true; controller.abort() }, 25_000)
  try {
    const response = await fetch(`https://api.open-meteo.com/v1/forecast?${parameters}`, { signal: controller.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' })
    if (!response.ok) throw new Error(`Open-Meteo: HTTP ${response.status}${response.status === 429 ? ' – Abruflimit erreicht; später erneut versuchen.' : '.'}`)
    return await response.json()
  } catch (error) {
    if (timedOut) throw new Error('Open-Meteo antwortet nicht innerhalb von 25 Sekunden.', { cause: error })
    throw error
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', cancel) }
}
export async function fetchStageWeather(location: Coordinates, signal?: AbortSignal) {
  parseCoordinates(location)
  const parameters = new URLSearchParams({
    latitude: String(location.lat), longitude: String(location.lon),
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max',
    hourly: 'temperature_2m,precipitation,wind_speed_10m,weather_code', timezone: 'auto', forecast_days: '16',
    temperature_unit: 'celsius', wind_speed_unit: 'kmh', precipitation_unit: 'mm',
  })
  return parseOpenMeteoResponse(await requestWeather(parameters, signal), location)
}
export async function fetchEscapeWeather(origin: Coordinates, radiusKm: number, signal?: AbortSignal) {
  const points = escapeDestinations(origin, radiusKm)
  const parameters = new URLSearchParams({
    latitude: points.map((point) => point.lat).join(','), longitude: points.map((point) => point.lon).join(','),
    hourly: 'temperature_2m,precipitation,wind_gusts_10m', timezone: 'GMT', timeformat: 'unixtime', forecast_hours: '49',
    temperature_unit: 'celsius', wind_speed_unit: 'kmh', precipitation_unit: 'mm', cell_selection: 'nearest',
  })
  return parseEscapeResponse(await requestWeather(parameters, signal), origin, radiusKm)
}
export function weatherDescription(code: number | null) {
  if (code === null) return 'Wettercode fehlt'
  if (code === 0) return 'Klar'
  if (code <= 3) return 'Bewölkt / aufgelockert'
  if (code === 45 || code === 48) return 'Nebel'
  if ([56, 57, 66, 67].includes(code)) return 'Gefrierender Niederschlag'
  if (code >= 95) return 'Gewitter / Hagel möglich'
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Schnee'
  if (code >= 51 && code <= 82) return 'Regen / Schauer'
  return `WMO-Code ${code}`
}
