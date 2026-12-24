import { addCalendarDays } from './stageCutter'

export function cleanBookingDestination(destination: string) {
  const text = destination.replace(/\s+/g, ' ').trim()
  const placeholder = /^Unterkunft bei (.*?) noch auswählen[.!]?$/iu.exec(text) ??
    /^(?:Reisestart|Ende Tag \d+)\s*[–-]\s*(.*?)\s*\(Platzhalter\)$/iu.exec(text)
  return (placeholder?.[1] ?? text).trim()
}

function searchDestination(destination: string) {
  const cleaned = cleanBookingDestination(destination)
  if (!cleaned) throw new Error('Bitte Unterkunft, Ort oder Adresse für die Suche eingeben.')
  return cleaned
}

export function buildGoogleHotelsUrl(destination: string) {
  const url = new URL('https://www.google.com/travel/hotels')
  url.search = new URLSearchParams({ q: searchDestination(destination), hl: 'de' }).toString()
  return url.href
}

export function localCalendarDate(now = new Date()) {
  if (!Number.isFinite(now.getTime())) throw new Error('Das heutige Datum konnte nicht bestimmt werden.')
  return `${now.getFullYear().toString().padStart(4, '0')}-${(now.getMonth() + 1).toString().padStart(2, '0')}-${now.getDate().toString().padStart(2, '0')}`
}

export function buildBookingSearchUrl(destination: string, checkin: string) {
  const cleaned = searchDestination(destination)
  const checkout = addCalendarDays(checkin, 1)
  const url = new URL('https://www.booking.com/searchresults.html')
  url.search = new URLSearchParams({ ss: cleaned, checkin, checkout, group_adults: '2', no_rooms: '1', lang: 'de' }).toString()
  return url.href
}
