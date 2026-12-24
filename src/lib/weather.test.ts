import { afterEach, describe, expect, it, vi } from 'vitest'
import { escapeDestinations, fetchEscapeWeather, fetchStageWeather, forecastAvailable, parseEscapeResponse, parseOpenMeteoResponse, rankEscapeWeather, stageWeatherLocation, weatherLinks } from './weather'
import { haversineKm, validCoordinates } from './geo'
import { escapeWeatherResponse, stageWeatherResponse } from '../test/weatherFixtures'
import { seedAccommodations, seedRoutepoints, seedStages } from '../db/seed'

const origin = { lat: 43.3, lon: 17.8 }
afterEach(() => vi.unstubAllGlobals())
describe('Open-Meteo parsing and explicit weather requests', () => {
  it('preserves the date, local timezone, all daily values and genuinely missing model values', () => {
    const response = stageWeatherResponse()
    response.daily.weather_code[0] = null; response.daily.precipitation_sum[0] = null; response.hourly.temperature_2m[0] = null
    const cache = parseOpenMeteoResponse(response, origin, '2026-09-20T12:00:00Z')
    expect(cache).toMatchObject({ location: origin, timezone: 'Europe/Berlin', fetchedAt: '2026-09-20T12:00:00Z' })
    expect(cache.days[0]).toEqual({ date: '2026-09-21', code: null, minC: 12, maxC: 22, rainMm: null, windKmh: 12, gustKmh: 18 })
    expect(cache.hours[0]).toMatchObject({ time: '2026-09-21T00:00', temperatureC: null, rainMm: 0.1 })
  })
  it('rejects mismatched columns, units, invalid values and gaps instead of inventing sunshine', () => {
    const short = stageWeatherResponse(); short.hourly.precipitation.pop()
    expect(() => parseOpenMeteoResponse(short, origin)).toThrow(/Länge/)
    const units = stageWeatherResponse(); units.daily_units.precipitation_sum = 'inch'
    expect(() => parseOpenMeteoResponse(units, origin)).toThrow(/Einheit/)
    const invalid = stageWeatherResponse(); invalid.daily.precipitation_sum[0] = -1
    expect(() => parseOpenMeteoResponse(invalid, origin)).toThrow(/Niederschlag/)
    const gap = stageWeatherResponse(); gap.hourly.time[1] = '2026-09-21T02:00'
    expect(() => parseOpenMeteoResponse(gap, origin)).toThrow(/lückenlos/)
  })
  it('uses the 16-day horizon including today without DST arithmetic errors', () => {
    const now = new Date(2026, 9, 24, 23, 55)
    expect(forecastAvailable('2026-10-24', now)).toBe(true)
    expect(forecastAvailable('2026-11-08', now)).toBe(true)
    expect(forecastAvailable('2026-11-09', now)).toBe(false)
    expect(forecastAvailable('2026-10-23', now)).toBe(false)
  })
  it('prefers the destination stay, then last ordered goal, without cross-trip coordinates', () => {
    const stage = seedStages[0]!
    const stay = seedAccommodations.find((stay) => stay.id === stage.endAccommodationId)!
    expect(stageWeatherLocation(stage, seedRoutepoints, seedAccommodations)).toMatchObject({ lat: stay.lat, lon: stay.lon })
    const last = seedRoutepoints.find((point) => point.id === stage.routepointIds.at(-1))!
    expect(stageWeatherLocation(stage, seedRoutepoints, [])).toMatchObject({ lat: last.lat, lon: last.lon })
    expect(stageWeatherLocation(stage, seedRoutepoints.map((point) => ({ ...point, tripId: 'other' })), [])).toBeUndefined()
    expect(weatherLinks(origin, 'Köln Altstadt')).toEqual({ windy: 'https://www.windy.com/?rain,43.3,17.8,8', wetterOnline: 'https://www.wetteronline.de/wetter/koeln-altstadt' })
  })
  it('makes exactly one keyless batch call and surfaces HTTP and cancellation errors', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(escapeWeatherResponse()))).mockResolvedValueOnce(new Response('', { status: 429 }))
    vi.stubGlobal('fetch', fetch)
    await fetchEscapeWeather(origin, 150)
    expect(fetch).toHaveBeenCalledOnce()
    const url = new URL(fetch.mock.calls[0]![0])
    expect(url.searchParams.get('latitude')?.split(',')).toHaveLength(8)
    expect(url.searchParams.get('forecast_hours')).toBe('49')
    expect(url.searchParams.get('hourly')).toContain('wind_gusts_10m')
    expect(fetch.mock.calls[0]![1]).toMatchObject({ credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' })
    await expect(fetchStageWeather(origin)).rejects.toThrow(/429/)
    const controller = new AbortController(); controller.abort()
    vi.stubGlobal('fetch', vi.fn((_url, options: RequestInit) => { expect(options.signal?.aborted).toBe(true); return Promise.reject(new DOMException('Aborted', 'AbortError')) }))
    await expect(fetchStageWeather(origin, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  })
  it('aborts an unresponsive provider once at the timeout instead of retrying or hanging indefinitely', async () => {
    vi.useFakeTimers()
    try {
      const fetch = vi.fn((_url, options: RequestInit) => new Promise<Response>((_resolve, reject) => {
        options.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
      }))
      vi.stubGlobal('fetch', fetch)
      const result = expect(fetchStageWeather(origin)).rejects.toThrow(/25 Sekunden/)
      await vi.advanceTimersByTimeAsync(25_000)
      await result
      expect(fetch).toHaveBeenCalledOnce()
    } finally { vi.useRealTimers() }
  })
})
describe('eight-direction projection and comparative ranking', () => {
  it.each([{ lat: 43.3, lon: 17.8 }, { lat: 89.9, lon: 179.9 }, { lat: -89.9, lon: -179.9 }])('projects eight valid points exactly 300 km from $lat,$lon', (origin) => {
    const points = escapeDestinations(origin, 300)
    expect(points.map((point) => point.direction)).toEqual(['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'])
    points.forEach((point) => { expect(validCoordinates(point)).toBe(true); expect(haversineKm(origin, point)).toBeCloseTo(300, 6) })
  })
  it('sums exactly the following 48 rain intervals, matches reordered location IDs and ranks dry, less windy directions first', () => {
    const cache = parseEscapeResponse(escapeWeatherResponse().reverse(), origin, 150)
    expect(Date.parse(cache.endAt) - Date.parse(cache.startAt)).toBe(48 * 3_600_000)
    expect(cache.readings.find((reading) => reading.point.direction === 'N')?.rainMm).toBeCloseTo(4.8)
    expect(rankEscapeWeather(cache, 'S')[0]).toMatchObject({ point: { direction: 'NO' }, rainMm: 0, gustKmh: 18, complete: true })
    const equal = { ...cache, readings: cache.readings.map((reading) => ({ ...reading, rainMm: 0, gustKmh: 18 })) }
    expect(rankEscapeWeather(equal, 'S')[0]?.point.direction).toBe('S')
  })
  it('does not rank missing weather as dry, rejects duplicate IDs, truncated windows and inconsistent intervals', () => {
    const missing = escapeWeatherResponse(); missing[1]!.hourly.precipitation[5] = null
    const ranked = rankEscapeWeather(parseEscapeResponse(missing, origin, 150))
    expect(ranked.at(-1)).toMatchObject({ point: { direction: 'NO' }, rainMm: null, complete: false })
    const duplicate = escapeWeatherResponse(); duplicate[1]!.location_id = 0
    expect(() => parseEscapeResponse(duplicate, origin, 150)).toThrow(/Ortszuordnungen/)
    const truncated = escapeWeatherResponse(); truncated[0]!.hourly.time.pop()
    expect(() => parseEscapeResponse(truncated, origin, 150)).toThrow(/49/)
    const shifted = escapeWeatherResponse(); shifted[7]!.hourly.time = shifted[7]!.hourly.time.map((time) => time + 3600)
    expect(() => parseEscapeResponse(shifted, origin, 150)).toThrow(/unterschiedliche/)
  })
})
