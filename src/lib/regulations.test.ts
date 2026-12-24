import { describe, expect, it } from 'vitest'
import { referenceCountries } from '../db/countries'
import { buildRegulationsPrompt, countryCheckLinks, parseGroundedRegulations } from './regulations'

const grounded = () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ thought: true, text: 'Nicht anzeigen' }, { text: 'Prüfung mit Betreiberquellen.' }] }, groundingMetadata: {
  groundingChunks: [{ web: { uri: 'https://www.autoroutes.fr/', title: 'Offizieller Betreiber' } }, { web: { uri: 'https://www.autoroutes.fr/', title: 'Duplikat' } }],
  searchEntryPoint: { renderedContent: '<a href="https://www.google.com/search?q=motorrad">Google-Suche</a>' },
} }] })
describe('sourced toll and regulation checks', () => {
  it('provides official/ADAC/operator links and dated motorcycle prompts without sending private notes', () => {
    const country = referenceCountries.find((country) => country.countryCode === 'F')!
    const prompt = buildRegulationsPrompt({ ...country, notes: 'PRIVATE-NOTES', insuranceAndAdac: 'PRIVATE-POLICY' }, new Date(2026, 5, 2))
    expect(prompt).toContain('2026-06-02')
    expect(prompt).toContain('Bip&Go')
    expect(prompt).toContain('Motorradklasse')
    expect(prompt).not.toContain('PRIVATE')
    expect(countryCheckLinks(country).map((link) => link.title)).toEqual(['Auswärtiges Amt', 'ADAC Länder-Info', 'Bip&Go · Motorrad-Hinweise', 'Mautbetreiber / Straßeninfo'])
    for (const code of ['F', 'E', 'P', 'I']) expect(referenceCountries.find((country) => country.countryCode === code)?.tollMotorcycle).toContain('Bip&Go')
  })
  it('keeps completed answer, fetch date, deduplicated safe sources and search suggestions', () => {
    expect(parseGroundedRegulations(grounded(), '2026-06-02T12:00:00.000Z')).toEqual({
      text: 'Prüfung mit Betreiberquellen.', checkedAt: '2026-06-02T12:00:00.000Z',
      sources: [{ title: 'Offizieller Betreiber', url: 'https://www.autoroutes.fr/' }],
      searchSuggestions: '<a href="https://www.google.com/search?q=motorrad">Google-Suche</a>',
    })
  })
  it('rejects truncated output, ungrounded memory and unsafe sources instead of calling them current', () => {
    expect(() => parseGroundedRegulations({ candidates: [{ finishReason: 'MAX_TOKENS' }] })).toThrow(/vollständig/)
    expect(() => parseGroundedRegulations({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Modellwissen' }] } }] })).toThrow(/Websuche/)
    const missing = grounded(); missing.candidates[0]!.groundingMetadata.groundingChunks = []
    expect(() => parseGroundedRegulations(missing)).toThrow(/Webquellen/)
    const unsafe = grounded(); unsafe.candidates[0]!.groundingMetadata.groundingChunks[0]!.web.uri = 'javascript:alert(1)'
    expect(() => parseGroundedRegulations(unsafe)).toThrow(/https/)
  })
})
