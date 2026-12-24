import { describe, expect, it } from 'vitest'
import { evaluatePosition } from './tourGuardian'
import { seedAccommodations, seedRoutepoints, seedStages } from '../db/seed'
import { referenceCountries } from '../db/countries'

const evaluate = (lat: number, lon: number) => evaluatePosition(lat, lon, seedStages, seedRoutepoints, seedAccommodations, referenceCountries)

describe('offline Tour-Wächter', () => {
  it.each([
    ['SLO', 46.056, 14.505], ['HR', 45.815, 15.982], ['GR', 37.982, 23.728],
    ['BG', 42.697, 23.321], ['RO', 44.426, 26.102],
  ])('recognizes the WZ1 reference at %s without guaranteeing the actual network', (code, lat, lon) => {
    const result = evaluate(lat, lon)
    expect(result.level).toBe('safe_wz1')
    expect(result.coverage).toBe('reference_wz1')
    expect(result.country?.code).toBe(code)
    expect(result.instruction).toContain('keine Roaming-Garantie')
  })

  it.each([
    ['BIH', 43.856, 18.413], ['MNE', 42.43, 19.26], ['AL', 41.327, 19.819],
    ['SRB', 44.817, 20.457], ['NMK', 42, 21.43], ['RKS', 42.66, 21.16],
    ['CH', 47.3769, 8.5417], ['TR', 39.9334, 32.8597], ['GE', 41.7151, 44.8271],
    ['GB', 51.5074, -0.1278], ['MA', 31.6295, -7.9811],
  ])('warns inside the schematic %s area even without matching country rows', (code, lat, lon) => {
    const result = evaluatePosition(lat, lon, [], [], [], [])
    expect(result.level).toBe('inside_wz3')
    expect(result.country?.code).toBe(code)
    expect(result.instruction).toContain('Datenroaming & Mailbox deaktivieren')
    expect(result.instruction).toMatch(code === 'RKS' ? /Grenz-Haftpflichtversicherung.*10–15/ : /Papier ausdrucken/)
  })

  it.each([
    ['CH', 47.59, 7.59], ['TR', 41.98, 27.01], ['GE', 41.22, 43.80],
  ])('warns near a %s reference border even outside the area', (code, lat, lon) => {
    const result = evaluate(lat + 0.06, lon - 0.06)
    expect(result.level).not.toBe('safe_wz1')
    expect(result.nearestWz3.code).toBe(code)
  })

  it('warns on the Croatian side of the Brod crossing and includes local country guidance', () => {
    const result = evaluate(45.20, 18.01)
    expect(result.level).toBe('approaching_wz3')
    expect(result.nearestWz3.code).toBe('BIH')
    expect(result.nearestWz3.distanceKm).toBeGreaterThan(0)
    expect(result.nearestWz3.distanceKm).toBeLessThan(15)
    expect(result.instruction).toContain(referenceCountries.find((country) => country.countryCode === 'BIH')!.roamingWarning)
  })

  it('checks distance along outline edges, on either side of the 15 km threshold', () => {
    const north = (km: number) => 45.24 + km / 6371.0088 * 180 / Math.PI
    const near = evaluate(north(14.999), 15.78), far = evaluate(north(15.001), 15.78)
    expect(near.nearestWz3.distanceKm).toBeCloseTo(14.999, 5)
    expect(near.level).toBe('approaching_wz3')
    expect(far.nearestWz3.distanceKm).toBeCloseTo(15.001, 5)
    expect(far.level).toBe('safe_wz1')
  })

  it('never presents an uncovered location as verified WZ1 safety', () => {
    const result = evaluate(40.71, -74)
    expect(result.coverage).toBe('unknown')
    expect(result.country).toBeUndefined()
    expect(result.instruction).toContain('keine Entwarnung')
  })

  it('finds the nearest goal by air distance and its earliest assigned stage, not the nearest hotel', () => {
    const goal = seedRoutepoints.find((point) => point.id === 'point-blagaj')!
    const stages = [
      { ...seedStages[0]!, id: 'later', dayNumber: 5, routepointIds: [goal.id] },
      { ...seedStages[0]!, id: 'earlier', dayNumber: 2, routepointIds: [goal.id] },
    ]
    const result = evaluatePosition(goal.lat + 0.0064, goal.lon, stages, seedRoutepoints, seedAccommodations, [])
    expect(result.nearestRoutepoint?.point.id).toBe(goal.id)
    expect(result.nearestRoutepoint?.distanceKm).toBeCloseTo(0.71165, 4)
    expect(result.matchingStage?.id).toBe('earlier')
    expect(stages[0]?.id).toBe('later')
  })

  it('keeps unassigned goals unassigned rather than linking an unrelated nearby stage', () => {
    const point = { ...seedRoutepoints[0]!, id: 'unassigned' }
    const result = evaluatePosition(point.lat, point.lon, seedStages, [point], seedAccommodations, [])
    expect(result.nearestRoutepoint?.distanceKm).toBe(0)
    expect(result.matchingStage).toBeUndefined()
  })

  it('uses the closest geocoded hotel and arriving stage only when there are no goals', () => {
    const stay = seedAccommodations.find((item) => item.id === 'stay-mostar')!
    const result = evaluatePosition(stay.lat!, stay.lon!, seedStages, [], seedAccommodations, [])
    expect(result.nearestRoutepoint).toBeUndefined()
    expect(result.nearestAccommodation?.accommodation.id).toBe(stay.id)
    expect(result.matchingStage?.endAccommodationId).toBe(stay.id)
    const withoutGps = { ...stay }
    delete withoutGps.lat; delete withoutGps.lon
    expect(evaluatePosition(46, 14, [], [], [withoutGps], []).matchingStage).toBeUndefined()
  })

  it('rejects invalid current, goal and incomplete hotel coordinates explicitly', () => {
    expect(() => evaluate(NaN, 15)).toThrow(/ungültige GPS/)
    expect(() => evaluate(91, 15)).toThrow(/ungültige GPS/)
    expect(() => evaluatePosition(46, 14, [], [{ ...seedRoutepoints[0]!, lon: Infinity }], [], [])).toThrow(/Ziel/)
    const incomplete = { ...seedAccommodations[0]! }
    delete incomplete.lon
    expect(() => evaluatePosition(46, 14, [], [], [incomplete], [])).toThrow(/Unterkunft/)
  })
})
