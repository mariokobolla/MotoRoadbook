import { describe, expect, it } from 'vitest'
import { parseCountryCheckJson } from './countryCheck'

const result = {
  format: 'motoroadbook-country-check',
  checkedAt: '2026-06-02T12:00:00.000Z',
  tollMotorcycle: 'Motorradklasse prüfen.',
  tollCostEstimate: 'Kosten je nach Route.',
  entryAndDocuments: 'Ausweis mitführen.',
  insuranceAndAdac: 'Deckung vorab bestätigen.',
  creditCardAndCash: 'Zweite Karte mitnehmen.',
  roamingAndMobile: 'Tarif prüfen.',
  notes: 'Keine verbindliche Beratung.',
  sources: [{ title: 'Auswärtiges Amt', url: 'https://www.auswaertiges-amt.de/' }],
}

describe('motoroadbook-country-check JSON validation', () => {
  it('accepts the compact format and normalizes safe source URLs', () => {
    expect(parseCountryCheckJson(result)).toEqual(result)
    expect(parseCountryCheckJson({ ...result, sources: [{ ...result.sources[0], url: 'https://www.auswaertiges-amt.de' }] }).sources[0]?.url).toBe('https://www.auswaertiges-amt.de/')
  })

  it('rejects wrong formats, invalid timestamps, missing fields, unsafe URLs and empty source lists', () => {
    expect(() => parseCountryCheckJson({ ...result, format: 'other' })).toThrow(/motoroadbook-country-check/)
    expect(() => parseCountryCheckJson({ ...result, checkedAt: 'yesterday' })).toThrow(/ISO-Zeitstempel/)
    expect(() => parseCountryCheckJson({ ...result, tollMotorcycle: 1 })).toThrow(/Motorrad-Maut/)
    expect(() => parseCountryCheckJson({ ...result, sources: [] })).toThrow(/Mindestens eine/)
    expect(() => parseCountryCheckJson({ ...result, sources: [{ title: 'Unsafe', url: 'javascript:alert(1)' }] })).toThrow(/http-/)
  })
})
