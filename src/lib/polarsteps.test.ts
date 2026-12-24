import { describe, expect, it } from 'vitest'
import { seedAccommodations, seedRoutepoints, seedStages } from '../db/seed'
import type { PolarstepsDraft } from '../types/tour'
import { buildPolarstepsPrompt, storyStats } from './polarsteps'

const draft: PolarstepsDraft = {
  selectedPointIds: ['point-stari-most', 'point-blagaj', 'point-sedlo'],
  anecdotes: 'Der Kaffee wurde kalt, weil wir die Aussicht fotografiert haben.',
  tone: 'magazine_humor',
  motorcycle: 'Reiseenduro',
  companions: 'zu zweit',
}

describe('Polarsteps prompt builder', () => {
  it('keeps stage order, includes selected GPS/background and excludes off-stage points and private bookings', () => {
    const prompt = buildPolarstepsPrompt(seedStages[0]!, seedRoutepoints, draft,
      seedAccommodations.map((stay) => ({ ...stay, bookingNumber: 'PRIVATE-BOOKING-123' })))
    expect(prompt.indexOf('1. Quelle der Buna')).toBeLessThan(prompt.indexOf('2. Stari Most'))
    expect(prompt).toContain('lat 43.2564, lon 17.903')
    expect(prompt).toContain(seedRoutepoints[1]!.description)
    expect(prompt).not.toContain('Sedlo-Pass')
    expect(prompt).not.toContain('PRIVATE-BOOKING-123')
    expect(prompt).toContain('145 km')
    expect(prompt).toContain('Verweildauer aller geplanten Stopps: 1 Std. 45 Min.')
    expect(prompt).toContain(draft.anecdotes)
    expect(prompt).toContain('Reiseenduro')
    expect(prompt).toContain('zu zweit')
    expect(prompt).toContain('220 Wörter')
  })

  it('respects an explicitly empty selection and still uses all planned stops for timing', () => {
    const prompt = buildPolarstepsPrompt(seedStages[0]!, seedRoutepoints, { ...draft, selectedPointIds: [], anecdotes: '', tone: 'photobook_short' })
    expect(prompt).toContain('Keine Routenpunkte ausgewählt')
    expect(prompt).not.toContain('1. Quelle der Buna')
    expect(prompt).toContain('120 Wörtern')
    expect(prompt).toContain('Keine Anekdoten angegeben')
    expect(prompt).toContain('Verweildauer aller geplanten Stopps: 1 Std. 45 Min.')
  })

  it('uses the adventure style and explicitly states missing time data on a rest day', () => {
    const prompt = buildPolarstepsPrompt(seedStages[6]!, seedRoutepoints, { ...draft, tone: 'adventure' })
    expect(prompt).toContain('Kurven- & Pässe-Report')
    expect(prompt).toContain('Zeitplanung nicht berechenbar')
    expect(prompt).not.toContain('NaN')
  })

  it('counts actual German words, estimates reading time and applies the selected photobook range', () => {
    expect(storyStats('... !', 'photobook_short')).toMatchObject({ words: 0, readingTime: '0:00', assessment: 'Noch kein Text' })
    expect(storyStats('Kurven-Spaß an der Küste!', 'magazine_humor').words).toBe(4)
    expect(storyStats('Kurve '.repeat(120), 'photobook_short')).toEqual({ words: 120, readingTime: '0:40', assessment: 'Ideal für Polarsteps-Fotobuch' })
    expect(storyStats('Kurve '.repeat(215), 'magazine_humor').readingTime).toBe('1:12')
    expect(storyStats('Kurve '.repeat(141), 'photobook_short').assessment).toBe('Für das Fotobuch kürzen')
  })
})
