import type { ResearchNote, ResearchNoteRegion, Routepoint } from '../types/tour'
import { validCoordinates, type Coordinates } from './geo'

const EARTH_RADIUS_KM = 6371.0088
const MIN_REGION_RADIUS_KM = 10
const REGION_PADDING_KM = 5

function distanceKm(a: Coordinates, b: Coordinates) {
  const radians = Math.PI / 180
  const lat1 = a.lat * radians, lat2 = b.lat * radians
  const deltaLat = (b.lat - a.lat) * radians, deltaLon = (b.lon - a.lon) * radians
  const haversine = Math.sin(deltaLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(haversine)))
}

export function getResearchNoteRegion(note: ResearchNote, points: readonly Routepoint[]): ResearchNoteRegion | undefined {
  if (note.showOnMap === false) return undefined
  const linked = new Set(note.linkedPointIds ?? [])
  const locations = points.filter((point) => linked.has(point.id) && validCoordinates(point))
  if (locations.length) {
    const lat = locations.reduce((sum, point) => sum + point.lat, 0) / locations.length
    const sinLon = locations.reduce((sum, point) => sum + Math.sin(point.lon * Math.PI / 180), 0)
    const cosLon = locations.reduce((sum, point) => sum + Math.cos(point.lon * Math.PI / 180), 0)
    const lon = Math.atan2(sinLon, cosLon) * 180 / Math.PI
    const radiusKm = Math.max(MIN_REGION_RADIUS_KM, Math.max(...locations.map((point) => distanceKm({ lat, lon }, point))) + REGION_PADDING_KM)
    return { lat, lon, radiusKm, ...(note.region?.label ? { label: note.region.label } : {}) }
  }
  return note.region
}

export function researchRegionExtent(region: ResearchNoteRegion): Coordinates[] {
  const latitudeDelta = region.radiusKm / (Math.PI * EARTH_RADIUS_KM / 180)
  const longitudeDelta = latitudeDelta / Math.max(0.0001, Math.cos(region.lat * Math.PI / 180))
  const wrapLongitude = (longitude: number) => ((longitude + 180) % 360 + 360) % 360 - 180
  return [
    { lat: Math.max(-90, region.lat - latitudeDelta), lon: region.lon },
    { lat: Math.min(90, region.lat + latitudeDelta), lon: region.lon },
    { lat: region.lat, lon: wrapLongitude(region.lon - longitudeDelta) },
    { lat: region.lat, lon: wrapLongitude(region.lon + longitudeDelta) },
  ]
}
