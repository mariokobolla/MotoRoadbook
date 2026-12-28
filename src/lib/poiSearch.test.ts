import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchFastPois, parsePhotonResponse, parseWikipediaGeoSearch } from './poiSearch'
import { haversineKm } from './geo'

afterEach(() => vi.unstubAllGlobals())

const center = { lat: 43.3, lon: 17.8 }

describe('fast Photon and Wikipedia POI search', () => {
  it('parses Photon categories, coordinates, source links and distances', () => {
    const pois = parsePhotonResponse({ features: [
      { properties: { osm_key: 'amenity', osm_value: 'fuel', osm_id: 7, osm_type: 'N', name: 'Tankstelle' }, geometry: { coordinates: [17.81, 43.31] } },
      { properties: { osm_key: 'amenity', osm_value: 'cafe', osm_id: 8, osm_type: 'W', name: 'Café' }, geometry: { coordinates: [17.82, 43.32] } },
      { properties: { osm_key: 'tourism', osm_value: 'hotel', name: 'Hotel' }, geometry: { coordinates: [17.83, 43.33] } },
      { properties: { osm_key: 'amenity', osm_value: 'fuel', osm_id: 7, osm_type: 'N', name: 'Doppelter Tankstellen-Treffer' }, geometry: { coordinates: [17.81, 43.31] } },
    ] }, center)
    expect(pois).toHaveLength(3)
    expect(pois[0]).toMatchObject({ name: 'Tankstelle', category: 'fuel', sourceUrl: 'https://www.openstreetmap.org/node/7' })
    expect(pois[1]).toMatchObject({ category: 'food', sourceUrl: 'https://www.openstreetmap.org/way/8' })
    expect(pois[2]).toMatchObject({ category: 'accommodation' })
    expect(pois[0]!.distanceKm).toBeGreaterThan(0)
    expect(parsePhotonResponse({ features: [{ properties: { osm_key: 'amenity', osm_value: 'fuel', name: 'Tanke' }, geometry: { coordinates: [17.81, 43.31] } }] }, center, 'fuel')).toHaveLength(1)
    expect(() => parsePhotonResponse({ features: [{ properties: { osm_key: 'amenity', osm_value: 'fuel' }, geometry: { coordinates: [999, 43] } }] }, center)).toThrow(/GPS/)
  })

  it('parses nearby Wikipedia articles with direct article URLs and distances', () => {
    const pois = parseWikipediaGeoSearch({ query: { geosearch: [
      { pageid: 42, title: 'Stari Most', lat: 43.3373, lon: 17.8148, dist: 4300 },
      { pageid: 43, title: 'Altstadt Mostar', lat: 43.334, lon: 17.81, dist: 3900 },
    ] } }, center)
    expect(pois).toHaveLength(2)
    expect(pois[0]).toMatchObject({ category: 'sight', source: 'wikipedia', sourceUrl: 'https://de.wikipedia.org/wiki/Stari_Most' })
    expect(pois[0]!.distanceKm).toBeGreaterThan(0)
    expect(() => parseWikipediaGeoSearch({ query: { geosearch: [{ pageid: 1, title: 'Bad', lat: 91, lon: 0 }] } }, center)).toThrow(/GPS/)
  })

  it('requests both free sources only on demand with the exact bounded query parameters', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ features: [] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ query: { geosearch: [] } })))
    vi.stubGlobal('fetch', fetch)
    const result = await fetchFastPois(center, 'pause')
    expect(result.pois).toEqual([])
    expect(fetch).toHaveBeenCalledTimes(2)
    const urls = fetch.mock.calls.map(([url]) => new URL(String(url)))
    expect(urls[0]!.origin + urls[0]!.pathname).toBe('https://photon.komoot.io/api')
    expect(urls[0]!.searchParams.get('q')).toBe('Café Restaurant Hotel Sehenswürdigkeit Ort')
    const bbox = urls[0]!.searchParams.get('bbox')!.split(',').map(Number)
    expect(bbox[0]).toBeLessThan(center.lon)
    expect(bbox[1]).toBeLessThan(center.lat)
    expect(bbox[2]).toBeGreaterThan(center.lon)
    expect(bbox[3]).toBeGreaterThan(center.lat)
    expect(haversineKm(center, { lat: bbox[1]!, lon: center.lon })).toBeCloseTo(10, 5)
    expect(haversineKm(center, { lat: bbox[3]!, lon: center.lon })).toBeCloseTo(10, 5)
    expect(urls[0]!.searchParams.getAll('osm_tag')).toEqual(expect.arrayContaining(['amenity:cafe', 'amenity:restaurant', 'amenity:fuel']))
    expect(urls[1]!.searchParams.get('origin')).toBe('*')
    expect(urls[1]!.searchParams.get('gscoord')).toBe('43.3|17.8')
    expect(urls[1]!.searchParams.get('gsradius')).toBe('10000')
    expect(urls[1]!.searchParams.get('gslimit')).toBe('15')
    expect(urls[1]!.searchParams.get('format')).toBe('json')
  })

  it('excludes remote results and sorts remaining results by haversine distance', async () => {
    const feature = (id: number, lon: number, lat: number) => ({
      properties: { osm_key: 'tourism', osm_value: 'hotel', osm_id: id, name: String(id) }, geometry: { coordinates: [lon, lat] },
    })
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ features: [feature(1, 13.4, 52.5), feature(2, 17.82, 43.3), feature(3, 17.801, 43.3)] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ query: { geosearch: [] } })))
    vi.stubGlobal('fetch', fetch)
    const result = await fetchFastPois(center, 'pause', undefined, 5)
    expect(result.pois.map((poi) => poi.id)).toEqual(['3', '2'])
    expect(result.pois.every((poi) => poi.distanceKm <= 5)).toBe(true)
    expect(new URL(String(fetch.mock.calls[1]![0])).searchParams.get('gsradius')).toBe('5000')
  })

  it('keeps points just inside the selected radius and removes points just outside it', async () => {
    const latAt = (km: number) => center.lat + km / 6371.0088 * 180 / Math.PI
    const feature = (id: number, lat: number) => ({
      properties: { osm_key: 'amenity', osm_value: 'fuel', osm_id: id }, geometry: { coordinates: [center.lon, lat] },
    })
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ features: [feature(1, latAt(4.999)), feature(2, latAt(5.001))] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ query: { geosearch: [] } })))
    vi.stubGlobal('fetch', fetch)
    const result = await fetchFastPois(center, 'fuel', undefined, 5)
    expect(result.pois.map((poi) => poi.id)).toEqual(['1'])
    expect(new URL(String(fetch.mock.calls[0]![0])).searchParams.getAll('osm_tag')).toEqual(['amenity:fuel'])
  })

  it('returns an empty result if every service supplies distant hits', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ features: [{ properties: { osm_key: 'tourism', osm_value: 'hotel', osm_id: 1 }, geometry: { coordinates: [13.4, 52.5] } }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ query: { geosearch: [{ pageid: 2, title: 'Fern', lat: 52.5, lon: 13.4 }] } })))
    vi.stubGlobal('fetch', fetch)
    expect((await fetchFastPois(center, 'pause', undefined, 5)).pois).toEqual([])
  })
})
