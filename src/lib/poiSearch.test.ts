import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchFastPois, parsePhotonResponse, parseWikipediaGeoSearch } from './poiSearch'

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
    expect(Object.fromEntries(urls[0]!.searchParams)).toEqual({
      q: 'Café Restaurant Hotel Sehenswürdigkeit Ort', lat: '43.3', lon: '17.8', zoom: '12',
      location_bias_scale: '0.1', lang: 'de', limit: '15',
    })
    expect(urls[1]!.searchParams.get('origin')).toBe('*')
    expect(urls[1]!.searchParams.get('gscoord')).toBe('43.3|17.8')
    expect(urls[1]!.searchParams.get('gsradius')).toBe('10000')
    expect(urls[1]!.searchParams.get('gslimit')).toBe('15')
    expect(urls[1]!.searchParams.get('format')).toBe('json')
  })
})
