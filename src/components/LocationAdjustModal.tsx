import { useCallback, useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Routepoint } from '../types/tour'
import { haversineKm, mapsCheckUrl, validCoordinates, type Coordinates } from '../lib/geo'
import { formatKm } from '../lib/format'
import { buildPoiMapsSearchUrl, describeOsmPoi, fetchOverpassPois, osmPoiUrl, type OsmPoi } from '../lib/overpass'
import { fetchFastPois, fromOverpassPoi, type PoiSearchResult } from '../lib/poiSearch'
import { tileSources } from '../lib/mapTiles'
import { saveRoutepointPosition } from '../db/planning'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { Dialog } from './Dialog'
import { SmartGpsInput } from './SmartGpsInput'

const noPois: PoiSearchResult[] = []

function osmDetails(poi: PoiSearchResult): OsmPoi | undefined {
  if (poi.source !== 'overpass' || !poi.sourceUrl) return undefined
  const parts = new URL(poi.sourceUrl).pathname.split('/')
  const type = parts[1], id = Number(parts[2])
  if ((type !== 'node' && type !== 'way' && type !== 'relation') || !Number.isSafeInteger(id) || id <= 0) return undefined
  return { ...poi, id, type, osmValue: poi.osmValue ?? 'POI' }
}

function AdjustmentMap({ original, position, pois, disabled, online, onPosition, onPoi, onApplyPoi }: {
  original: Coordinates; position: Coordinates; pois: PoiSearchResult[]; disabled: boolean; online: boolean
  onPosition: (position: Coordinates) => void; onPoi: (poi: PoiSearchResult) => void; onApplyPoi: (poi: PoiSearchResult) => void
}) {
  const [initial] = useState(position)
  const container = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null)
  const marker = useRef<L.Marker | null>(null), poiLayer = useRef<L.LayerGroup | null>(null)
  const blocked = useRef(disabled)
  const [tileError, setTileError] = useState(false), [attempt, setAttempt] = useState(0)
  useEffect(() => {
    blocked.current = disabled
    if (disabled) marker.current?.dragging?.disable()
    else marker.current?.dragging?.enable()
  }, [disabled])
  useEffect(() => {
    if (!container.current) return
    const instance = L.map(container.current, { scrollWheelZoom: false }).setView([initial.lat, initial.lon], 16)
    map.current = instance
    if (validCoordinates(original)) L.circleMarker([original.lat, original.lon], { radius: 13, color: '#667085', opacity: 0.45, fillOpacity: 0.2 }).bindTooltip('Bisherige Position').addTo(instance)
    const active = L.marker([initial.lat, initial.lon], {
      draggable: !blocked.current, title: 'Neue Zielposition (verschiebbar)', alt: 'Neue Zielposition (verschiebbar)', zIndexOffset: 500,
      icon: L.divIcon({ className: 'adjust-position-marker', html: '<span>Neu</span>', iconSize: [44, 44], iconAnchor: [22, 22] }),
    }).addTo(instance)
    marker.current = active
    const move = (location: L.LatLng) => { if (!blocked.current) { const wrapped = location.wrap(); onPosition({ lat: wrapped.lat, lon: wrapped.lng }) } }
    active.on('dragend', () => move(active.getLatLng()))
    instance.on('click', (event: L.LeafletMouseEvent) => move(event.latlng))
    poiLayer.current = L.layerGroup().addTo(instance)
    const observer = new ResizeObserver(() => instance.invalidateSize({ pan: false }))
    observer.observe(container.current)
    return () => { observer.disconnect(); instance.remove(); active.off(); map.current = null; marker.current = null; poiLayer.current = null }
  }, [initial.lat, initial.lon, original, onPosition])
  useEffect(() => {
    marker.current?.setLatLng([position.lat, position.lon])
    map.current?.panTo([position.lat, position.lon], { animate: false })
  }, [position.lat, position.lon])
  useEffect(() => {
    const group = poiLayer.current
    if (!group) return
    group.clearLayers()
    for (const poi of pois) {
      const label = document.createElement('span'); label.textContent = poi.name
      const popup = document.createElement('div'), title = document.createElement('strong'), button = document.createElement('button')
      title.textContent = poi.name
      button.type = 'button'; button.className = 'button secondary small'; button.textContent = 'Koordinaten auf diesen POI setzen'
      button.addEventListener('click', () => { if (!blocked.current) { onApplyPoi(poi); map.current?.closePopup() } })
      popup.append(title, document.createElement('br'), button)
      L.marker([poi.lat, poi.lon], {
        title: `${poi.source}: ${poi.name}`, alt: `${poi.source}: ${poi.name}`, bubblingMouseEvents: false,
        icon: L.divIcon({ className: 'adjust-poi-marker', html: '<span>POI</span>', iconSize: [44, 44], iconAnchor: [22, 22] }),
      }).bindTooltip(label).bindPopup(popup).on('click', () => { if (!blocked.current) onPoi(poi) }).addTo(group)
    }
  }, [pois, onPoi, onApplyPoi])
  useEffect(() => {
    const instance = map.current
    if (!instance || !online) return
    const layer = L.tileLayer(tileSources.de.url, { maxZoom: 19, attribution: tileSources.de.attribution })
    let timer: ReturnType<typeof setTimeout> | undefined
    layer.on('loading', () => { clearTimeout(timer); timer = setTimeout(() => setTileError(true), 10_000) })
    layer.on('load', () => clearTimeout(timer))
    layer.on('tileerror', () => setTileError(true))
    layer.addTo(instance)
    return () => { clearTimeout(timer); layer.remove(); layer.off() }
  }, [online, attempt])
  return <>
    <div ref={container} className="location-adjust-map" role="region" aria-label="Karte zum Justieren der Zielposition" />
    <p className="page-hint">Blass = bisherige Position · „Neu“ verschieben oder Karte antippen. POI-Marker auswählen und die Übernahme darunter bestätigen. Alternativ GPS einfügen, auch ohne Maus / Touch-Geste.</p>
    {!online && <p className="notice">Offline: keine Straßen-/Satellitenkarte. Marker und GPS-Eingabe bleiben nutzbar; Zufahrt später online oder vor Ort prüfen.</p>}
    {online && tileError && <p className="notice error" role="alert">Kartenkacheln konnten nicht geladen werden. GPS-Eingabe bleibt möglich. <button type="button" className="button secondary small" disabled={disabled} onClick={() => { setTileError(false); setAttempt((value) => value + 1) }}>Kacheln erneut laden</button></p>}
  </>
}

