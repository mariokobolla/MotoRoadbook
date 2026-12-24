import { addCalendarDays } from './stageCutter'

export function localCalendarDate(now = new Date()) {
  if (!Number.isFinite(now.getTime())) throw new Error('Das heutige Datum konnte nicht bestimmt werden.')
  return `${now.getFullYear().toString().padStart(4, '0')}-${(now.getMonth() + 1).toString().padStart(2, '0')}-${now.getDate().toString().padStart(2, '0')}`
}

export function buildBookingSearchUrl(destination: string, checkin: string) {
  if (!destination.trim()) throw new Error('Bitte Unterkunft, Ort oder Adresse für die Suche eingeben.')
  const checkout = addCalendarDays(checkin, 1)
  const url = new URL('https://www.booking.com/searchresults.html')
  url.search = new URLSearchParams({ ss: destination.trim(), checkin, checkout, group_adults: '2', no_rooms: '1', lang: 'de' }).toString()
  return url.href
}
