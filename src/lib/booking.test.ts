import { describe, expect, it } from 'vitest'
import { buildBookingSearchUrl, buildGoogleHotelsUrl, cleanBookingDestination, localCalendarDate } from './booking'

describe('Booking.com search', () => {
  it('cleans generated placeholders without stripping real hotel/place names, and shares the place across providers', () => {
    for (const placeholder of ['Unterkunft bei Lovćen-Nationalpark noch auswählen.', '  Unterkunft bei \n Lovćen-Nationalpark noch auswählen. ', 'Ende Tag 12 – Lovćen-Nationalpark (Platzhalter)', 'Reisestart – Lovćen-Nationalpark (Platzhalter)']) {
      expect(cleanBookingDestination(placeholder)).toBe('Lovćen-Nationalpark')
      expect(new URL(buildBookingSearchUrl(placeholder, '2026-09-21')).searchParams.get('ss')).toBe('Lovćen-Nationalpark')
      expect(new URL(buildGoogleHotelsUrl(placeholder)).searchParams.get('q')).toBe('Lovćen-Nationalpark')
    }
    for (const place of ['Hotel am See', 'Unterkunft bei Freunden', 'Café & Hotel / Žabljak?']) expect(cleanBookingDestination(place)).toBe(place)
    const url = new URL(buildGoogleHotelsUrl('  Café & Hotel / Žabljak?  '))
    expect(url.origin + url.pathname).toBe('https://www.google.com/travel/hotels')
    expect(Object.fromEntries(url.searchParams)).toEqual({ q: 'Café & Hotel / Žabljak?', hl: 'de' })
    expect(() => buildGoogleHotelsUrl(' \n ')).toThrow(/eingeben/)
  })
  it.each([['2026-12-31', '2027-01-01'], ['2028-02-28', '2028-02-29'], ['2028-02-29', '2028-03-01']])('books one night across calendar boundaries from %s', (checkin, checkout) => {
    const url = new URL(buildBookingSearchUrl(' Café & Hotel / Žabljak? ', checkin))
    expect(url.origin + url.pathname).toBe('https://www.booking.com/searchresults.html')
    expect(Object.fromEntries(url.searchParams)).toEqual({ ss: 'Café & Hotel / Žabljak?', checkin, checkout, group_adults: '2', no_rooms: '1', lang: 'de' })
  })
  it('uses the device calendar day, and rejects invalid search data instead of a misleading search', () => {
    expect(localCalendarDate(new Date(2026, 11, 24, 0, 15))).toBe('2026-12-24')
    expect(localCalendarDate(new Date(2026, 11, 24, 23, 45))).toBe('2026-12-24')
    expect(() => buildBookingSearchUrl(' ', '2026-12-24')).toThrow(/eingeben/)
    expect(() => buildBookingSearchUrl('Mostar', '2026-02-29')).toThrow(/datum/i)
    expect(() => localCalendarDate(new Date(NaN))).toThrow(/Datum/)
  })
})
