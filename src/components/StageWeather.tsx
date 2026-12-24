import { useEffect, useRef, useState } from 'react'
import { fetchStageWeather, forecastAvailable, weatherDescription, type StageWeatherCache } from '../lib/weather'
import { saveStageWeather } from '../db/weather'
import type { Coordinates } from '../lib/geo'
import type { Stage } from '../types/tour'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { WeatherLinks, WeatherValue } from './WeatherLinks'

export default function StageWeather({ stage, location }: { stage: Stage; location?: Coordinates & { name: string } }) {
  const [cache, setCache] = useState<StageWeatherCache | undefined>(stage.weatherCache)
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  const online = useOnlineStatus(), request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const available = forecastAvailable(stage.date)
  const matches = !!location && cache?.location.lat === location.lat && cache.location.lon === location.lon
  const day = cache?.days.find((day) => day.date === stage.date)
  async function load() {
    if (!location || !online || busy || !available) return
    const controller = new AbortController()
    request.current = controller; setBusy(true); setMessage('')
    try {
      const forecast = await fetchStageWeather(location, controller.signal)
      if (controller.signal.aborted) return
      await saveStageWeather(stage.tripId, stage.id, forecast)
      if (controller.signal.aborted) return
      setCache(forecast)
      setMessage(forecast.days.some((day) => day.date === stage.date) ? 'Prognose lokal gespeichert.' : 'Der Anbieter liefert für dieses Etappendatum noch keine Tageswerte.')
    } catch (error) {
      if (!controller.signal.aborted) setMessage(`Wetterabruf fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}. Der letzte Cache bleibt erhalten.`)
    } finally { if (!controller.signal.aborted) setBusy(false) }
  }
  return <section className="weather-card" aria-label="Etappen-Wetter"><h3>Etappen-Wetter</h3>
    <p>{location ? `Zielort: ${location.name} · ${location.lat}, ${location.lon}` : 'Für diese Etappe fehlen Zielkoordinaten.'}</p>
    <p className="page-hint">Nur „Wetter laden“ überträgt diese Koordinaten und deine IP-Adresse an Open-Meteo. Keine automatische Abfrage. Der letzte Stand bleibt lokal und im JSON-Backup verfügbar.</p>
    {!available && <p className="notice">Prognose erst ab 16 Tage vor Etappendatum verfügbar. Der Abruf umfasst heute und die folgenden 15 Tage; vergangene Etappen werden nicht neu geladen.</p>}
    {!online && <p className="notice">Offline: nur der letzte zwischengespeicherte Stand ist verfügbar.</p>}
    <button className="button secondary" disabled={!location || !online || !available || busy} onClick={() => { void load() }}>{busy ? 'Wetter lädt …' : 'Wetter laden'}</button>
    {cache && <div className="weather-summary"><p><strong>Letzter gespeicherter Prognosestand:</strong> {new Date(cache.fetchedAt).toLocaleString('de-DE')} · {cache.timezone} · {cache.location.lat}, {cache.location.lon}</p>
      {!matches && <p className="notice error">Dieser Cache gehört zu einem anderen Zielort. Nicht als Prognose für das aktuelle Ziel verwenden.</p>}
      {matches && day ? <><p><strong>{day.date}: {weatherDescription(day.code)}</strong></p><p><WeatherValue value={day.minC} unit="°C" /> bis <WeatherValue value={day.maxC} unit="°C" /> · Niederschlag <WeatherValue value={day.rainMm} unit="mm" /></p><p>Max. Wind <WeatherValue value={day.windKmh} unit="km/h" /> · Max. Böen <WeatherValue value={day.gustKmh} unit="km/h" /></p></> : matches && <p>Für das Etappendatum {stage.date} ist im Cache keine Prognose vorhanden (Zeitraum: {cache.days[0]?.date} bis {cache.days.at(-1)?.date}).</p>}
      <small>Modellprognose, keine Messung oder Entwarnung. Ältere Werte können überholt sein. Open-Meteo liefert Ortszeiten mit dem beim Abruf gültigen UTC-Versatz; spätere Sommerzeitwechsel im Zeitraum können Stundenangaben verschieben.</small>
    </div>}
    {location && <WeatherLinks location={location} name={location.name} />}
    <p className="feedback" role="status">{message}</p><p className="page-hint">Wetterdaten: <a className="external-link" href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a> · CC BY 4.0. Vor der Fahrt amtliche Warnungen und Straßensperrungen prüfen.</p>
  </section>
}
