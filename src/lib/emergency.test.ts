import { describe, expect, it } from 'vitest'
import { buildEvacuationPrompt, parseEmergencyJson, parseEmergencyPackage } from './emergency'
import { parseEscapeResponse } from './weather'
import { escapeWeatherResponse, emergencyPackageFixture } from '../test/weatherFixtures'
import { defaultTravelerProfile } from './travelerProfile'

const origin = { lat: 43.3, lon: 17.8 }
const input = { origin, radiusKm: 150, trigger: 'flood' as const, obstacle: 'Gesperrte Brücke', destination: 'Geschützte Unterkunft', startDate: '2026-09-21', profile: defaultTravelerProfile }
describe('offline evacuation planning and package validation', () => {
  it('includes exact forecast provenance and bikes, and prohibits unsafe flood crossings or fabricated measurements', () => {
    const weather = parseEscapeResponse(escapeWeatherResponse(), origin, 150, '2026-09-21T09:10:00Z')
    const prompt = buildEvacuationPrompt({ ...input, weather, preferred: 'NO' })
    expect(prompt).toContain(defaultTravelerProfile.ridersAndBikes)
    expect(prompt).toContain('"maxGustKmh": 18')
    expect(prompt).toContain('"precipitation48hMm": 0')
    expect(prompt).toContain(weather.fetchedAt)
    expect(prompt).toContain(weather.endAt)
    expect(prompt).toContain('MODELLPROGNOSE, KEINE MESSUNG')
    expect(prompt).toContain('Niemals Hochwasser')
    expect(prompt).toContain('können im Meer')
    expect(prompt).toContain('"format":"motoroadbook-emergency"')
    expect(prompt).toContain(input.obstacle)
    expect(prompt).toContain(input.destination)
  })
  it('works without weather offline and rejects a cache for another origin or radius', () => {
    expect(buildEvacuationPrompt(input)).toContain('KEINE Wetterwerte oder Trockenheit erfinden')
    const weather = parseEscapeResponse(escapeWeatherResponse(), origin, 300)
    expect(() => buildEvacuationPrompt({ ...input, weather })).toThrow(/Ausgangspunkt/)
  })
  it('accepts fenced packages while discarding AI IDs and rejects invalid stage references, dates and backup formats', () => {
    const fixture = emergencyPackageFixture()
    const parsed = parseEmergencyJson(`Hier der Vorschlag:\n\`\`\`json\n${JSON.stringify(fixture)}\n\`\`\``)
    expect(parsed.stages[0]?.pointIndexes).toEqual([0])
    expect(() => parseEmergencyPackage({ ...fixture, format: 'motoroadbook' })).toThrow(/Notfallpaket/)
    const wrong = emergencyPackageFixture(); wrong.stages[0]!.pointIndexes = [4]
    expect(() => parseEmergencyPackage(wrong)).toThrow(/Indizes/)
    const date = emergencyPackageFixture(); date.stages[0]!.date = '2026-02-30'
    expect(() => parseEmergencyPackage(date)).toThrow()
    const km = emergencyPackageFixture(); km.stages[0]!.estimatedDistanceKm = 30
    expect(() => parseEmergencyPackage(km)).toThrow(/Geschwindigkeit|Ruhetage/)
  })
})
