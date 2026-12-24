import { validCoordinates, type Coordinates } from './geo'

const decimal = '[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)'
const pair = new RegExp(`^\\s*(${decimal})(?:\\s*[,;]\\s*|\\s+)(${decimal})\\s*$`)
const mapPosition = new RegExp(`@(${decimal})\\s*,\\s*(${decimal})(?=[,/]|$)`)

function coordinates(lat: string, lon: string): Coordinates | null {
  const result = { lat: Number(lat), lon: Number(lon) }
  return validCoordinates(result) ? result : null
}

export function parseCoordinateInput(input: string): Coordinates | null {
  const text = input.trim()
  const match = pair.exec(text)
  if (match) return coordinates(match[1]!, match[2]!)
  try {
    const url = new URL(/^(?:www\.|maps\.)google\./i.test(text) ? `https://${text}` : text)
    if (!['https:', 'http:'].includes(url.protocol) ||
      !/^(?:www\.|maps\.)?google\.(?:[a-z]{2,3}|(?:com|co)\.[a-z]{2})$/i.test(url.hostname) ||
      (!url.hostname.startsWith('maps.') && url.pathname !== '/maps' && !url.pathname.startsWith('/maps/'))) return null
    for (const key of ['query', 'q']) {
      if (url.searchParams.has(key)) {
        const values = pair.exec(url.searchParams.get(key)!)
        return values ? coordinates(values[1]!, values[2]!) : null
      }
    }
    const values = mapPosition.exec(decodeURIComponent(url.pathname))
    return values ? coordinates(values[1]!, values[2]!) : null
  } catch {
    return null
  }
}
