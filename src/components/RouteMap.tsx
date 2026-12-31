import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MapPin } from 'lucide-react'
import { isRoutepointDimmed, mapsCheckUrl, stageAccommodationConnections, validCoordinates, type Coordinates } from '../lib/geo'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import type { Accommodation, ResearchNote, Routepoint, StreetRouteCache, TrackPoint } from '../types/tour'
import type { GuardianPosition } from '../lib/tourGuardian'
import OfflineRouteSvg from './OfflineRouteSvg'
import { tileSources } from '../lib/mapTiles'
import { streetLegKey } from '../lib/streetRouting'
import { getResearchNoteRegion, researchRegionExtent } from '../lib/researchRegion'
import { roadSurfaceLabels, roadSurfaceWarning } from '../lib/roadSurface'
const noAccommodations: Accommodation[] = []
const noCuts: string[] = []
const dayColors = ['#b66b3c', '#326b9a', '#8a5e9c', '#4b8064', '#b08b2c', '#a34d4d']

type InteractionMode = 'info' | 'tap' | 'draw'
type PointAction = 'toggle' | 'park'

export default function RouteMap({ points, allPoints, selectedPointIds, cutAfterPointIds = noCuts, streetRoutes, trackSegments, partialTrack = false, gpsPosition, accommodations = noAccommodations, startAccommodationId, endAccommodationId, interactionMode = 'info', onPointAction, onDrawPath, liveStatus, onUndoLast, focusedPointId, researchNotes = noResearchNotes, researchPoints, onOpenResearchNote, preferCanvas = true }: {
  points: Routepoint[]
  allPoints?: Routepoint[]
  selectedPointIds?: string[]
  cutAfterPointIds?: string[]
  streetRoutes?: StreetRouteCache[]
  trackSegments?: TrackPoint[][]
  partialTrack?: boolean
  gpsPosition?: GuardianPosition
  accommodations?: Accommodation[]
  startAccommodationId?: string
  endAccommodationId?: string
  interactionMode?: InteractionMode
  onPointAction?: (point: Routepoint, action: PointAction) => void
  onDrawPath?: (path: Coordinates[]) => void
  liveStatus?: string
  onUndoLast?: () => void
  focusedPointId?: string
  researchNotes?: ResearchNote[]
  researchPoints?: Routepoint[]
  onOpenResearchNote?: (note: ResearchNote) => void
  preferCanvas?: boolean
}) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const tiles = useRef<L.TileLayer | null>(null)
  const route = useRef<L.LayerGroup | null>(null)
  const drawing = useRef<{ points: Coordinates[]; line: L.Polyline; pointerId: number } | null>(null)
  const onDrawPathRef = useRef(onDrawPath)
  const onPointActionRef = useRef(onPointAction)
  const onOpenResearchNoteRef = useRef(onOpenResearchNote)
  const gpsMarker = useRef<L.Marker | null>(null), gpsAccuracy = useRef<L.Circle | null>(null)
  const online = useOnlineStatus()
  const [tileError, setTileError] = useState(false)
  const [mode, setMode] = useState<'auto' | 'offline' | 'online'>('auto')
  const [tileSource, setTileSource] = useState<keyof typeof tileSources>('de')
  const [showResearchRegions, setShowResearchRegions] = useState(true)
  const sketch = mode === 'offline' || mode === 'auto' && (!online || tileError)
  const visiblePoints = allPoints ?? points
  const mappedPoints = useMemo(() => visiblePoints.filter((point) => validCoordinates(point)), [visiblePoints])
  const regionPoints = researchPoints ?? allPoints ?? points
  const regions = useMemo(() => researchNotes.flatMap((note) => {
    const region = getResearchNoteRegion(note, regionPoints)
    return region ? [{ note, region }] : []
  }), [researchNotes, regionPoints])
  const chosenIds = useMemo(() => new Set(selectedPointIds ?? points.map((point) => point.id)), [selectedPointIds, points])
  const invalid = points.some((point) => !validCoordinates(point)) || !!trackSegments?.some((segment) => segment.some((point) => !validCoordinates(point)))
  const hasPoints = mappedPoints.length > 0 || accommodations.some((stay) => stay.lat !== undefined && stay.lon !== undefined) || !!trackSegments?.some((segment) => segment.length) || !!gpsPosition || regions.length > 0
  useEffect(() => { onDrawPathRef.current = onDrawPath }, [onDrawPath])
  useEffect(() => { onPointActionRef.current = onPointAction }, [onPointAction])
  useEffect(() => { onOpenResearchNoteRef.current = onOpenResearchNote }, [onOpenResearchNote])

  useEffect(() => {
    if (!container.current || invalid || sketch) return
    const instance = L.map(container.current, { scrollWheelZoom: false, preferCanvas }).setView([45, 17], 5)
    map.current = instance
    route.current = L.layerGroup().addTo(instance)
    const observer = new ResizeObserver(() => instance.invalidateSize({ pan: false }))
    observer.observe(container.current)
    return () => {
      observer.disconnect()
      instance.remove()
      map.current = null
      route.current = null
      gpsMarker.current = null
      gpsAccuracy.current = null
    }
  }, [invalid, sketch])

  useEffect(() => {
    const instance = map.current
    const group = route.current
    if (!instance || !group || invalid) return
    group.clearLayers()
    const coordinates: L.LatLngTuple[] = []
    if (showResearchRegions) for (const { note, region } of regions) {
      const center: L.LatLngTuple = [region.lat, region.lon]
      const shape = L.circle(center, {
        radius: region.radiusKm * 1000, color: '#b66b3c', weight: 2, opacity: 0.48,
        dashArray: '7 8', fillColor: '#b66b3c', fillOpacity: 0.07, bubblingMouseEvents: false,
      }).addTo(group)
      shape.on('click', () => onOpenResearchNoteRef.current?.(note))
      const label = region.label?.trim() || note.title
      const marker = L.marker(center, {
        title: `Recherche-Notiz öffnen: ${label}`,
        icon: L.divIcon({ className: 'research-region-marker', html: `<span>📄 ${escapeHtml(label)}</span>`, iconSize: [220, 44], iconAnchor: [110, 22] }),
      }).addTo(group)
      marker.on('click', () => onOpenResearchNoteRef.current?.(note))
      marker.getElement()?.setAttribute('role', 'button')
      marker.getElement()?.setAttribute('aria-label', `Recherche-Notiz öffnen: ${label}`)
      coordinates.push(...researchRegionExtent(region).map((point) => [point.lat, point.lon] as L.LatLngTuple))
    }
    if (!trackSegments?.length || partialTrack) {
      const position = (id: string | undefined) => {
        const stay = accommodations.find((item) => item.id === id)
        return stay?.lat !== undefined && stay.lon !== undefined ? { lat: stay.lat, lon: stay.lon } : undefined
      }
      for (const connection of stageAccommodationConnections(position(startAccommodationId), points, position(endAccommodationId))) {
        const line: L.LatLngTuple[] = connection.map((point) => [point.lat, point.lon])
        L.polyline(line, { color: '#667085', weight: 3, opacity: 0.7, dashArray: '6 8' }).addTo(group)
        coordinates.push(...line)
      }
      let day = 0
      const routesByLeg = new Map((streetRoutes ?? []).map((route) => [streetLegKey(route.fromId, route.toId), route]))
      for (let index = 1; index < points.length; index++) {
        const previous = points[index - 1]!, current = points[index]!
        if (cutAfterPointIds.includes(previous.id)) day++
        const streetRoute = routesByLeg.get(streetLegKey(previous.id, current.id))
        const line: L.LatLngTuple[] = streetRoute?.geometry.every(validCoordinates)
          ? streetRoute.geometry.map((point) => [point.lat, point.lon])
          : [[previous.lat, previous.lon], [current.lat, current.lon]]
        L.polyline(line, partialTrack ? { color: '#667085', weight: 3, opacity: 0.7, dashArray: '6 8' } : { color: dayColors[day % dayColors.length], weight: 5, opacity: 0.88 }).addTo(group)
        coordinates.push(...line)
      }
      if (points.length === 1) coordinates.push([points[0]!.lat, points[0]!.lon])
    }
    for (const segment of trackSegments ?? []) {
      const line: L.LatLngTuple[] = segment.map((point) => [point.lat, point.lon])
      L.polyline(line, { color: '#b66b3c', weight: 5, opacity: 0.9 }).addTo(group)
      coordinates.push(...line)
    }
    const chainIndexes = new Map<string, number>()
    points.forEach((point, index) => { if (!chainIndexes.has(point.id)) chainIndexes.set(point.id, index + 1) })
    mappedPoints.forEach((point) => {
      const selected = chosenIds.has(point.id) && !isRoutepointDimmed(point, chosenIds)
      const number = chainIndexes.get(point.id)
      const dimmed = isRoutepointDimmed(point, chosenIds)
      const markerClass = `route-number-icon ${dimmed ? 'route-point-dimmed' : ''} ${point.status === 'parked' ? 'route-point-parked' : ''} ${point.id === focusedPointId ? 'route-point-focused' : ''}`
      const popup = document.createElement('div')
      popup.className = 'route-popup'
      const title = document.createElement('strong')
      title.textContent = `${number ? `${number}. ` : ''}${point.name}`
      const description = document.createElement('p')
      description.textContent = `Warum bin ich hier? ${point.description || 'Beschreibung noch offen.'}`
      const coordinatesText = document.createElement('p')
      coordinatesText.textContent = `${point.lat}, ${point.lon} · ${point.stayMinutes} Min.${point.status === 'parked' ? ' · Geparkt' : ''}`
      const surfaceText = document.createElement('p')
      surfaceText.textContent = `Belag: ${roadSurfaceLabels[point.roadSurface ?? 'unknown']}${point.roadConditionNote ? ` · ${point.roadConditionNote}` : ''}${roadSurfaceWarning(point) ? ` · ${roadSurfaceWarning(point)}` : ''}`
      const link = document.createElement('a')
      link.href = mapsCheckUrl(point)
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.textContent = 'Google Maps · Maps-Check'
      popup.append(title, description, coordinatesText, surfaceText, link)
      if (point.sourceUrl) {
        const source = document.createElement('a')
        source.href = point.sourceUrl; source.target = '_blank'; source.rel = 'noopener noreferrer'; source.textContent = 'Quelle öffnen'
        popup.append(document.createElement('br'), source)
      }
      const button = (label: string, action: PointAction) => {
        const element = document.createElement('button')
        element.type = 'button'
        element.className = 'button secondary small'
        element.textContent = label
        element.addEventListener('click', () => onPointActionRef.current?.(point, action))
        popup.append(element)
      }
      if (interactionMode === 'info') {
        button(selected ? 'Aus Kette entfernen' : 'In Kette aufnehmen', 'toggle')
        button(point.status === 'parked' ? 'Aktivieren' : 'Parken', 'park')
      }
      const marker = L.marker([point.lat, point.lon], {
        title: `${number ? `${number}. ` : 'Nicht ausgewählt · '}${point.name}${dimmed ? ' · gedimmt' : ''}`,
        alt: `${number ? `${number}. ` : ''}${point.name}${dimmed ? ' · geparkt oder nicht ausgewählt' : ''}`,
        icon: L.divIcon({ className: markerClass, html: `<span>${number ?? '•'}</span>`, iconSize: [44, 44], iconAnchor: [22, 22] }),
      })
      if (interactionMode === 'info') marker.bindPopup(popup)
      marker.on('click', () => {
        if (interactionMode === 'tap') onPointActionRef.current?.(point, 'toggle')
      })
      marker.addTo(group)
      coordinates.push([point.lat, point.lon])
    })
    for (const stay of accommodations) {
      if (stay.lat === undefined || stay.lon === undefined || !validCoordinates({ lat: stay.lat, lon: stay.lon })) continue
      coordinates.push([stay.lat, stay.lon])
      const popup = document.createElement('div'), title = document.createElement('strong'), link = document.createElement('a')
      const role = stay.id === startAccommodationId && stay.id === endAccommodationId ? 'Start / Ziel' : stay.id === startAccommodationId ? 'Start' : stay.id === endAccommodationId ? 'Ziel' : 'Unterkunft'
      title.textContent = `${role}: ${stay.name}`
      link.href = mapsCheckUrl({ lat: stay.lat, lon: stay.lon }); link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'Google Maps · Maps-Check'
      popup.append(title, document.createElement('br'), link)
      L.marker([stay.lat, stay.lon], { title: `${role}: ${stay.name}`, icon: L.divIcon({ className: `route-stay-icon ${role === 'Start' ? 'route-stay-start' : role === 'Ziel' ? 'route-stay-end' : ''}`, html: '<span>H</span>', iconSize: [44, 44], iconAnchor: [22, 22] }) }).bindPopup(popup).addTo(group)
    }
    if (gpsMarker.current) {
      const location = gpsMarker.current.getLatLng()
      coordinates.push([location.lat, location.lng])
    }
    if (coordinates.length === 1) instance.setView(coordinates[0]!, 12, { animate: false })
    else if (coordinates.length > 1) instance.fitBounds(L.latLngBounds(coordinates), { padding: [35, 35], maxZoom: 13, animate: false })
  }, [points, mappedPoints, chosenIds, cutAfterPointIds, streetRoutes, invalid, trackSegments, partialTrack, accommodations, startAccommodationId, endAccommodationId, sketch, interactionMode, regions, showResearchRegions, focusedPointId])

  useEffect(() => {
    if (sketch || !focusedPointId || !map.current) return
    const point = mappedPoints.find((item) => item.id === focusedPointId)
    if (!point) return
    map.current.flyTo([point.lat, point.lon], Math.max(map.current.getZoom(), 12), { duration: 0.6 })
  }, [focusedPointId, mappedPoints, sketch])

  useEffect(() => {
    const instance = map.current
    const element = container.current
    if (!instance || !element || interactionMode !== 'draw') return
    const position = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect()
      return instance.containerPointToLatLng(L.point(event.clientX - rect.left, event.clientY - rect.top))
    }
    const start = (event: PointerEvent) => {
      if (event.button !== 0) return
      event.preventDefault()
      const point = position(event)
      const line = L.polyline([point], { color: '#174dba', weight: 5, dashArray: '8 7' }).addTo(instance)
      drawing.current = { points: [{ lat: point.lat, lon: point.lng }], line, pointerId: event.pointerId }
      instance.dragging.disable()
      element.setPointerCapture(event.pointerId)
    }
    const move = (event: PointerEvent) => {
      const current = drawing.current
      if (!current || current.pointerId !== event.pointerId) return
      const point = position(event)
      const last = current.points[current.points.length - 1]!
      if (instance.distance(L.latLng(last.lat, last.lon), point) < 150) return
      current.points.push({ lat: point.lat, lon: point.lng })
      current.line.addLatLng(point)
    }
    const finish = (event: PointerEvent) => {
      const current = drawing.current
      if (!current || current.pointerId !== event.pointerId) return
      const point = position(event)
      const last = current.points[current.points.length - 1]!
      if (instance.distance(L.latLng(last.lat, last.lon), point) >= 20) {
        current.points.push({ lat: point.lat, lon: point.lng })
        current.line.addLatLng(point)
      }
      drawing.current = null
      instance.dragging.enable()
      current.line.remove()
      if (current.points.length >= 2) onDrawPathRef.current?.(current.points)
    }
    element.addEventListener('pointerdown', start)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
    return () => {
      element.removeEventListener('pointerdown', start)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      if (drawing.current) { drawing.current.line.remove(); drawing.current = null; instance.dragging.enable() }
    }
  }, [interactionMode, sketch, invalid])

  useEffect(() => {
    const instance = map.current
    if (!instance || invalid) return
    if (!gpsPosition) {
      gpsMarker.current?.remove(); gpsAccuracy.current?.remove()
      gpsMarker.current = null; gpsAccuracy.current = null
      return
    }
    const location: L.LatLngTuple = [gpsPosition.lat, gpsPosition.lon]
    if (!gpsMarker.current) {
      gpsMarker.current = L.marker(location, {
        title: 'Eigener GPS-Standort', keyboard: false, interactive: false, zIndexOffset: 1000,
        icon: L.divIcon({ className: 'guardian-position-icon', html: '<span></span>', iconSize: [20, 20], iconAnchor: [10, 10] }),
      }).addTo(instance)
      gpsMarker.current.getElement()?.setAttribute('role', 'img')
      gpsMarker.current.getElement()?.setAttribute('aria-label', 'Eigener GPS-Standort')
      gpsAccuracy.current = L.circle(location, { radius: gpsPosition.accuracyMeters, color: '#146bd1', fillOpacity: 0.08, weight: 1, interactive: false }).addTo(instance)
      instance.panInside(location, { padding: [30, 30], animate: false })
    } else {
      gpsMarker.current.setLatLng(location)
      gpsAccuracy.current?.setLatLng(location).setRadius(gpsPosition.accuracyMeters)
    }
  }, [gpsPosition, invalid, sketch])

  useEffect(() => {
    const instance = map.current
    if (!instance || !online || !hasPoints || invalid || sketch) return
    const source = tileSources[tileSource]
    const layer = L.tileLayer(source.url, { maxZoom: 19, attribution: source.attribution })
    let loadingTimeout: ReturnType<typeof setTimeout> | undefined
    layer.on('tileerror', () => setTileError(true))
    layer.on('loading', () => { clearTimeout(loadingTimeout); loadingTimeout = setTimeout(() => setTileError(true), 10_000) })
    layer.on('load', () => clearTimeout(loadingTimeout))
    tiles.current = layer
    layer.addTo(instance)
    return () => {
      clearTimeout(loadingTimeout)
      layer.remove()
      layer.off()
      tiles.current = null
    }
  }, [tileSource, online, hasPoints, invalid, sketch])

  return (
    <section className="route-map-panel" aria-label="Kartenübersicht">
      <div className="map-mode-controls"><label>Kartenmodus<select value={mode} onChange={(event) => setMode(event.target.value === 'offline' ? 'offline' : event.target.value === 'online' ? 'online' : 'auto')}><option value="auto">Automatisch</option><option value="offline">Offline-Skizze</option><option value="online">Online-Karte</option></select></label><label>Kartensprache<select value={tileSource} onChange={(event) => { setTileSource(event.target.value === 'local' ? 'local' : 'de'); setTileError(false) }}><option value="de">Deutsch (OSM.de)</option><option value="local">Lokal (OSM.org)</option></select></label></div>
      {researchNotes.length > 0 && <div className="map-region-toggle"><button type="button" className="button secondary small" aria-pressed={showResearchRegions} onClick={() => setShowResearchRegions((value) => !value)}>Notiz-Regionen · {showResearchRegions ? 'Ein' : 'Aus'}</button></div>}
      {invalid ? <p className="notice error" role="alert">Karte nicht darstellbar: Ein Ziel hat ungültige GPS-Koordinaten. Bitte im Ziele-Pool korrigieren.</p> : <><div hidden={sketch}><div className={`route-map ${interactionMode === 'draw' ? 'route-map-drawing' : ''}`} ref={container} role="region" aria-label="Interaktive Routenkarte" /></div>{sketch && <OfflineRouteSvg points={mappedPoints} routePoints={points} selectedPointIds={[...chosenIds]} cutAfterPointIds={cutAfterPointIds} {...(focusedPointId ? { focusedPointId } : {})} {...(streetRoutes ? { streetRoutes } : {})} interactionMode={interactionMode} {...(onPointAction ? { onPointAction } : {})} {...(onDrawPath ? { onDrawPath } : {})} accommodations={accommodations} {...(startAccommodationId ? { startAccommodationId } : {})} {...(endAccommodationId ? { endAccommodationId } : {})} {...(trackSegments ? { trackSegments } : {})} partialTrack={partialTrack} {...(gpsPosition ? { gpsPosition } : {})} researchNotes={researchNotes} researchPoints={regionPoints} showResearchRegions={showResearchRegions} {...(onOpenResearchNote ? { onOpenResearchNote } : {})} />}{mappedPoints.length < visiblePoints.length && <p className="feedback">Ziele ohne gültige GPS-Koordinaten wurden aus der Karte ausgelassen.</p>}</>}
      {liveStatus && <div className="map-live-status" role="status"><span>{liveStatus}</span><button type="button" className="button secondary small" disabled={!onUndoLast} onClick={onUndoLast}>↩️ Letzten zurück</button></div>}
      <div className={`map-notice ${!online || tileError ? 'map-unavailable' : ''}`} role="status"><MapPin size={17} aria-hidden="true" /><p>Kartenkacheln nur online – Reihenfolge &amp; Koordinaten bleiben offline verfügbar{tileError && online ? '. Kartenkacheln konnten nicht geladen werden.' : ''}</p>
        {tileError && online && <button className="button secondary small" onClick={() => { setTileError(false); tiles.current?.redraw() }}>Kacheln erneut laden</button>}
      </div>
      <p className="map-disclaimer">{partialTrack ? 'Nur die durchgezogenen Abschnitte sind berechnete Straßenrouten; gestrichelte Linien sind gerade Schätzverbindungen.' : trackSegments?.length ? 'Die Linie zeigt die gespeicherte Routengeometrie, Marker zeigen die unabhängig geplanten Ziele. Abweichungen prüfen.' : streetRoutes?.length ? 'Berechnete Abschnitte folgen der gespeicherten Straßenroute; übrige Verbindungen sind gerade Schätzlinien.' : 'Die Linienfarbe unterscheidet die geplanten Tagesabschnitte; ohne Straßenrouting verbindet die Linie Ziele direkt.'} Online-Kacheln: {tileSources[tileSource].host}. IP-Adresse und Kartenausschnitt werden an den gewählten Anbieter übertragen, auch beim Sprachwechsel. In der Offline-Skizze keine Kachelabfrage, kein Offline-Kachel-Download.</p>
      {gpsPosition && !invalid && <div className="guardian-map-location"><span>Blauer Punkt: eigener Standort · ±{Math.round(gpsPosition.accuracyMeters).toLocaleString('de-DE')} m</span><button className="button secondary small" onClick={() => { if (sketch) container.current?.parentElement?.parentElement?.querySelector<SVGElement>('[data-gps]')?.focus(); else map.current?.setView([gpsPosition.lat, gpsPosition.lon], 13, { animate: false }) }}>Meinen Standort anzeigen</button></div>}
    </section>
  )
}

const noResearchNotes: ResearchNote[] = []
function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}
