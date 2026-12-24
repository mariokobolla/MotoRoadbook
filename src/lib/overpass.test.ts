import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildOverpassQuery, buildPoiMapsSearchUrl, describeOsmPoi, fetchOverpassPois, parseOverpassResponse, surfaceWarning } from './overpass'

const fixture = { elements: [
  { type: 'node', id: 1, lat: 43, lon: 18, tags: { amenity: 'cafe', name: 'Bistro & Kaffee', opening_hours: 'Mo-Su 09:00-18:00', surface: 'gravel', parking: 'yes', 'capacity:motorcycle': '4' } },
  { type: 'way', id: 2, center: { lat: 43.01, lon: 18.01 }, tags: { amenity: 'fuel', brand: 'Test-Tankstelle', operator: 'Betreiber', surface: 'asphalt', opening_hours: '24/7', access: 'customers' } },
  { type: 'relation', id: 3, center: { lat: 43.02, lon: 18 }, tags: { tourism: 'viewpoint' } },
] }
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })
describe('explicit OpenStreetMap Overpass search', () => {
  it('builds bounded node/way-only queries with exact coordinates and distinct pause/fuel filters', () => {
    const query = buildOverpassQuery({ lat: 43, lon: 18 }, 5, 'pause')
    expect(query).toContain('around:5000,43,18')
    expect(query).toContain('node(around:')
    expect(query).toContain('way(around:')
    expect(query).not.toMatch(/nwr|relation/)
    expect(query).toContain('[timeout:15]')
    expect(query).toContain('cafe|restaurant|fast_food')
    expect(query).toContain('viewpoint|attraction')
    expect(query).toContain('out center 25;')
    const fuel = buildOverpassQuery({ lat: 43, lon: 18 }, 10, 'fuel')
    expect(fuel).toContain('around:10000'); expect(fuel).toContain('"fuel"'); expect(fuel).not.toContain('cafe')
    const snap = buildOverpassQuery({ lat: 42.7, lon: 22.3 }, 2, 'snap')
    expect(snap).toContain('around:2000,42.7,22.3')
    expect(snap).toContain('parking|cafe|restaurant|fuel')
    expect(snap).toContain('["tourism"="viewpoint"]')
    expect(() => buildOverpassQuery({ lat: 999, lon: 18 }, 5, 'fuel')).toThrow()
    expect(() => buildOverpassQuery({ lat: 43, lon: 18 }, 100, 'fuel')).toThrow(/Radius/)
    const fallback = new URL(buildPoiMapsSearchUrl({ lat: 43, lon: 18 }, 'fuel'))
    expect(fallback.searchParams.get('query')).toBe('Tankstelle bei 43,18')
    expect(fallback.searchParams.get('hl')).toBe('de')
    expect(() => buildPoiMapsSearchUrl({ lat: 999, lon: 18 }, 'pause')).toThrow(/Koordinaten/)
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
    expect(url).toBe('https://overpass.private.coffee/api/interpreter')
    expect(result.endpoint).toBe(url)
    expect(options.method).toBe('POST')
    expect(new URLSearchParams(options.body).get('data')).toContain('around:5000,43,18')
    expect(options.credentials).toBe('omit')
    await expect(fetchOverpassPois({ lat: 43, lon: 18 }, 5, 'fuel')).rejects.toThrow(/429/)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  it.each([500, 503, 504])('fails over once from the mirror after HTTP %s', async (status) => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response('', { status })).mockResolvedValueOnce(new Response(JSON.stringify(fixture)))
    vi.stubGlobal('fetch', fetch)
    const result = await fetchOverpassPois({ lat: 43, lon: 18 }, 5, 'pause')
    expect(result.endpoint).toBe('https://overpass-api.de/api/interpreter')
    expect(result.pois).toHaveLength(3)
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter'])
    expect(fetch.mock.calls[0]![1].body).toBe(fetch.mock.calls[1]![1].body)
    expect(fetch.mock.calls[0]![1].signal.aborted).toBe(true)
    expect(fetch.mock.calls[1]![1].signal.aborted).toBe(true)
  })
  it('tries the second endpoint after a 15-second deadline and clears its independent timer on success', async () => {
    vi.useFakeTimers()
    let firstSignal: AbortSignal | undefined
    const fetch = vi.fn().mockImplementationOnce((_url: string, options: RequestInit) => new Promise<Response>((_resolve, reject) => {
      firstSignal = options.signal ?? undefined
      firstSignal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
    })).mockResolvedValueOnce(new Response(JSON.stringify(fixture)))
    vi.stubGlobal('fetch', fetch)
    const pending = fetchOverpassPois({ lat: 43, lon: 18 }, 5, 'pause')
    await vi.advanceTimersByTimeAsync(14_999)
    expect(fetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect((await pending).endpoint).toBe('https://overpass-api.de/api/interpreter')
    expect(firstSignal?.aborted).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('recognizes HTTP-200 server timeouts, rejects other partial data, and stops after two server failures', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ elements: [], remark: 'runtime error: Query timed out' })))
      .mockResolvedValueOnce(new Response(JSON.stringify(fixture)))
      .mockResolvedValueOnce(new Response('', { status: 502 }))
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ elements: [], remark: 'runtime error: out of memory' })))
    vi.stubGlobal('fetch', fetch)
    expect((await fetchOverpassPois({ lat: 43, lon: 18 }, 5, 'pause')).pois).toHaveLength(3)
    await expect(fetchOverpassPois({ lat: 43, lon: 18 }, 5, 'fuel')).rejects.toThrow(/502.*503/)
    await expect(fetchOverpassPois({ lat: 43, lon: 18 }, 5, 'fuel')).rejects.toThrow(/unvollständig/)
    expect(fetch).toHaveBeenCalledTimes(5)
  })
  it('does not contact a second service for other 4xx, malformed JSON/data or network failures', async () => {
    for (const response of [new Response('', { status: 400 }), new Response('', { status: 403 }), new Response('not json'), new Response('{}')]) {
      const fetch = vi.fn().mockResolvedValue(response)
      vi.stubGlobal('fetch', fetch)
      await expect(fetchOverpassPois({ lat: 43, lon: 18 }, 5, 'fuel')).rejects.toThrow()
      expect(fetch).toHaveBeenCalledTimes(1)
    }
    const fetch = vi.fn().mockRejectedValue(new TypeError('Network unavailable'))
    vi.stubGlobal('fetch', fetch)
    await expect(fetchOverpassPois({ lat: 43, lon: 18 }, 5, 'fuel')).rejects.toThrow(/Network/)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('bounds two hanging attempts to 30 seconds total and never fails over after caller cancellation', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn((_url: string, options: RequestInit) => new Promise<Response>((_resolve, reject) => {
      const abort = () => reject(new DOMException('Aborted', 'AbortError'))
      if (options.signal?.aborted) abort(); else options.signal?.addEventListener('abort', abort, { once: true })
    }))
    vi.stubGlobal('fetch', fetch)
    const pending = fetchOverpassPois({ lat: 43, lon: 18 }, 5, 'fuel')
    const assertion = expect(pending).rejects.toThrow(/beiden.*15 Sekunden.*15 Sekunden/)
    await vi.advanceTimersByTimeAsync(30_000); await assertion
    expect(fetch).toHaveBeenCalledTimes(2)
    const controller = new AbortController(), cancelled = fetchOverpassPois({ lat: 43, lon: 18 }, 5, 'fuel', controller.signal)
    const rejected = expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
    controller.abort(); await rejected
    await expect(fetchOverpassPois({ lat: 43, lon: 18 }, 5, 'fuel', controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(vi.getTimerCount()).toBe(0)
  })
})
