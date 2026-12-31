import { describe, expect, it } from 'vitest'
import { parseRoutepoint } from './tourValidation'
import { roadSurfaceClass, roadSurfaceLabels, roadSurfaceWarning } from './roadSurface'

const routepoint = {
  id: 'point', tripId: 'trip', name: 'Pass', category: 'pass', lat: 45, lon: 16,
  stayMinutes: 0, description: '', links: [],
}

describe('road-surface fields', () => {
  it('validates and retains optional surface and source metadata on a routepoint', () => {
    expect(parseRoutepoint({ ...routepoint, roadSurface: 'asphalt' }).roadSurface).toBe('asphalt')
    expect(roadSurfaceLabels.asphalt).toBe('Asphalt')
    expect(roadSurfaceClass('gravel')).toBe('road-surface-gravel')
    expect(parseRoutepoint({
      ...routepoint, roadSurface: 'gravel', roadConditionNote: 'Loose stones',
      sourceUrl: 'https://ontrip.de/report', sourceYear: 2021,
    })).toMatchObject({
      roadSurface: 'gravel', roadConditionNote: 'Loose stones',
      sourceUrl: 'https://ontrip.de/report', sourceYear: 2021,
    })
    expect(() => parseRoutepoint({ ...routepoint, roadSurface: 'mud' })).toThrow(/roadSurface/)
    expect(() => parseRoutepoint({ ...routepoint, sourceYear: 2021.5 })).toThrow(/sourceYear/)
  })

  it('marks sources at least three years old for a renewed surface check', () => {
    expect(roadSurfaceWarning({ sourceYear: 2021 }, 2024)).toMatch(/erneut prüfen/)
    expect(roadSurfaceWarning({ sourceYear: 2022 }, 2024)).toBeUndefined()
    expect(roadSurfaceWarning({}, 2024)).toBeUndefined()
  })
})
