export function stageWeatherResponse(date = '2026-09-21') {
  const start = Date.parse(`${date}T00:00:00Z`)
  return {
    timezone: 'Europe/Berlin', utc_offset_seconds: 7200,
    daily_units: { time: 'iso8601', weather_code: 'wmo code', temperature_2m_max: '°C', temperature_2m_min: '°C', precipitation_sum: 'mm', wind_speed_10m_max: 'km/h', wind_gusts_10m_max: 'km/h' },
    hourly_units: { time: 'iso8601', temperature_2m: '°C', precipitation: 'mm', wind_speed_10m: 'km/h', weather_code: 'wmo code' },
    daily: { time: [date], weather_code: [3] as (number | null)[], temperature_2m_max: [22], temperature_2m_min: [12], precipitation_sum: [0.2] as (number | null)[], wind_speed_10m_max: [12], wind_gusts_10m_max: [18] },
    hourly: { time: Array.from({ length: 24 }, (_, index) => new Date(start + index * 3_600_000).toISOString().slice(0, 16)), temperature_2m: Array<number | null>(24).fill(17), precipitation: Array(24).fill(0.1), wind_speed_10m: Array(24).fill(12), weather_code: Array(24).fill(3) },
  }
}
export function escapeWeatherResponse(start = Math.floor(Date.parse('2026-09-21T09:00:00Z') / 1000)) {
  return Array.from({ length: 8 }, (_, location_id) => ({
    location_id,
    hourly_units: { time: 'unixtime', precipitation: 'mm', temperature_2m: '°C', wind_gusts_10m: 'km/h' },
    hourly: {
      time: Array.from({ length: 49 }, (_, index) => start + index * 3600),
      precipitation: [999, ...Array<number | null>(48).fill(location_id === 1 ? 0 : location_id + 0.1)],
      wind_gusts_10m: Array<number | null>(49).fill(location_id === 1 ? 18 : 30),
      temperature_2m: Array<number | null>(49).fill(18),
    },
  }))
}
export function emergencyPackageFixture() {
  return {
    format: 'motoroadbook-emergency', version: 1,
    routepoints: [{ name: 'Mostar Schutzpause', category: 'other', lat: 43.3373, lon: 17.8148, stayMinutes: 60, description: 'UNGEPRÜFT: Wetter in geschützter Unterkunft abwarten.' }],
    stages: [{ date: '2026-09-21', title: 'Ungeprüfte Schutzpause', type: 'rest', averageSpeedKmh: 0, estimatedDistanceKm: 0, pointIndexes: [0], notes: 'Amtliche Warnungen prüfen.' }],
  }
}
