import { useId } from 'react'
import type { Accommodation, Routepoint, TrackPoint } from '../types/tour'
import type { GuardianPosition } from '../lib/tourGuardian'
import { createOfflineProjection } from '../lib/offlineProjection'
import { mapsCheckUrl, validCoordinates } from '../lib/geo'
import { formatKm } from '../lib/format'

export default function OfflineRouteSvg({ points, accommodations = [], trackSegments = [], gpsPosition }: {
  points: Routepoint[]; accommodations?: Accommodation[]; trackSegments?: TrackPoint[][]; gpsPosition?: GuardianPosition
}) {
  const titleId = useId()
  const stays = accommodations.flatMap((stay) => stay.lat !== undefined && stay.lon !== undefined && validCoordinates({ lat: stay.lat, lon: stay.lon }) ? [{ ...stay, lat: stay.lat, lon: stay.lon }] : [])
  const coordinates = [...points, ...stays, ...trackSegments.flat(), ...(gpsPosition ? [gpsPosition] : [])]
  if (!coordinates.length) return <p className="empty-state">Noch keine GPS-Koordinaten für eine Offline-Skizze vorhanden.</p>
  const projection = createOfflineProjection(coordinates)
  const line = (positions: TrackPoint[]) => positions.map((point) => { const p = projection.project(point); return `${p.x},${p.y}` }).join(' ')
  return <div className="offline-sketch">
    <svg viewBox="0 0 800 480" role="group" aria-labelledby={titleId} className="offline-route-svg">
      <title id={titleId}>Offline-Streckenskizze mit Zielen, Unterkünften und GPS</title>
      <rect width="800" height="480" rx="12" className="sketch-background" />
      {trackSegments.length ? trackSegments.map((segment, index) => <polyline key={index} points={line(segment)} className="sketch-route" />) : <polyline points={line(points)} className="sketch-route" />}
      {stays.map((stay) => { const p = projection.project(stay); return <a key={stay.id} href={mapsCheckUrl(stay)} target="_blank" rel="noopener noreferrer" aria-label={`Unterkunft: ${stay.name} · Maps-Check`}><g transform={`translate(${p.x},${p.y})`} className="sketch-stay"><title>{stay.name} · {stay.lat}, {stay.lon}</title><rect x="-18" y="-18" width="36" height="36" rx="5" /><text textAnchor="middle" dy="6">H</text></g></a> })}
      {points.map((point, index) => { const p = projection.project(point); return <a key={`${point.id}-${index}`} href={mapsCheckUrl(point)} target="_blank" rel="noopener noreferrer" aria-label={`${index + 1}. ${point.name} · Maps-Check`}><g transform={`translate(${p.x},${p.y})`} className="sketch-point"><title>{point.name} · {point.description} · {point.lat}, {point.lon}</title><circle r="20" /><text textAnchor="middle" dy="6">{index + 1}</text></g></a> })}
      {gpsPosition && (() => { const p = projection.project(gpsPosition); return <g transform={`translate(${p.x},${p.y})`} data-gps tabIndex={-1} role="img" aria-label="Eigener GPS-Standort"><circle r="13" fill="#146bd1" stroke="white" strokeWidth="4" /><title>GPS ±{Math.round(gpsPosition.accuracyMeters)} m</title></g> })()}
      <g transform="translate(748,32)" className="sketch-north"><path d="M0 32 V0 M-7 12 L0 0 L7 12" /><text x="0" y="52" textAnchor="middle">N</text></g>
      <g transform="translate(32,440)" className="sketch-scale"><path d={`M0 -5 V0 H${projection.scalePixels} V-5`} /><text x="0" y="23">ca. {projection.scaleKm < 1 ? `${Math.round(projection.scaleKm * 1000)} m` : `${formatKm(projection.scaleKm)} km`}</text></g>
    </svg>
    <p className="map-disclaimer">Nord oben · H = Unterkunft · Maßstab näherungsweise in Kartenmitte. Schematische Projektion, keine Straßen-/Navigationskarte; bei großen Gebieten und Polnähe verzerrt. GPX-Segmente werden nicht über Lücken verbunden.</p>
    {stays.length < accommodations.length && <p className="feedback">Unterkünfte ohne gültiges GPS erscheinen nicht in der Skizze.</p>}
    <ol className="sketch-legend">{points.map((point, index) => <li key={`${point.id}-${index}`}><a href={mapsCheckUrl(point)} target="_blank" rel="noopener noreferrer">{index + 1}. {point.name} · {point.lat}, {point.lon}</a></li>)}{stays.map((stay) => <li key={stay.id}>H · {stay.name} · {stay.lat}, {stay.lon}</li>)}</ol>
  </div>
}
