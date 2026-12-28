import { describe, expect, it } from 'vitest'
import type { ResearchNote, Routepoint } from '../types/tour'
import { getResearchNoteRegion, researchRegionExtent } from './researchRegion'

const points: Routepoint[] = [
  { id: 'a', tripId: 'trip', name: 'A', category: 'sight', lat: 43, lon: 18, stayMinutes: 0, description: '', links: [] },
  { id: 'b', tripId: 'trip', name: 'B', category: 'sight', lat: 43.1, lon: 18, stayMinutes: 0, description: '', links: [] },
  { id: 'bad', tripId: 'trip', name: 'Ungültig', category: 'sight', lat: 99, lon: 18, stayMinutes: 0, description: '', links: [] },
]
const note: ResearchNote = {
  id: 'note', title: 'Küste', tag: 'region', content: 'Vergleich',
  linkedPointIds: ['a', 'b', 'missing', 'bad'], region: { lat: 40, lon: 20, radiusKm: 60 },
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z',
}

describe('research note map regions', () => {
  it('centers a padded circle around linked points with valid coordinates', () => {
    expect(getResearchNoteRegion(note, points)).toMatchObject({ lat: 43.05, lon: 18, radiusKm: expect.any(Number) })
    expect(getResearchNoteRegion(note, points)!.radiusKm).toBeGreaterThan(10)
  })

  it('uses the manual region only when no linked points have usable coordinates', () => {
    expect(getResearchNoteRegion({ ...note, linkedPointIds: ['missing', 'bad'] }, points)).toEqual(note.region)
    expect(getResearchNoteRegion({ ...note, linkedPointIds: ['a'], showOnMap: false }, points)).toBeUndefined()
  })

  it('keeps offline projection extent coordinates valid at the antimeridian', () => {
    expect(researchRegionExtent({ lat: 10, lon: 179.9, radiusKm: 50 }).every((point) => point.lat >= -90 && point.lat <= 90 && point.lon >= -180 && point.lon <= 180)).toBe(true)
  })
})
