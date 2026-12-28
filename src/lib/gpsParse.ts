import { validCoordinates, type Coordinates } from './geo'

const decimal = '[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)'
const pair = new RegExp(`^\\s*(${decimal})(?:\\s*[,;]\\s*|\\s+)(${decimal})\\s*$`)
const germanDecimalPair = /^\s*([+-]?\d+),(\d+)\s*[,;]\s*([+-]?\d+),(\d+)\s*$/
const mapPosition = new RegExp(`@(${decimal})\\s*,\\s*(${decimal})(?=[,/]|$)`)
const shortMapsLink = /^(?:https?:\/\/)?(?:(?:www\.)?maps\.app\.goo\.gl|goo\.gl\/maps)(?:\/|$)/i

export const SHORT_MAPS_LINK_GUIDANCE = 'Kurzlinks enthalten noch keine GPS-Daten – in Google Maps kurz auf den Pin tippen und die Koordinaten direkt kopieren.'

function coordinates(lat: string, lon: string): Coordinates | null {
  const result = { lat: Number(lat), lon: Number(lon) }
  return validCoordinates(result) ? result : null
}

export function parseCoordinateInput(input: string): Coordinates | null {
  const text = input.trim()
  const germanMatch = germanDecimalPair.exec(text)
  if (germanMatch) return coordinates(`${germanMatch[1]}.${germanMatch[2]}`, `${germanMatch[3]}.${germanMatch[4]}`)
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

export function coordinateInputError(input: string) {
  return shortMapsLink.test(input.trim())
    ? SHORT_MAPS_LINK_GUIDANCE
    : 'Keine gültigen Koordinaten erkannt. Bitte lat, lon mit Dezimalpunkt oder deutschem Dezimalkomma oder eine vollständige Google-Maps-URL verwenden.'
}
