import { describe, expect, it } from 'vitest'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { buildKurvigerPlanUrl, generateKml, generateZumoGpx, kurvigerPointLimitWarning, parseGpxRouteOrTrack, parseKml } from './routeExport'
import { haversineKm } from './geo'
import { seedAccommodations, seedRoutepoints, seedStages, seedTrip } from '../db/seed'
import type { Accommodation, Routepoint, Stage } from '../types/tour'

const start = { ...seedAccommodations[0]!, id: 'start', lat: 0, lon: 0 }
const end = { ...start, id: 'end', name: 'Hotel & <Garage> "Süd"', lat: 0, lon: 0.3 }
const a: Routepoint = { ...seedRoutepoints[0]!, id: 'a', name: 'Brücke & <Café> "\'🚲', description: 'Warum? Aussicht & <Wasser> "klar".', lat: 0, lon: 0.1, stayMinutes: 15, category: 'sight' }
const b: Routepoint = { ...a, id: 'b', name: 'Pass', lon: 0.2 }
const stage: Stage = { ...seedStages[0]!, startAccommodationId: start.id, endAccommodationId: end.id, routepointIds: [b.id, a.id] }
const stays = { [start.id]: start, [end.id]: end }, points = { a, b }
const gpx = (body: string) => `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="test">${body}</gpx>`

describe('Kurviger and Garmin bridges', () => {
  it('builds exact start → stage order → end URLs, including repeated visits and zero coordinates', () => {
    expect(buildKurvigerPlanUrl(stage, start, [a, b], end)).toBe('https://kurviger.com/de/plan?point=0,0&point=0,0.2&point=0,0.1&point=0,0.3')
    const repeated = new URL(buildKurvigerPlanUrl({ ...stage, routepointIds: ['a', 'a'] }, start, [a], end))
    expect(repeated.searchParams.getAll('point')).toEqual(['0,0', '0,0.1', '0,0.1', '0,0.3'])
    const missingGps: Accommodation = { ...start }
    delete missingGps.lat
    expect(() => buildKurvigerPlanUrl(stage, missingGps, [a, b], end)).toThrow(/Unterkunft/)
    expect(() => buildKurvigerPlanUrl(stage, start, [a], end)).toThrow(/Etappenziel/)
  })
  it('exports well-formed GPX 1.1 with separate ordered wpt/rte sections and escaped text', () => {
    const xml = generateZumoGpx({ ...seedTrip, name: 'Tour <Nord> & "Süd"' }, [stage], stays, points)
    expect(XMLValidator.validate(xml)).toBe(true)
    expect(xml).toContain('version="1.1"')
    expect(xml).toContain('Tour &lt;Nord&gt; &amp; &quot;Süd&quot;')
    expect(xml).toContain('&apos;🚲')
    expect(xml.match(/<wpt /g)).toHaveLength(4)
    expect(xml.match(/<rtept /g)).toHaveLength(4)
    const parsed = parseGpxRouteOrTrack(xml)
    expect(parsed.source).toBe('route')
    expect(parsed.waypoints[2]?.description).toBe(a.description)
    expect(parsed.trackpoints.map((point) => point.lon)).toEqual([0, 0.2, 0.1, 0.3])
    expect(xml).not.toContain('bookingNumber')
    expect(() => generateZumoGpx(seedTrip, [{ ...stage, tripId: 'foreign' }], stays, points)).toThrow(/gehört nicht/)
    expect(() => generateZumoGpx(seedTrip, [stage], stays, {})).toThrow(/fehlt/)
  })
  it('exports all routes before tracks, preserving multi-segment reference geometry and tiny decimals', () => {
    const imported = parseGpxRouteOrTrack(gpx('<trk><name>Referenz</name><trkseg><trkpt lat="0" lon="0"/><trkpt lat="0" lon="0.1"><ele>123.5</ele></trkpt></trkseg><trkseg><trkpt lat="1" lon="0.1"/><trkpt lat="1" lon="0.2"/></trkseg></trk>'))
    const withTrack = { ...stage, importedTrack: { ...imported, importedAt: '2026-12-24T12:00:00Z' } }
    const xml = generateZumoGpx(seedTrip, [{ ...stage, id: 'second', dayNumber: 2 }, withTrack], { ...stays, start: { ...start, lat: 1e-7 } }, points)
    expect(XMLValidator.validate(xml)).toBe(true)
    expect(xml).toContain('lat="0.0000001"')
    expect(xml.lastIndexOf('</rte>')).toBeLessThan(xml.indexOf('<trk>'))
    const roundtrip = parseGpxRouteOrTrack(xml)
    expect(roundtrip.segments).toEqual(imported.segments)
    expect(roundtrip.distanceKm).toBe(imported.distanceKm)
  })
  it('normalizes the dateline to the GPX 1.1 longitude range in waypoints, routes and tracks', () => {
    const track = parseGpxRouteOrTrack(gpx('<trk><trkseg><trkpt lat="0" lon="180"/></trkseg></trk>'))
    const xml = generateZumoGpx(seedTrip, [{ ...stage, routepointIds: [], importedTrack: { ...track, importedAt: '2026-12-24T12:00:00Z' } }], { start: { ...start, lon: 180 }, end: { ...end, lon: -180 } }, {})
    expect(xml).not.toContain('lon="180"')
    expect(xml.match(/lon="-180"/g)).toHaveLength(5)
    expect(parseGpxRouteOrTrack(xml).trackpoints).toEqual([{ lat: 0, lon: -180 }])
  })
  it('exports only selected GPX sections and selected stages', () => {
    const track = parseGpxRouteOrTrack(gpx('<trk><trkseg><trkpt lat="0" lon="0"/><trkpt lat="0" lon="0.1"/></trkseg></trk>'))
    const tracked = { ...stage, importedTrack: { ...track, importedAt: '2026-12-24T12:00:00Z' } }
    const waypointsOnly = generateZumoGpx(seedTrip, [tracked], stays, points, { waypoints: true, route: false, track: false, accommodations: false })
    expect(waypointsOnly.match(/<wpt /g)).toHaveLength(2)
    expect(waypointsOnly).not.toContain('<rte>')
    expect(waypointsOnly).not.toContain('<trk>')
    const routeOnly = generateZumoGpx(seedTrip, [tracked], stays, points, { waypoints: false, route: true, track: false, accommodations: false })
    expect(routeOnly).not.toContain('<wpt ')
    expect(routeOnly.match(/<rte>/g)).toHaveLength(1)
    expect(routeOnly).not.toContain('<trk>')
    const trackOnly = generateZumoGpx(seedTrip, [tracked], stays, points, { waypoints: false, route: false, track: true, accommodations: false })
    expect(trackOnly).not.toContain('<wpt ')
    expect(trackOnly).not.toContain('<rte>')
    expect(trackOnly.match(/<trk>/g)).toHaveLength(1)
    const second = { ...stage, id: 'day-two', dayNumber: stage.dayNumber + 1 }
    const selected = generateZumoGpx(seedTrip, [second], stays, points, { waypoints: false, route: true, track: false, accommodations: false })
    expect(selected).toContain(`Tag ${second.dayNumber}`)
    expect(selected).not.toContain(`Tag ${stage.dayNumber} · ${stage.title}`)
  })
  it('warns when a Kurviger overview link exceeds 25 points', () => {
    expect(kurvigerPointLimitWarning(25)).toBe('')
    expect(kurvigerPointLimitWarning(26)).toMatch(/höchstens 25/)
  })
})

