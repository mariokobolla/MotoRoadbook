import { describe, expect, it } from 'vitest'
import { seedAccommodations, seedRoutepoints, seedStages, seedTrip } from '../db/seed'
import type { PolarstepsDraft } from '../types/tour'
import { buildPolarstepsPrompt, buildPrologPrompt, storyStats } from './polarsteps'

const draft: PolarstepsDraft = {
  selectedPointIds: ['point-stari-most', 'point-blagaj', 'point-sedlo'],
  anecdotes: 'Der Kaffee wurde kalt, weil wir die Aussicht fotografiert haben.',
  tone: 'magazine_humor',
  motorcycle: 'Reiseenduro',
  companions: 'zu zweit',
}

describe('Polarsteps prompt builder', () => {
  it('builds a chronological prolog with the exact profile, distinguishes planning from travel and excludes private notes', () => {
    const prompt = buildPrologPrompt({ ...seedTrip, notes: 'PRIVATE-NOTES', emergencyNotes: 'PRIVATE-POLICY',
      travelerProfile: { greeting: 'Servus, ', farewell: 'Bis bald', ridersAndBikes: 'Zwei echte Testbikes mit Koffern' },
      journalEntries: [
        { id: 'later', date: '2026-09-10', text: 'Etappen übernommen', source: 'automatic' },
        { id: 'earlier', date: '2026-09-01', text: 'Fähre gebucht', source: 'manual' },
      ],
    })
    expect(prompt.indexOf('Fähre gebucht')).toBeLessThan(prompt.indexOf('Etappen übernommen'))
    expect(prompt).toContain('[automatische App-Planänderung]')
    expect(prompt).toContain('"Servus, "')
    expect(prompt).toContain('"Bis bald"')
    expect(prompt).toContain('Zwei echte Testbikes mit Koffern')
    expect(prompt).toContain('Erfinde keine')
    expect(prompt).not.toContain('PRIVATE')
    expect(buildPrologPrompt(seedTrip)).toContain('Noch keine Meilensteine')
    expect(buildPolarstepsPrompt({ ...seedStages[0]!, dayNotes: 'Ein echter Kaffeestopp' }, [], draft)).toContain('Ein echter Kaffeestopp')
  })
  it('uses the saved traveler greeting, sign-off and exact bikes without dropping trailing greeting whitespace', () => {
    const profile = { greeting: 'Servus zusammen, ', farewell: 'Bis morgen, das Testteam', ridersAndBikes: 'Fahrerin: Test-Bike mit silbernen Koffern' }
    const prompt = buildPolarstepsPrompt(seedStages[0]!, seedRoutepoints, draft, [], profile)
    expect(prompt).toContain(JSON.stringify(profile.greeting))
    expect(prompt).toContain(JSON.stringify(profile.farewell))
    expect(prompt).toContain(profile.ridersAndBikes)
    expect(prompt).not.toContain('Honda CRF1100')
    const withoutSalutations = buildPolarstepsPrompt(seedStages[0]!, [], draft, [], { ...profile, greeting: '', farewell: '' })
    expect(withoutSalutations).toContain('Keine Begrüßung verwenden')
    expect(withoutSalutations).toContain('Keine Verabschiedung verwenden')
    const defaults = buildPolarstepsPrompt(seedStages[0]!, [], draft)
    expect(defaults).toContain('"Hallo Freunde, "')
    expect(defaults).toContain('Viele Grüße, Sandy & Mario')
    expect(defaults).toContain('Honda NC750X schwarz DCT BJ 2024 mit SW-Motech DUSC')
  })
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
