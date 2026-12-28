import { describe, expect, it, vi } from 'vitest'
import { parseBrouterGeoJson, buildBrouterProfile, createDefaultStreetRouting, createStreetRouteCache, routeStreetLeg, streetLegKey } from './streetRouting'
import type { StreetRoutingAvoidOptions } from '../types/tour'
import { parseTrip } from './tourValidation'
import { seedTrip, seedRoutepoints } from '../db/seed'

const noAvoid: StreetRoutingAvoidOptions = {
  avoidMotorways: false, avoidToll: false, avoidFerries: false, avoidUnpaved: false, avoidTownsAndSignals: false,
}
const geoJson = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: [[13, 47], [13.1, 47.1]] }, properties: {} }],
}
const osrm = {
  code: 'Ok',
  routes: [{ distance: 23_400, geometry: { type: 'LineString', coordinates: [[13, 47], [13.1, 47.1]] } }],
}

describe('street routing', () => {
  it('parses BRouter GeoJSON coordinates and measures the route geometry', () => {
    const result = parseBrouterGeoJson(geoJson)
    expect(result.engine).toBe('brouter')
    expect(result.geometry).toEqual([{ lon: 13, lat: 47 }, { lon: 13.1, lat: 47.1 }])
    expect(result.distanceKm).toBeGreaterThan(10)
  })

  it('builds profile penalties for toggled avoids and town / signal preferences', () => {
    const script = buildBrouterProfile('moto_smooth', {
      ...noAvoid, avoidMotorways: true, avoidToll: true, avoidFerries: true, avoidUnpaved: true, avoidTownsAndSignals: true,
    })
    expect(script).toContain('highway=motorway|motorway_link then 30')
    expect(script).toContain('toll=yes then 25')
    expect(script).toContain('route=ferry|shuttle_train then 80')
    expect(script).toContain('surface=unpaved|gravel|ground|dirt|fine_gravel|compacted then 40')
    expect(script).toContain('highway=residential then 12')
    expect(script).toContain('greater estimated_town_class 0')
    expect(script).toContain('highway=traffic_signals then 1200')
    expect(script).toContain('highway=stop then 250')
    expect(buildBrouterProfile('transit_fast', noAvoid)).not.toContain('traffic_signals')
    expect(buildBrouterProfile('moto_curvy', noAvoid)).toContain('highway=secondary|tertiary|unclassified then 0.75')
    expect(buildBrouterProfile('transit_fast', noAvoid)).toContain('highway=motorway|motorway_link|trunk then 0.7')
    expect(buildBrouterProfile('enduro_gravel', noAvoid)).toContain('highway=track then 0.8')
  })

  it('falls back to OSRM after a BRouter 502 response', async () => {
    const fetcher: typeof fetch = vi.fn(async (input) => {
      if (String(input).startsWith('https://brouter.de/')) return new Response('unavailable', { status: 502 })
      return new Response(JSON.stringify(osrm), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })
    const result = await routeStreetLeg({ lat: 47, lon: 13 }, { lat: 47.1, lon: 13.1 }, 'moto_smooth', noAvoid, { fetcher })
    expect(result.engine).toBe('osrm')
    expect(result.distanceKm).toBe(23.4)
    expect(result.note).toContain('ohne BRouter-Ortsvermeidung')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('falls back to OSRM when BRouter exceeds the request timeout', async () => {
    const fetcher: typeof fetch = vi.fn((input, init) => {
      if (String(input).startsWith('https://brouter.de/')) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
        })
      }
      return Promise.resolve(new Response(JSON.stringify(osrm), { status: 200 }))
    })
    const result = await routeStreetLeg({ lat: 47, lon: 13 }, { lat: 47.1, lon: 13.1 }, 'moto_curvy', noAvoid, { fetcher, timeoutMs: 1 })
    expect(result.engine).toBe('osrm')
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('does not contact fallback services after an explicit cancellation', async () => {
    const fetcher: typeof fetch = vi.fn((_input, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
    }))
    const controller = new AbortController()
    const pending = routeStreetLeg({ lat: 47, lon: 13 }, { lat: 47.1, lon: 13.1 }, 'moto_smooth', noAvoid, { fetcher, signal: controller.signal })
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('uses the built-in BRouter GET profile when a remote profile is rejected', async () => {
    const fetcher: typeof fetch = vi.fn(async (input) => {
      if (String(input).includes('?')) return new Response(JSON.stringify(geoJson), { status: 200 })
      return new Response('remote profile rejected', { status: 400 })
    })
    const result = await routeStreetLeg({ lat: 47, lon: 13 }, { lat: 47.1, lon: 13.1 }, 'moto_curvy', noAvoid, { fetcher })
    expect(result.engine).toBe('brouter_builtin')
    expect(result.note).toContain('ohne Remote-Profil-Vermeidung')
    expect(String(vi.mocked(fetcher).mock.calls[1]?.[0])).toContain('profile=trekking')
  })

  it('validates and keeps optional V4 route caches on the pearl chain', () => {
    const [from, to] = seedRoutepoints
    const routing = createDefaultStreetRouting()
    routing.routes[streetLegKey(from!.id, to!.id)] = createStreetRouteCache(from!, to!, 'moto_smooth', routing.defaultAvoid, {
      distanceKm: 24, geometry: [{ lat: from!.lat, lon: from!.lon }, { lat: to!.lat, lon: to!.lon }], engine: 'brouter',
    })
    const trip = parseTrip({
      ...seedTrip,
      pearlChain: {
        pointIds: [from!.id, to!.id], cutAfterPointIds: [],
        options: { mode: 'distance', maxKm: 200, maxDrivingMinutes: 240, averageSpeedKmh: 45, departureTime: '09:00', sunsetTime: '18:30', sunsetBufferMinutes: 0 },
        streetRouting: routing,
      },
    })
    expect(trip.pearlChain?.streetRouting?.routes[streetLegKey(from!.id, to!.id)]).toMatchObject({ distanceKm: 24, engine: 'brouter' })
    expect(() => parseTrip({
      ...seedTrip,
      pearlChain: {
        ...trip.pearlChain,
        streetRouting: {
          ...routing,
          routes: { [streetLegKey(from!.id, to!.id)]: { ...routing.routes[streetLegKey(from!.id, to!.id)], geometry: [{ lat: 91, lon: 0 }, { lat: 0, lon: 0 }] } },
        },
      },
    })).toThrow(/GPS/)
  })
})