describe('GPX import', () => {
  it('detects elapsed timestamps on the selected geometry, normalizes offsets and excludes segment gaps', () => {
    const parsed = parseGpxRouteOrTrack(gpx('<rte><rtept lat="0" lon="0"><time>bad ignored route timestamp</time></rtept></rte><trk><trkseg><trkpt lat="0" lon="0"><time>2026-09-21T08:00:00+02:00</time></trkpt><trkpt lat="0" lon="1"><time>2026-09-21T07:00:00Z</time></trkpt></trkseg><trkseg><trkpt lat="1" lon="1"><time>2026-09-21T13:00:00Z</time></trkpt><trkpt lat="1" lon="2"><time>2026-09-21T13:20:30Z</time></trkpt></trkseg></trk>'))
    expect(parsed.durationMinutes).toBe(80.5)
    expect(parsed.segments).toHaveLength(2)
    expect(parsed.trackpoints[0]).toEqual({ lat: 0, lon: 0 })
    const route = parseGpxRouteOrTrack(gpx('<rte><rtept lat="0" lon="0"><time>2026-09-21T23:00:00Z</time></rtept><rtept lat="0" lon="1"><time>2026-09-22T01:00:00Z</time></rtept></rte>'))
    expect(route.durationMinutes).toBe(120)
  })
  it('keeps importing geometry when timestamps are absent, partial, malformed, impossible or reversed', () => {
    const start = '2026-09-21T08:00:00Z'
    for (const [first, last] of [[undefined, undefined], [start, undefined], [undefined, start], [start, 'broken'], [start, '2026-09-21T07:59:59Z'], [start, start], ['2026-02-30T08:00:00Z', '2026-03-02T09:00:00Z'], [start, '2026-09-21T25:00:00Z'], [start, '2026-09-21T10:00:00']]) {
      const parsed = parseGpxRouteOrTrack(gpx(`<trk><trkseg><trkpt lat="0" lon="0">${first ? `<time>${first}</time>` : ''}</trkpt><trkpt lat="0" lon="1">${last ? `<time>${last}</time>` : ''}</trkpt></trkseg></trk>`))
      expect(parsed.durationMinutes).toBeUndefined()
      expect(parsed.distanceKm).toBeGreaterThan(100)
      if (first || last) expect(parsed.warnings.join(' ')).toMatch(/Zeitstempel/)
    }
  })
  it('prefers tracks over simplified routes and sums Haversine legs without a road multiplier or segment gaps', () => {
    const parsed = parseGpxRouteOrTrack(gpx('<wpt lat="0" lon="0.1"><name>Café &amp; Pause</name><desc><![CDATA[<b>Warum hier?</b> & Aussicht]]></desc></wpt><rte><rtept lat="0" lon="0"/><rtept lat="0" lon="40"/></rte><trk><trkseg><trkpt lat="0" lon="0"/><trkpt lat="0" lon="0.1"/></trkseg><trkseg><trkpt lat="40" lon="0"/><trkpt lat="40" lon="0.1"/></trkseg></trk>'))
    expect(parsed.distanceKm).toBeCloseTo(haversineKm({ lat: 0, lon: 0 }, { lat: 0, lon: 0.1 }) + haversineKm({ lat: 40, lon: 0 }, { lat: 40, lon: 0.1 }), 10)
    expect(parsed.trackpoints).toHaveLength(4)
    expect(parsed.waypoints[0]).toMatchObject({ name: 'Café & Pause', description: '<b>Warum hier?</b> & Aussicht' })
    expect(parsed.warnings).toHaveLength(1)
  })
  it('supports namespace-prefixed routes and single-point tracks with zero distance', () => {
    const parsed = parseGpxRouteOrTrack('<g:gpx xmlns:g="http://www.topografix.com/GPX/1/1"><g:rte><g:rtept lat="1" lon="2"><g:name>Start</g:name></g:rtept><g:rtept lat="1" lon="3"/></g:rte></g:gpx>')
    expect(parsed.waypoints[0]?.name).toBe('Start')
    expect(parsed.distanceKm).toBeCloseTo(haversineKm({ lat: 1, lon: 2 }, { lat: 1, lon: 3 }), 10)
    expect(parseGpxRouteOrTrack(gpx('<trk><trkseg><trkpt lat="0" lon="0"/></trkseg></trk>')).distanceKm).toBe(0)
  })
  it.each([
    ['<gpx><trk></gpx>', /XML/],
    [gpx('<wpt lat="0" lon="0"/>'), /weder Trackpoints/],
    [gpx('<rte><rtept lat="" lon="2"/></rte>'), /lat/],
    [gpx('<trk><trkseg><trkpt lat="91" lon="2"/></trkseg></trk>'), /Koordinaten/],
    ['<!DOCTYPE gpx [<!ENTITY x "test">]><gpx>&x;</gpx>', /DTD/],
  ])('rejects invalid GPX rather than claiming an exact distance', (xml, message) => {
    expect(() => parseGpxRouteOrTrack(xml)).toThrow(message)
  })
})

