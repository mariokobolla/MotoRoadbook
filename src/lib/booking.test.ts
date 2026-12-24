import { describe, expect, it } from 'vitest'
import { buildBookingSearchUrl, localCalendarDate } from './booking'

describe('Booking.com search', () => {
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
