import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildOverpassQuery, describeOsmPoi, fetchOverpassPois, parseOverpassResponse, surfaceWarning } from './overpass'

const fixture = { elements: [
  { type: 'node', id: 1, lat: 43, lon: 18, tags: { amenity: 'cafe', name: 'Bistro & Kaffee', opening_hours: 'Mo-Su 09:00-18:00', surface: 'gravel', parking: 'yes', 'capacity:motorcycle': '4' } },
  { type: 'way', id: 2, center: { lat: 43.01, lon: 18.01 }, tags: { amenity: 'fuel', brand: 'Test-Tankstelle', operator: 'Betreiber', surface: 'asphalt', opening_hours: '24/7', access: 'customers' } },
  { type: 'relation', id: 3, center: { lat: 43.02, lon: 18 }, tags: { tourism: 'viewpoint' } },
] }
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })
describe('explicit OpenStreetMap Overpass search', () => {
  it('builds bounded key-free node/way/relation queries with exact coordinates and distinct pause/fuel filters', () => {
    const query = buildOverpassQuery({ lat: 43, lon: 18 }, 5, 'pause')
    expect(query).toContain('around:5000,43,18')
    expect(query).toContain('nwr')
    expect(query).toContain('cafe|restaurant|fast_food')
    expect(query).toContain('viewpoint|attraction')
    expect(query).toContain('out center tags')
    const fuel = buildOverpassQuery({ lat: 43, lon: 18 }, 10, 'fuel')
    expect(fuel).toContain('around:10000'); expect(fuel).toContain('"fuel"'); expect(fuel).not.toContain('cafe')
    const snap = buildOverpassQuery({ lat: 42.7, lon: 22.3 }, 2, 'snap')
    expect(snap).toContain('around:2000,42.7,22.3')
    expect(snap).toContain('parking|cafe|restaurant|fuel')
    expect(snap).toContain('["tourism"="viewpoint"]')
    expect(() => buildOverpassQuery({ lat: 999, lon: 18 }, 5, 'fuel')).toThrow()
    expect(() => buildOverpassQuery({ lat: 43, lon: 18 }, 100, 'fuel')).toThrow(/Radius/)
  })
  it('parses node coordinates and area centers with hours, surfaces, brands, access and parking, without inventing road conditions', () => {
    const pois = parseOverpassResponse(fixture)
    expect(pois).toHaveLength(3)
    expect(pois[0]).toMatchObject({ name: 'Bistro & Kaffee', openingHours: 'Mo-Su 09:00-18:00', surface: 'gravel', parking: 'parking: yes · capacity:motorcycle: 4' })
    expect(pois[1]).toMatchObject({ type: 'way', lat: 43.01, category: 'fuel', brand: 'Test-Tankstelle', operator: 'Betreiber', surface: 'asphalt', access: 'customers' })
    expect(pois[2]).toMatchObject({ category: 'sight', name: 'OSM viewpoint (relation 3)' })
    expect(describeOsmPoi(pois[0]!)).toContain('unbefestigt')
    expect(describeOsmPoi(pois[0]!)).toContain('Keine Aussage über die Zufahrtsstraße')
    expect(surfaceWarning('asphalt')).toBe(false); expect(surfaceWarning('asphalt;unpaved')).toBe(true)
    expect(parseOverpassResponse({ elements: [...fixture.elements, fixture.elements[0]] })).toHaveLength(3)
    expect(parseOverpassResponse({ elements: [] })).toEqual([])
    expect(parseOverpassResponse({ elements: [{ type: 'way', id: 8, center: { lat: 42.7, lon: 22.3 }, tags: { amenity: 'parking', name: 'Ufer-Parkplatz', opening_hours: '24/7' } }] })[0]).toMatchObject({ category: 'other', osmValue: 'parking', lat: 42.7, lon: 22.3, openingHours: '24/7' })
  })
  it('rejects timeout/partial results, malformed tags and invalid or missing geometry', () => {
    expect(() => parseOverpassResponse({ elements: [], remark: 'runtime error: timeout' })).toThrow(/unvollständig/)
    expect(() => parseOverpassResponse({})).toThrow(/Array/)
    for (const change of [{ lat: 99 }, { id: 0 }, { tags: { amenity: 'fuel', opening_hours: 24 } }]) expect(() => parseOverpassResponse({ elements: [{ ...fixture.elements[0], ...change }] })).toThrow()
    expect(() => parseOverpassResponse({ elements: [{ type: 'way', id: 1, tags: { amenity: 'fuel' } }] })).toThrow(/mittelpunkt/)
  })
  it('sends one explicit form POST, returns sorted results and surfaces overload errors without retry', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify(fixture))).mockResolvedValueOnce(new Response('', { status: 429 }))
    vi.stubGlobal('fetch', fetch)
    const result = await fetchOverpassPois({ lat: 43, lon: 18 }, 5, 'pause')
    expect(result.pois.map((poi) => poi.id)).toEqual([1, 2, 3])
    const [url, options] = fetch.mock.calls[0]!
    expect(url).toBe('https://overpass-api.de/api/interpreter')
    expect(options.method).toBe('POST')
    expect(new URLSearchParams(options.body).get('data')).toContain('around:5000,43,18')
    expect(options.credentials).toBe('omit')
    await expect(fetchOverpassPois({ lat: 43, lon: 18 }, 5, 'fuel')).rejects.toThrow(/429/)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  it('cancels a hanging request after 30 seconds and propagates caller cancellation', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn((_url: string, options: RequestInit) => new Promise<Response>((_resolve, reject) => {
      const abort = () => reject(new DOMException('Aborted', 'AbortError'))
      if (options.signal?.aborted) abort(); else options.signal?.addEventListener('abort', abort, { once: true })
    }))
    vi.stubGlobal('fetch', fetch)
    const pending = fetchOverpassPois({ lat: 43, lon: 18 }, 5, 'fuel')
    const assertion = expect(pending).rejects.toThrow(/30 Sekunden/)
    await vi.advanceTimersByTimeAsync(30_000); await assertion
    const controller = new AbortController(), cancelled = fetchOverpassPois({ lat: 43, lon: 18 }, 5, 'fuel', controller.signal)
    const rejected = expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
    controller.abort(); await rejected
    expect(vi.getTimerCount()).toBe(0)
  })
})