export default function LocationAdjustModal({ point, onClose, onSaved }: { point: Routepoint; onClose: () => void; onSaved: () => void }) {
  const [original] = useState(point)
  const [position, setPosition] = useState<Coordinates>({ lat: point.lat, lon: point.lon })
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [gpsValid, setGpsValid] = useState(true)
  const [searching, setSearching] = useState(false), [searchError, setSearchError] = useState('')
  const [searchCenter, setSearchCenter] = useState<Coordinates | null>(null)
  const [source, setSource] = useState<'fast' | 'overpass' | 'maps'>('fast')
  const [result, setResult] = useState<{ pois: PoiSearchResult[]; fetchedAt: string; label: string; endpoint?: string; center: Coordinates } | null>(null)
  const [selectedPoi, setSelectedPoi] = useState<PoiSearchResult | null>(null), [appliedPoi, setAppliedPoi] = useState<PoiSearchResult | null>(null)
  const [includeDetails, setIncludeDetails] = useState(false), [preview, setPreview] = useState<Coordinates | null>(null)
  const request = useRef<AbortController | null>(null)
  const online = useOnlineStatus(), valid = validCoordinates(position)
  const changePosition = useCallback((value: Coordinates) => {
    if (!validCoordinates(value)) { setError('Ungültige GPS-Position. Breitengrad −90 bis 90, Längengrad −180 bis 180 erforderlich.'); return }
    setPosition(value); setAppliedPoi(null); setIncludeDetails(false); setError('')
  }, [])
  const applyPoi = useCallback((poi: PoiSearchResult) => {
    changePosition({ lat: poi.lat, lon: poi.lon }); setSelectedPoi(poi); setAppliedPoi(poi)
  }, [changePosition])
  useEffect(() => () => request.current?.abort(), [])
  const distance = valid && validCoordinates(original) ? haversineKm(original, position) : undefined
  async function search() {
    setSearchError('')
    if (!online || !valid) { setSearchError('Für die POI-Suche werden Internet und gültige Koordinaten benötigt.'); return }
    const controller = new AbortController(); request.current = controller
    const center = { ...position }
    setSearchCenter(center)
    setSearching(true)
    try {
      if (source === 'fast') {
        const loaded = await fetchFastPois(center, 'snap', controller.signal, 2)
        if (!controller.signal.aborted) { setResult({ ...loaded, label: 'Photon + Wikipedia', center }); setSelectedPoi(null) }
      } else {
        const loaded = await fetchOverpassPois(center, 2, 'snap', controller.signal)
        if (!controller.signal.aborted) { setResult({ ...loaded, pois: loaded.pois.map((poi) => fromOverpassPoi(poi, center)), label: 'Overpass', center }); setSelectedPoi(null) }
      }
    } catch (error) { if (!controller.signal.aborted) setSearchError(`POI-Suche fehlgeschlagen: ${String(error)}. Vorherige Treffer bleiben unverändert.`) } finally { if (!controller.signal.aborted) setSearching(false) }
  }
  async function save() {
    setBusy(true); setError('')
    try {
      const osmPoi = appliedPoi ? osmDetails(appliedPoi) : undefined
      const note = includeDetails && appliedPoi && osmPoi ? `${describeOsmPoi(osmPoi)}\nOSM-Quelle: ${osmPoiUrl(osmPoi)}` : ''
      await saveRoutepointPosition(original, position, note)
      onSaved()
    } catch (error) { setError(error instanceof Error ? error.message : String(error)) } finally { setBusy(false) }
  }
  return <Dialog title="Position justieren" onClose={onClose} busy={busy} wide>
    <div className="location-adjust">
      <h3>{original.name}</h3>
      <p className="page-hint">Erst „Position speichern“ ändert das Ziel. Die Änderung gilt in allen Etappen und Perlenketten mit derselben Ziel-ID. GPX-Spur, Fahrkilometer und Unterkunftskoordinaten werden nicht automatisch angepasst.</p>
      <div className="location-coordinates"><p>Bisher: <strong>{original.lat}, {original.lon}</strong></p><p>Neu: <strong>{position.lat}, {position.lon}</strong></p></div>
      <p className="notice" role="status">Luftlinien-Verschiebung: {distance === undefined ? 'Bisherige Koordinaten ungültig' : distance < 1 ? `${Math.round(distance * 1000).toLocaleString('de-DE')} m` : `${formatKm(distance)} km`}</p>
      {valid ? <AdjustmentMap original={original} position={position} pois={result?.pois ?? noPois} disabled={busy} online={online} onPosition={changePosition} onPoi={setSelectedPoi} onApplyPoi={applyPoi} /> : <p className="notice error" role="alert">Bisherige Position ungültig. Bitte zuerst gültiges GPS einfügen.</p>}
      <fieldset className="story-fields" disabled={busy}>
        <SmartGpsInput disabled={busy} onCoordinates={changePosition} onValidityChange={setGpsValid} />
        {valid && <a className="external-link" target="_blank" rel="noopener noreferrer" href={mapsCheckUrl(position)}>Neue Position in Google Maps prüfen</a>}
        <section aria-label="POI-Snap"><h3>Umkreis-POI-Snap</h3>
          <label className="story-field">Suchquelle<select aria-label="POI-Quelle" value={source} disabled={searching} onChange={(event) => setSource(event.target.value as typeof source)}><option value="fast">Schnellsuche (Photon + Wiki)</option><option value="overpass">Detail-Tags (Overpass)</option><option value="maps">Google Maps öffnen</option></select></label>
          <p>Nur nach Klick werden Suchkoordinate und IP an die gewählte Quelle übertragen. Schnellsuche fragt Photon und Wikipedia GeoSearch parallel ab; Overpass ergänzt Tags wie Öffnungszeiten, Parkplatz und Belag. Kein Key und keine Hintergrundabfragen.</p>
          {source === 'maps' ? <a className="button secondary" target="_blank" rel="noopener noreferrer" href={buildPoiMapsSearchUrl(position, 'snap')}>Google Maps öffnen</a> : <button type="button" className="button secondary" disabled={!online || !valid || searching} onClick={() => { void search() }}>{searching ? 'POIs werden gesucht …' : source === 'fast' ? 'Schnellsuche starten' : 'Detail-Tags (2 km) suchen'}</button>}
          {searchError && <p className="notice error" role="alert">{searchError} {validCoordinates(searchCenter ?? position) && <a className="external-link" target="_blank" rel="noopener noreferrer" href={buildPoiMapsSearchUrl(searchCenter ?? position, 'snap')}>Stattdessen in Google Maps suchen</a>}</p>}
          {result && <><p role="status">{result.pois.length} Treffer · {result.label}{result.endpoint ? ` · ${new URL(result.endpoint).hostname}` : ''} · Suchzentrum {result.center.lat}, {result.center.lon} · Abruf {new Date(result.fetchedAt).toLocaleString('de-DE')}. Bei Positionsänderung bitte bewusst neu suchen.</p>
            {!result.pois.length && <p>Keine Treffer im 2-km-Umkreis. Das beweist nicht, dass es vor Ort keine Angebote gibt.</p>}
            <ul className="adjust-poi-list">{result.pois.map((poi) => <li key={`${poi.source}-${poi.id}`}><button type="button" className="button secondary small" onClick={() => setSelectedPoi(poi)} aria-pressed={selectedPoi?.source === poi.source && selectedPoi.id === poi.id}>{poi.name} · {poi.distanceKm.toFixed(1)} km · {poi.osmValue ?? poi.source}</button></li>)}</ul>
          </>}
          {selectedPoi && <div className="selected-poi"><h4>Ausgewählter POI: {selectedPoi.name}</h4><p>{selectedPoi.lat}, {selectedPoi.lon} · {selectedPoi.distanceKm.toFixed(1)} km Luftlinie</p>{osmDetails(selectedPoi) && <p className="poi-description">{describeOsmPoi(osmDetails(selectedPoi)!)}</p>}{selectedPoi.sourceUrl && <a className="external-link" href={selectedPoi.sourceUrl} target="_blank" rel="noopener noreferrer">{selectedPoi.source === 'wikipedia' ? 'Wikipedia-Artikel' : 'OpenStreetMap-Quelle'}</a>}<button type="button" className="button secondary" onClick={() => applyPoi(selectedPoi)}>Koordinaten auf diesen POI setzen</button></div>}
          {appliedPoi?.source === 'overpass' && <label className="story-consent"><input type="checkbox" checked={includeDetails} onChange={(event) => setIncludeDetails(event.target.checked)} /><span>Hinweise / Öffnungszeiten und OSM-Quelle von „{appliedPoi.name}“ an die Beschreibung anhängen</span></label>}
          <p className="page-hint">Photon und Wikipedia verlinken Ortsdaten / Artikel; Overpass-Tags können unvollständig oder veraltet sein. Keine Quelle bestätigt Einfahrt, Zufahrtsstraße oder aktuelle Öffnungszeiten.</p>
        </section>
        <details onToggle={(event) => { if (!event.currentTarget.open) setPreview(null) }}><summary>Google Maps Satellit/Karte als Vorschau laden (online)</summary>
          <p>Erst der folgende Klick lädt Inhalte von Google und überträgt Koordinaten / IP-Adresse. Inoffizielle Embed-URL, keine Funktionsgarantie; nur zur visuellen Orientierung. Koordinaten bei Bedarf in Google Maps per Rechtsklick kopieren und oben einfügen. Änderungen oben werden nicht automatisch an Google gesendet.</p>
          <button type="button" className="button secondary" disabled={!online || !valid} onClick={() => setPreview({ ...position })}>Google-Maps-Vorschau {preview ? 'aktualisieren' : 'laden'}</button>
          {preview && <><p>Vorschau-Stand: {preview.lat}, {preview.lon}</p>{online ? <iframe title="Google Maps Satelliten-Vorschau" src={`https://maps.google.com/maps?q=${preview.lat},${preview.lon}&hl=de&z=16&t=h&output=embed`} loading="lazy" referrerPolicy="no-referrer" allowFullScreen /> : <p>Offline: Google-Vorschau nicht verfügbar.</p>}<button type="button" className="button secondary small" onClick={() => setPreview(null)}>Google-Vorschau schließen</button></>}
        </details>
      </fieldset>
      <p className="page-hint">Online lädt die Justier-Karte Kacheln von {tileSources.de.host}; IP-Adresse und Kartenausschnitt werden übertragen. Kein Offline-Kachel-Download.</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="button secondary" disabled={busy} onClick={onClose}>Abbrechen</button><button type="button" className="button primary" disabled={busy || searching || !valid || !gpsValid || (position.lat === original.lat && position.lon === original.lon && !includeDetails)} onClick={() => { void save() }}>{busy ? 'Speichert …' : 'Position speichern'}</button></div>
    </div>
  </Dialog>
}