describe('KML exchange', () => {
  it('round-trips MyMaps-compatible lon,lat points, Unicode, descriptions and own extended fields', () => {
    const xml = generateKml('Tour & <Pässe>', [a, b])
    expect(XMLValidator.validate(xml)).toBe(true)
    expect(xml).toContain('<coordinates>0.1,0,0</coordinates>')
    expect(parseKml(xml).points).toEqual([a, b].map(({ name, category, lat, lon, stayMinutes, description, wikipediaUrl }) => ({ name, category, lat, lon, stayMinutes, description, ...(wikipediaUrl ? { wikipediaUrl } : {}) })))
    const parser = new XMLParser()
    expect(parser.parse(xml).kml.Document.name).toBe('Tour & <Pässe>')
  })
  it('reads nested prefixed MyMaps folders, warns about non-point geometry and leaves HTML as text', () => {
    const xml = '<k:kml xmlns:k="http://www.opengis.net/kml/2.2"><k:Document><k:Folder><k:Placemark><k:name>Google-Ziel</k:name><k:description><![CDATA[<b>Parkplatz</b> & Pause]]></k:description><k:Point><k:coordinates>17.8,43.3,25</k:coordinates></k:Point></k:Placemark><k:Placemark><k:LineString><k:coordinates>0,0 1,1</k:coordinates></k:LineString></k:Placemark></k:Folder></k:Document></k:kml>'
    const result = parseKml(xml)
    expect(result.points[0]).toEqual({ name: 'Google-Ziel', category: 'other', lat: 43.3, lon: 17.8, stayMinutes: 0, description: '<b>Parkplatz</b> & Pause' })
    expect(result.warnings[0]).toMatch(/1 Placemark/)
  })
  it('rejects malformed or out-of-range points without partial import', () => {
    expect(() => parseKml('<kml><Placemark><Point><coordinates>181,0</coordinates></Point></Placemark></kml>')).toThrow(/GPS/)
    expect(() => parseKml('<kml><Placemark><Point><coordinates>,</coordinates></Point></Placemark></kml>')).toThrow(/lon/)
    expect(() => parseKml('<kml><NetworkLink/></kml>')).toThrow(/Keine KML/)
    expect(() => generateZumoGpx({ ...seedTrip, name: '\u0001' }, [stage], stays, points)).toThrow(/XML 1.0/)
  })
})
