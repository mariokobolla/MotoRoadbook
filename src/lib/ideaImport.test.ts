import { describe, expect, it } from 'vitest'
import { parseIdeaJson, parseIdeaValues } from './ideaImport'

const idea = { name: ' Mostar ', category: 'sight', lat: 43.3373, lon: 17.8148, stayMinutes: 45, description: ' Alte Brücke ', wikipediaUrl: 'https://de.wikipedia.org/wiki/Stari_most' }

describe('idea JSON import', () => {
  it('accepts plain arrays and fenced JSON with surrounding prose, normalizing fields without trusting AI IDs', () => {
    const input = JSON.stringify([{ ...idea, id: 'ai-id', tripId: 'foreign', lat: '43.3373', stayMinutes: '45.5' }])
    const expected = [{ ...idea, name: 'Mostar', description: 'Alte Brücke', stayMinutes: 45.5 }]
    expect(parseIdeaJson(input)).toEqual(expected)
    expect(parseIdeaJson(`Hier sind die Ziele:\n\`\`\`json\n${input}\n\`\`\`\nBitte prüfen.`)).toEqual(expected)
    expect(parseIdeaJson(`\uFEFF\`\`\`\n${input}\n\`\`\``)).toEqual(expected)
  })

  it('does not interpret code fences inside a valid JSON description', () => {
    expect(parseIdeaJson(JSON.stringify([{ ...idea, description: 'Eine Beschreibung mit ```Text```.' }]))[0]?.description).toBe('Eine Beschreibung mit ```Text```.')
  })
  it('imports validated surface, source note, URL, and year metadata', () => {
    const result = parseIdeaValues([{ ...idea, roadSurface: 'gravel', roadConditionNote: 'Lose Steine', sourceUrl: 'https://ontrip.de/report', sourceYear: '2021' }])[0]!
    expect(result).toMatchObject({ roadSurface: 'gravel', roadConditionNote: 'Lose Steine', sourceUrl: 'https://ontrip.de/report', sourceYear: 2021 })
  })

  it.each([
    ['kein JSON', /Ungültiges JSON/],
    ['[]', /nicht leeres/],
    ['{"name":"Mostar"}', /Array/],
    ['[{"name":"Mostar",}]', /Ungültiges JSON/],
    ['```json\n[]\n```\n```json\n[]\n```', /nur ein JSON/],
  ])('rejects invalid input %s without importing a partial result', (input, message) => {
    expect(() => parseIdeaJson(input)).toThrow(message)
  })

  it.each([
    [{ name: '' }, /name/],
    [{ category: 'mountain' }, /category/],
    [{ category: '__proto__' }, /category/],
    [{ lat: 90.01 }, /GPS/],
    [{ lon: -180.01 }, /GPS/],
    [{ lat: '43,33' }, /lat/],
    [{ lon: null }, /lon/],
    [{ lat: Infinity }, /lat/],
    [{ stayMinutes: -1 }, /stayMinutes/],
    [{ description: 123 }, /description/],
    [{ wikipediaUrl: 'javascript:alert(1)' }, /http/],
    [{ wikipediaUrl: 'https://wikipedia.org.example.com/wiki/A' }, /wikipedia.org/],
    [{ wikipediaUrl: 'https://user:password@de.wikipedia.org/wiki/A' }, /Zugangsdaten/],
    [{ roadSurface: 'mud' }, /roadSurface/],
    [{ sourceYear: 1899 }, /sourceYear/],
    [{ sourceUrl: 'javascript:alert(1)' }, /http/],
  ])('reports the offending row and field', (changes, message) => {
    expect(() => parseIdeaValues([idea, { ...idea, ...changes }])).toThrow(/Zeile 2/)
    expect(() => parseIdeaValues([idea, { ...idea, ...changes }])).toThrow(message)
  })
})
