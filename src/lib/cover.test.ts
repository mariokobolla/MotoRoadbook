import { describe, expect, it } from 'vitest'
import { buildCoverPrompt, extractVisualKeywords } from './cover'
import { defaultTravelerProfile } from './travelerProfile'
import { seedRoutepoints, seedStages } from '../db/seed'

describe('offline cover prompt', () => {
  it('uses the exact bikes and luggage and only supplied on-stage highlights in stage order', () => {
    const prompt = buildCoverPrompt({ ...seedStages[0]!, estimatedDistanceKm: 267.490149 }, [...seedRoutepoints].reverse())
    expect(prompt).toContain(defaultTravelerProfile.ridersAndBikes)
    expect(prompt).toContain('Alu Touratech Kofferset silber')
    expect(prompt).toContain('SW-Motech DUSC')
    expect(prompt).toContain('267,5 km')
    expect(prompt.indexOf('Quelle der Buna (lat')).toBeLessThan(prompt.indexOf('Stari Most (lat'))
    expect(prompt).not.toContain('Sedlo-Pass')
    expect(prompt).toContain('WhatsApp-Status-Bedienelemente')
  })
  it.each(['9:16', '16:9', '4:3', '1:1'] as const)('builds a %s composition without inventing deselected goals or overriding an edited profile', (ratio) => {
    const profile = { greeting: '', farewell: '', ridersAndBikes: 'Testfahrerin: rotes Motorrad mit schwarzen Koffern' }
    const prompt = buildCoverPrompt(seedStages[0]!, [], profile, ratio, [])
    expect(prompt).toContain(`exaktes Seitenverhältnis ${ratio}`)
    expect(prompt).toContain(profile.ridersAndBikes)
    expect(prompt).not.toContain('Honda')
    expect(prompt).not.toContain('Stari Most')
    expect(prompt).toContain('Keine Highlights ausgewählt')
  })
  it('extracts 4–8 existing visual terms from selected goals, notes and live unsaved anecdotes without padding', () => {
    const stage = { ...seedStages[0]!, notes: 'Serpentinen im Karstgebirge' }
    const words = extractVisualKeywords(stage, seedRoutepoints, 'Abendlicht und Nebel am Fluss')
    expect(words.length).toBeGreaterThanOrEqual(4)
    expect(words.length).toBeLessThanOrEqual(8)
    expect(words).toContain('Quelle der Buna')
    expect(words).toContain('Stari Most')
    const sparse = { ...stage, routepointIds: [], notes: '' }
    expect(extractVisualKeywords(sparse, [], '')).toEqual([])
    expect(extractVisualKeywords(sparse, [], 'Abendlicht und Nebel')).toEqual(['Abendlicht', 'Nebel'])
    expect(extractVisualKeywords(sparse, [], 'ohne Regen')).toEqual(['ohne Regen'])
  })
  it('includes exactly active keywords, never the deselected highlight descriptions, and preserves custom motifs', () => {
    const prompt = buildCoverPrompt(seedStages[0]!, seedRoutepoints, defaultTravelerProfile, '4:3', ['Nebel', 'roter Himmel', 'Nebel'])
    expect(prompt).toContain('\nNebel\nroter Himmel\n')
    expect(prompt).not.toContain('Stari Most')
    expect(prompt).not.toContain('Karstquelle')
    expect(prompt.match(/\nNebel\n/g)).toHaveLength(1)
  })
})
