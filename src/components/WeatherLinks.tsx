import { weatherLinks } from '../lib/weather'
import type { Coordinates } from '../lib/geo'

const weatherNumber = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 })
export function WeatherValue({ value, unit }: { value: number | null; unit: string }) {
  return <>{value === null ? 'nicht verfügbar' : `${weatherNumber.format(value)} ${unit}`}</>
}
export function WeatherLinks({ location, name }: { location: Coordinates; name: string }) {
  const links = weatherLinks(location, name)
  return <div className="point-actions"><a className="external-link" href={links.windy} target="_blank" rel="noopener noreferrer">Windy Regen-/Windradar</a><a className="external-link" href={links.wetterOnline} target="_blank" rel="noopener noreferrer">WetterOnline: {name}</a><small>WetterOnline nutzt den Ortsnamen; bei Sehenswürdigkeiten oder Hotels dort den Ort prüfen / suchen.</small></div>
}
