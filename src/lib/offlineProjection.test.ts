import { describe, expect, it } from 'vitest'
import { createOfflineProjection, interpolatePosition } from './offlineProjection'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import OfflineRouteSvg from '../components/OfflineRouteSvg'
import { seedAccommodations, seedRoutepoints } from '../db/seed'

describe('offline SVG projection', () => {
  it('renders a dashed direct accommodation connection for a day with no destinations', () => {
    const [start, end] = seedAccommodations
    const markup = renderToStaticMarkup(createElement(OfflineRouteSvg, {
      points: [], accommodations: [start!, end!], startAccommodationId: start!.id, endAccommodationId: end!.id,
    }))
    expect(markup).toContain('class="sketch-stay-connection"')
    expect(markup).toContain(`Start: ${start!.name}`)
    expect(markup).toContain(`Ziel: ${end!.name}`)
  })
  it('renders independent GPX segments, numbered destinations and hotels with source coordinate links', () => {
    const markup = renderToStaticMarkup(createElement(OfflineRouteSvg, {
      points: seedRoutepoints.slice(0, 1), accommodations: seedAccommodations.slice(0, 1),
      trackSegments: [[{ lat: 43, lon: 17 }, { lat: 43, lon: 18 }], [{ lat: 44, lon: 19 }, { lat: 44, lon: 20 }]],
    }))
    expect(markup.match(/class="sketch-route"/g)).toHaveLength(2)
    expect(markup).toContain('1. Stari Most')
    expect(markup).toContain('Unterkunft: Gästehaus Dubrovnik')
    expect(markup).toContain('query=43.3373,17.8148&amp;hl=de')
    expect(markup).toContain('sketch-north')
    expect(markup).toContain('sketch-scale')
  })
  it('fits all coordinates inside bounds with north up, equal local scale and a real distance bar', () => {
    const points = [{ lat: 43, lon: 17 }, { lat: 45, lon: 20 }, { lat: 44, lon: 18 }]
    const map = createOfflineProjection(points)
    for (const point of points) {
      const { x, y } = map.project(point)
      expect(x).toBeGreaterThanOrEqual(48); expect(x).toBeLessThanOrEqual(752)
      expect(y).toBeGreaterThanOrEqual(48); expect(y).toBeLessThanOrEqual(432)
    }
    expect(map.project({ lat: 45, lon: 18 }).y).toBeLessThan(map.project({ lat: 43, lon: 18 }).y)
    expect(map.scalePixels).toBeCloseTo(map.scaleKm * map.pixelsPerKm)
    expect(map.scalePixels).toBeLessThanOrEqual(100)
  })
  it('centers a focused marker in the offline map projection', () => {
    const focus = { lat: 44, lon: 18 }
    const map = createOfflineProjection([{ lat: 43, lon: 17 }, focus, { lat: 45, lon: 20 }], 800, 480, 48, focus)
    expect(map.project(focus)).toEqual({ x: 400, y: 240 })
  })
  it('handles the date line, repeated points and poles without an almost-worldwide box or NaN', () => {
    const map = createOfflineProjection([{ lat: 0, lon: 179 }, { lat: 0, lon: -179 }])
    expect(map.bounds.east - map.bounds.west).toBeCloseTo(2)
    expect(interpolatePosition({ lat: 0, lon: 179 }, { lat: 0, lon: -179 }, 0.5).lon).toBe(-180)
    for (const lat of [0, 90, -90]) {
      const single = createOfflineProjection([{ lat, lon: 10 }, { lat, lon: 10 }])
      expect(single.project({ lat, lon: 10 })).toEqual({ x: 400, y: 240 })
      expect(Number.isFinite(single.scalePixels)).toBe(true)
    }
    expect(() => createOfflineProjection([])).toThrow(/Koordinaten/)
    expect(() => createOfflineProjection([{ lat: 91, lon: 0 }])).toThrow(/Koordinaten/)
    expect(() => createOfflineProjection([{ lat: 0, lon: 0 }], 80, 80)).toThrow(/Abmessungen/)
  })
})
