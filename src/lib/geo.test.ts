import { describe, expect, it } from 'vitest'
import { estimatedRoadKm, haversineKm, insertCheapest, isRoutepointDimmed, mapsCheckUrl, movePointAfter, nearestNeighbor, sortPointsAlongCorridor, stageAccommodationConnections } from './geo'
import type { Routepoint } from '../types/tour'

const point = (id: string, lon: number): Routepoint => ({ id, tripId: 'trip', name: id, category: 'other', lat: 0, lon, stayMinutes: 0, description: '', links: [] })

describe('geographic estimates', () => {
  it('connects accommodations directly when the day has no intermediate points', () => {
    const start = { lat: 43, lon: 17 }, end = { lat: 44, lon: 18 }
    expect(stageAccommodationConnections(start, [], end)).toEqual([[start, end]])
    expect(stageAccommodationConnections(start, [], undefined)).toEqual([])
    expect(stageAccommodationConnections(start, [], start)).toEqual([])
    const via = { lat: 43.5, lon: 17.5 }
    expect(stageAccommodationConnections(start, [via], end)).toEqual([[start, via], [via, end]])
  })
  it('estimates Berlin–Paris, preserves symmetry and applies exactly the requested 1.35 road factor', () => {
    const berlin = { lat: 52.52, lon: 13.405 }, paris = { lat: 48.8566, lon: 2.3522 }
    expect(haversineKm(berlin, paris)).toBeCloseTo(877.46, 2)
    expect(haversineKm(paris, berlin)).toBe(haversineKm(berlin, paris))
    expect(estimatedRoadKm(berlin, paris)).toBe(haversineKm(berlin, paris) * 1.35)
    expect(haversineKm(berlin, berlin)).toBe(0)
  })
  it('handles the dateline and antipodes and rejects invalid GPS before generating links', () => {
    expect(haversineKm(point('a', 179.5), point('b', -179.5))).toBeCloseTo(111.195, 3)
    expect(haversineKm(point('a', 0), point('b', 180))).toBeCloseTo(20015.114, 3)
    expect(mapsCheckUrl({ lat: -12.5, lon: 130 })).toBe('https://www.google.com/maps/search/?api=1&query=-12.5,130&hl=de')
    expect(() => haversineKm({ lat: NaN, lon: 0 }, point('b', 0))).toThrow()
    expect(() => mapsCheckUrl({ lat: 91, lon: 0 })).toThrow()
  })
})

describe('nearest-neighbor pearl chain', () => {
  const points = [point('a', 0), point('b', 4), point('c', 1), point('d', 3), point('e', 2)]
  it('removes obvious zigzags without losing, duplicating or mutating visits', () => {
    const sorted = nearestNeighbor(points)
    expect(sorted.map((item) => item.id)).toEqual(['a', 'c', 'e', 'd', 'b'])
    expect(points.map((item) => item.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(new Set(sorted.map((item) => item.id)).size).toBe(points.length)
  })

  describe('pearl-chain insert and move', () => {
    const tripPoints = [point('start', 0), point('11', 10), point('12', 20), point('end', 30)]
    it('inserts a new point at the cheapest leg while preserving fixed start and end', () => {
      const newPoint = point('black-sea', 15)
      expect(insertCheapest(tripPoints, newPoint, { startPointId: 'start', endPointId: 'end' }).map(({ id }) => id))
        .toEqual(['start', '11', 'black-sea', '12', 'end'])
    })
    it('moves an existing point directly after the requested predecessor without mutating input', () => {
      expect(movePointAfter(tripPoints, 'end', '11').map(({ id }) => id)).toEqual(['start', '11', 'end', '12'])
      expect(tripPoints.map(({ id }) => id)).toEqual(['start', '11', '12', 'end'])
    })
  })
  it('reserves fixed endpoints and breaks equidistant ties in input order', () => {
    expect(nearestNeighbor(points, 'd', 'c').map((item) => item.id)).toEqual(['d', 'b', 'e', 'a', 'c'])
    expect(nearestNeighbor([point('a', 0), point('west', -1), point('east', 1)]).map((item) => item.id)).toEqual(['a', 'west', 'east'])
  })
  it('handles empty/singleton chains and rejects invalid endpoints or duplicate IDs', () => {
    expect(nearestNeighbor([])).toEqual([])
    expect(nearestNeighbor([points[0]!])).toEqual([points[0]])
    expect(() => nearestNeighbor(points, 'missing')).toThrow(/ausgewählte/)
    expect(() => nearestNeighbor(points, 'a', 'a')).toThrow(/verschiedene/)
    expect(() => nearestNeighbor([points[0]!, points[0]!])).toThrow(/einmal/)
  })
  it('sorts magnet-corridor matches in the drawn direction and leaves parked or unselected points dimmed', () => {
    const route = [point('east', 2), point('outside', 2.2), point('west', 0), point('middle', 1)]
    expect(sortPointsAlongCorridor(route, [{ lat: 0, lon: 0 }, { lat: 0, lon: 2 }], 10).map(({ id }) => id))
      .toEqual(['west', 'middle', 'east'])
    expect(sortPointsAlongCorridor(route, [{ lat: 0, lon: 2 }, { lat: 0, lon: 0 }], 10).map(({ id }) => id))
      .toEqual(['east', 'middle', 'west'])
    const active = point('active', 0), parked = { ...point('parked', 1), status: 'parked' as const }
    expect(isRoutepointDimmed(active, new Set(['active']))).toBe(false)
    expect(isRoutepointDimmed(active, new Set())).toBe(true)
    expect(isRoutepointDimmed(parked, new Set(['parked']))).toBe(true)
  })
})
