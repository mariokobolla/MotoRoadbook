import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MapPin } from 'lucide-react'
import { mapsCheckUrl, validCoordinates } from '../lib/geo'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import type { Accommodation, Routepoint, TrackPoint } from '../types/tour'
import type { GuardianPosition } from '../lib/tourGuardian'
import OfflineRouteSvg from './OfflineRouteSvg'
const noAccommodations: Accommodation[] = []

export default function RouteMap({ points, trackSegments, gpsPosition, accommodations = noAccommodations }: { points: Routepoint[]; trackSegments?: TrackPoint[][]; gpsPosition?: GuardianPosition; accommodations?: Accommodation[] }) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const tiles = useRef<L.TileLayer | null>(null)
  const route = useRef<L.LayerGroup | null>(null)
  const gpsMarker = useRef<L.Marker | null>(null), gpsAccuracy = useRef<L.Circle | null>(null)
  const online = useOnlineStatus()
  const [tileError, setTileError] = useState(false)
  const [mode, setMode] = useState<'auto' | 'offline' | 'online'>('auto')
  const sketch = mode === 'offline' || mode === 'auto' && (!online || tileError)
  const invalid = points.some((point) => !validCoordinates(point)) || !!trackSegments?.some((segment) => segment.some((point) => !validCoordinates(point)))

  useEffect(() => {
    if (!container.current || invalid || sketch) return
    const instance = L.map(container.current, { scrollWheelZoom: false, preferCanvas: true }).setView([45, 17], 5)
    map.current = instance
    route.current = L.layerGroup().addTo(instance)
    const layer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    })
    layer.on('tileerror', () => setTileError(true))
    let loadingTimeout: ReturnType<typeof setTimeout> | undefined
    layer.on('loading', () => { clearTimeout(loadingTimeout); loadingTimeout = setTimeout(() => setTileError(true), 10_000) })
    layer.on('load', () => clearTimeout(loadingTimeout))
    tiles.current = layer
    const observer = new ResizeObserver(() => instance.invalidateSize({ pan: false }))
    observer.observe(container.current)
    return () => {
      observer.disconnect()
      clearTimeout(loadingTimeout)
      layer.off()
      instance.remove()
      map.current = null
      tiles.current = null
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
    const coordinates: L.LatLngTuple[] = points.map((point) => [point.lat, point.lon])
    if (trackSegments?.length) {
      for (const segment of trackSegments) {
        const line: L.LatLngTuple[] = segment.map((point) => [point.lat, point.lon])
        L.polyline(line, { color: '#b66b3c', weight: 4, opacity: 0.85 }).addTo(group)
        for (const point of line) coordinates.push(point)
      }
    } else if (coordinates.length > 1) L.polyline(coordinates, { color: '#b66b3c', weight: 4, opacity: 0.85 }).addTo(group)
    points.forEach((point, index) => {
      const popup = document.createElement('div')
      popup.className = 'route-popup'
      const title = document.createElement('strong')
      title.textContent = `${index + 1}. ${point.name}`
      const description = document.createElement('p')
      description.textContent = point.description
      const coordinatesText = document.createElement('p')
      coordinatesText.textContent = `${point.lat}, ${point.lon} · ${point.stayMinutes} Min.`
      const link = document.createElement('a')
      link.href = mapsCheckUrl(point)
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      link.textContent = 'Google Maps · Maps-Check'
      popup.append(title, description, coordinatesText, link)
      L.marker([point.lat, point.lon], {
        title: `${index + 1}. ${point.name}`, alt: `${index + 1}. ${point.name}`,
        icon: L.divIcon({ className: 'route-number-icon', html: `<span>${index + 1}</span>`, iconSize: [44, 44], iconAnchor: [22, 22] }),
      }).bindPopup(popup).addTo(group)
    })
    for (const stay of accommodations) {
      if (stay.lat === undefined || stay.lon === undefined || !validCoordinates({ lat: stay.lat, lon: stay.lon })) continue
      coordinates.push([stay.lat, stay.lon])
      const popup = document.createElement('div'), title = document.createElement('strong'), link = document.createElement('a')
      title.textContent = `Unterkunft: ${stay.name}`
      link.href = mapsCheckUrl({ lat: stay.lat, lon: stay.lon }); link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'Google Maps · Maps-Check'
      popup.append(title, document.createElement('br'), link)
      L.marker([stay.lat, stay.lon], { title: `Unterkunft: ${stay.name}`, icon: L.divIcon({ className: 'route-stay-icon', html: '<span>H</span>', iconSize: [44, 44], iconAnchor: [22, 22] }) }).bindPopup(popup).addTo(group)
    }
    if (gpsMarker.current) {
      const location = gpsMarker.current.getLatLng()
      coordinates.push([location.lat, location.lng])
    }
    if (coordinates.length === 1) instance.setView(coordinates[0]!, 12, { animate: false })
    else if (coordinates.length > 1) instance.fitBounds(L.latLngBounds(coordinates), { padding: [35, 35], maxZoom: 13, animate: false })
  }, [points, invalid, trackSegments, accommodations, sketch])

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

  const hasPoints = points.length > 0 || accommodations.some((stay) => stay.lat !== undefined && stay.lon !== undefined) || !!trackSegments?.some((segment) => segment.length) || !!gpsPosition
  useEffect(() => {
    const instance = map.current
    const layer = tiles.current
    if (!instance || !layer) return
    if (online && hasPoints && !sketch) layer.addTo(instance)
    else layer.remove()
  }, [online, invalid, hasPoints, sketch])

  return (
    <section className="route-map-panel" aria-label="Kartenübersicht">
      <div className="map-mode-controls"><label>Kartenmodus<select value={mode} onChange={(event) => setMode(event.target.value === 'offline' ? 'offline' : event.target.value === 'online' ? 'online' : 'auto')}><option value="auto">Automatisch</option><option value="offline">Offline-Skizze</option><option value="online">Online-Karte</option></select></label></div>
      {invalid ? <p className="notice error" role="alert">Karte nicht darstellbar: Ein Ziel hat ungültige GPS-Koordinaten. Bitte im Ziele-Pool korrigieren.</p> : <><div hidden={sketch}><div className="route-map" ref={container} role="region" aria-label="Interaktive Routenkarte" /></div>{sketch && <OfflineRouteSvg points={points} accommodations={accommodations} {...(trackSegments ? { trackSegments } : {})} {...(gpsPosition ? { gpsPosition } : {})} />}</>}
      <div className={`map-notice ${!online || tileError ? 'map-unavailable' : ''}`} role="status"><MapPin size={17} aria-hidden="true" /><p>Kartenkacheln nur online – Reihenfolge &amp; Koordinaten bleiben offline verfügbar{tileError && online ? '. Kartenkacheln konnten nicht geladen werden.' : ''}</p>
        {tileError && online && <button className="button secondary small" onClick={() => { setTileError(false); tiles.current?.redraw() }}>Kacheln erneut laden</button>}
      </div>
      <p className="map-disclaimer">{trackSegments?.length ? 'Die Linie zeigt die importierte GPX-Geometrie, Marker zeigen die unabhängig geplanten Ziele. Abweichungen prüfen.' : 'Die Linie verbindet Ziele, nicht Straßen.'} OSM lädt beim Online-Öffnen Kartenkacheln (IP-Adresse und Kartenausschnitt werden übertragen). Kein Offline-Kachel-Download.</p>
      {gpsPosition && !invalid && <div className="guardian-map-location"><span>Blauer Punkt: eigener Standort · ±{Math.round(gpsPosition.accuracyMeters).toLocaleString('de-DE')} m</span><button className="button secondary small"       onClick={() => { if (sketch) container.current?.parentElement?.parentElement?.querySelector<SVGElement>('[data-gps]')?.focus(); else map.current?.setView([gpsPosition.lat, gpsPosition.lon], 13, { animate: false }) }}>Meinen Standort anzeigen</button></div>}
    </section>
  )
}
