import { useId, useState, type PointerEvent } from 'react'
import type { Accommodation, ResearchNote, Routepoint, StreetRouteCache, TrackPoint } from '../types/tour'
import type { GuardianPosition } from '../lib/tourGuardian'
import { createOfflineProjection } from '../lib/offlineProjection'
import { mapsCheckUrl, stageAccommodationConnections, validCoordinates, type Coordinates } from '../lib/geo'
import { formatKm } from '../lib/format'
import { streetLegKey } from '../lib/streetRouting'
import { getResearchNoteRegion, researchRegionExtent } from '../lib/researchRegion'
import { RoadSurfaceBadge } from './RoadSurfaceBadge'

export default function OfflineRouteSvg({ points, routePoints = points, selectedPointIds, cutAfterPointIds = [], streetRoutes = [], accommodations = [], startAccommodationId, endAccommodationId, trackSegments = [], partialTrack = false, gpsPosition, interactionMode = 'info', onPointAction, onDrawPath, focusedPointId, researchNotes = [], researchPoints = points, showResearchRegions = true, onOpenResearchNote }: {
  points: Routepoint[]; routePoints?: Routepoint[]; selectedPointIds?: string[]; cutAfterPointIds?: string[]; streetRoutes?: StreetRouteCache[]; accommodations?: Accommodation[]; trackSegments?: TrackPoint[][]; gpsPosition?: GuardianPosition
  startAccommodationId?: string; endAccommodationId?: string; partialTrack?: boolean
  focusedPointId?: string
  interactionMode?: 'info' | 'tap' | 'draw'; onPointAction?: (point: Routepoint, action: 'toggle' | 'park') => void; onDrawPath?: (path: { lat: number; lon: number }[]) => void
  researchNotes?: ResearchNote[]; researchPoints?: Routepoint[]; showResearchRegions?: boolean; onOpenResearchNote?: (note: ResearchNote) => void
}) {
  const titleId = useId()
  const [infoPointId, setInfoPointId] = useState('')
  const [drawingPixels, setDrawingPixels] = useState<{ x: number; y: number }[]>([])
  const [drawing, setDrawing] = useState(false)
  const stays = accommodations.flatMap((stay) => stay.lat !== undefined && stay.lon !== undefined && validCoordinates({ lat: stay.lat, lon: stay.lon }) ? [{ ...stay, lat: stay.lat, lon: stay.lon }] : [])
  const regions = showResearchRegions ? researchNotes.flatMap((note) => {
    const region = getResearchNoteRegion(note, researchPoints)
    return region ? [{ note, region }] : []
  }) : []
  const coordinates = [...points, ...stays, ...trackSegments.flat(), ...streetRoutes.flatMap((route) => route.geometry), ...(gpsPosition ? [gpsPosition] : []), ...regions.flatMap(({ region }) => researchRegionExtent(region))]
  if (!coordinates.length) return <p className="empty-state">Noch keine GPS-Koordinaten für eine Offline-Skizze vorhanden.</p>
  const focus = points.find((point) => point.id === focusedPointId)
  const projection = createOfflineProjection(coordinates, 800, 480, 48, focus)
  const line = (positions: readonly Coordinates[]) => positions.map((point) => { const p = projection.project(point); return `${p.x},${p.y}` }).join(' ')
  const selectedIds = new Set(selectedPointIds ?? routePoints.map((point) => point.id))
  const inverse = ({ x, y }: { x: number; y: number }) => {
    const latitude = projection.center.lat
    const cosine = Math.max(0.0001, Math.cos(latitude * Math.PI / 180))
    const degreeKm = Math.PI * 6371.0088 / 180
    const unwrapped = projection.center.lon + (x - projection.width / 2) / (cosine * degreeKm * projection.pixelsPerKm)
    return { lat: latitude - (y - projection.height / 2) / (degreeKm * projection.pixelsPerKm), lon: ((unwrapped + 180) % 360 + 360) % 360 - 180 }
  }
  const svgPoint = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: (event.clientX - rect.left) * projection.width / rect.width, y: (event.clientY - rect.top) * projection.height / rect.height }
  }
  const routeLines = () => {
    const tracks = trackSegments.map((segment, index) => <polyline key={`track-${index}`} points={line(segment)} className="sketch-route" />)
    if (trackSegments.length && !partialTrack) return tracks
    const routesByLeg = new Map(streetRoutes.map((route) => [streetLegKey(route.fromId, route.toId), route]))
    let day = 0
    const lines = routePoints.slice(1).map((point, index) => {
      const previous = routePoints[index]!
      if (cutAfterPointIds.includes(previous.id)) day++
      const route = routesByLeg.get(streetLegKey(previous.id, point.id))
      const positions = route?.geometry.every(validCoordinates) ? route.geometry : [previous, point]
      return <polyline key={`${previous.id}-${point.id}`} points={line(positions)} className={partialTrack ? 'sketch-stay-connection' : `sketch-route sketch-day-${day % 6}`} />
    })
    return [...lines, ...tracks]
  }
  return <div className="offline-sketch">
    <svg viewBox="0 0 800 480" role="group" aria-labelledby={titleId} className={`offline-route-svg ${interactionMode === 'draw' ? 'offline-route-drawing' : ''}`}
      onPointerDown={(event) => {
        if (interactionMode !== 'draw' || event.button !== 0) return
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        setDrawing(true)
        setDrawingPixels([svgPoint(event)])
      }}
      onPointerMove={(event) => { if (drawing) setDrawingPixels((items) => [...items, svgPoint(event)]) }}
      onPointerUp={(event) => {
        if (!drawing) return
        const path = [...drawingPixels, svgPoint(event)]
        setDrawing(false); setDrawingPixels([])
        if (path.length > 1) onDrawPath?.(path.map(inverse))
      }}>
      <title id={titleId}>Offline-Streckenskizze mit Zielen, Unterkünften, Recherche-Regionen und GPS</title>
      <rect width="800" height="480" rx="12" className="sketch-background" />
      {regions.map(({ note, region }) => {
        const p = projection.project(region)
        const label = region.label?.trim() || note.title
        return <g key={note.id} className="sketch-research-region" role="button" tabIndex={0} aria-label={`Recherche-Notiz öffnen: ${label}`} onClick={(event) => { event.stopPropagation(); onOpenResearchNote?.(note) }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); onOpenResearchNote?.(note) } }}>
          <title>{`📄 ${label} · Umkreis ${region.radiusKm} km · Notiz öffnen`}</title>
          <circle cx={p.x} cy={p.y} r={Math.max(3, region.radiusKm * projection.pixelsPerKm)} />
          <rect x={p.x - 56} y={p.y - 17} width="112" height="34" rx="12" />
          <text x={p.x} y={p.y + 5} textAnchor="middle">📄 {label.length > 15 ? `${label.slice(0, 14)}…` : label}</text>
        </g>
      })}
      {routeLines()}
      {(!trackSegments.length || partialTrack) && stageAccommodationConnections(stays.find((stay) => stay.id === startAccommodationId), routePoints, stays.find((stay) => stay.id === endAccommodationId)).map((connection, index) => <polyline key={index} points={line(connection)} className="sketch-stay-connection" />)}
      {stays.map((stay) => { const p = projection.project(stay); const role = stay.id === startAccommodationId && stay.id === endAccommodationId ? 'Start / Ziel' : stay.id === startAccommodationId ? 'Start' : stay.id === endAccommodationId ? 'Ziel' : 'Unterkunft'; return <a key={stay.id} href={mapsCheckUrl(stay)} target="_blank" rel="noopener noreferrer" aria-label={`${role}: ${stay.name} · Maps-Check`}><g transform={`translate(${p.x},${p.y})`} className={`sketch-stay ${role === 'Start' ? 'sketch-stay-start' : role === 'Ziel' ? 'sketch-stay-end' : ''}`}><title>{`${role}: ${stay.name} · ${stay.lat}, ${stay.lon}`}</title><rect x="-18" y="-18" width="36" height="36" rx="5" /><text textAnchor="middle" dy="6">H</text></g></a> })}
      {points.map((point, index) => { const p = projection.project(point); const dimmed = point.status === 'parked' || !selectedIds.has(point.id); const number = routePoints.findIndex((item) => item.id === point.id) + 1; return <g key={`${point.id}-${index}`} transform={`translate(${p.x},${p.y})`} className={`sketch-point ${dimmed ? 'sketch-point-dimmed' : ''} ${point.id === focusedPointId ? 'sketch-point-focused' : ''}`} tabIndex={0} role="button" aria-label={`${number > 0 ? `${number}. ` : ''}${point.name}${dimmed ? ' · geparkt oder nicht ausgewählt' : ''}`} onClick={(event) => {
        event.stopPropagation()
        if (interactionMode === 'tap') onPointAction?.(point, 'toggle')
        else if (interactionMode === 'info') setInfoPointId(infoPointId === point.id ? '' : point.id)
      }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (interactionMode === 'tap') onPointAction?.(point, 'toggle'); else setInfoPointId(point.id) } }}><title>{`${point.name} · ${point.description} · ${point.lat}, ${point.lon}${point.status === 'parked' ? ' · Geparkt' : ''}`}</title><circle r="20" /><text textAnchor="middle" dy="6">{number > 0 ? number : '•'}</text></g> })}
      {drawingPixels.length > 1 && <polyline points={drawingPixels.map(({ x, y }) => `${x},${y}`).join(' ')} className="sketch-drawing-line" />}
      {gpsPosition && (() => { const p = projection.project(gpsPosition); return <g transform={`translate(${p.x},${p.y})`} data-gps tabIndex={-1} role="img" aria-label="Eigener GPS-Standort"><circle r="13" fill="#146bd1" stroke="white" strokeWidth="4" /><title>GPS ±{Math.round(gpsPosition.accuracyMeters)} m</title></g> })()}
      <g transform="translate(748,32)" className="sketch-north"><path d="M0 32 V0 M-7 12 L0 0 L7 12" /><text x="0" y="52" textAnchor="middle">N</text></g>
      <g transform="translate(32,440)" className="sketch-scale"><path d={`M0 -5 V0 H${projection.scalePixels} V-5`} /><text x="0" y="23">ca. {projection.scaleKm < 1 ? `${Math.round(projection.scaleKm * 1000)} m` : `${formatKm(projection.scaleKm)} km`}</text></g>
    </svg>
    {infoPointId && interactionMode === 'info' && (() => {
      const point = points.find((item) => item.id === infoPointId)
      if (!point) return null
      return <div className="offline-marker-info"><strong>{point.name}</strong><p><strong>Warum bin ich hier?</strong> {point.description || 'Beschreibung noch offen.'}</p><p>{point.lat}, {point.lon} · {point.stayMinutes} Min.{point.status === 'parked' ? ' · Geparkt' : ''}</p><RoadSurfaceBadge point={point} /><div className="point-actions"><button type="button" className="button secondary small" onClick={() => onPointAction?.(point, 'toggle')}>{selectedIds.has(point.id) ? 'Aus Kette entfernen' : 'In Kette aufnehmen'}</button><button type="button" className="button secondary small" onClick={() => onPointAction?.(point, 'park')}>{point.status === 'parked' ? 'Aktivieren' : 'Parken'}</button><a className="external-link" target="_blank" rel="noopener noreferrer" href={mapsCheckUrl(point)}>Maps-Check</a></div></div>
    })()}
    <p className="map-disclaimer">Nord oben · H = Unterkunft · Maßstab näherungsweise in Kartenmitte. Schematische Projektion, keine Navigation; echte Straßenrouten erscheinen nur, wenn lokal berechnet und gespeichert. Bei großen Gebieten und Polnähe verzerrt. GPX-Segmente werden nicht über Lücken verbunden.</p>
    {stays.length < accommodations.length && <p className="feedback">Unterkünfte ohne gültiges GPS erscheinen nicht in der Skizze.</p>}
    <ol className="sketch-legend">{points.map((point, index) => <li key={`${point.id}-${index}`} className={point.status === 'parked' || !selectedIds.has(point.id) ? 'sketch-legend-dimmed' : ''}><a href={mapsCheckUrl(point)} target="_blank" rel="noopener noreferrer">{routePoints.findIndex((item) => item.id === point.id) + 1 || index + 1}. {point.name} · {point.lat}, {point.lon}{point.status === 'parked' ? ' · Geparkt' : ''}</a></li>)}{stays.map((stay) => <li key={stay.id}>H · {stay.name} · {stay.lat}, {stay.lon}</li>)}</ol>
  </div>
}
