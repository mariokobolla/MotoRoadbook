import type { Accommodation, CountryInfo, ResearchNote, Routepoint, Stage, Trip } from '../types/tour'
import { buildKurvigerPointsUrl } from './routeExport'
import { drivingMinutes, formatDate, formatKm, formatMinutes, stagePoints, stageLabels } from './format'
import { fileStem } from './files'
import { validCoordinates } from './geo'

const colors = ['#b54732', '#287668', '#4969a7', '#9b6b18', '#8054a1', '#357b9b', '#a34c73', '#647b32']
const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]!)
const safeUrl = (value: string | undefined, bookingNumbers: readonly string[] = []) => {
  if (!value) return ''
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return ''
    for (const key of [...url.searchParams.keys()]) if (/(?:api.?key|token|secret|password|booking|auth)/i.test(key)) url.searchParams.delete(key)
    url.hash = ''
    return stripSecrets(url.href, bookingNumbers)
  } catch { return '' }
}

function stripSecrets(value: string, bookingNumbers: readonly string[]) {
  let result = value
  for (const code of bookingNumbers) if (code.trim()) result = result.split(code).join('[Buchungscode entfernt]')
  return result
    .replace(/\b(?:AIza[0-9A-Za-z_-]{30,}|sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9_]{20,})\b/g, '[API-Key entfernt]')
    .replace(/\b(api[_ -]?key|token|secret)\s*[:=]\s*[^\s,;]+/gi, '$1 [Zugangsdaten entfernt]')
}

function coordinatesForStage(stage: Stage, points: readonly Routepoint[], stays: ReadonlyMap<string, Accommodation>) {
  const coordinates: { lat: number; lon: number }[] = []
  for (const id of [stage.startAccommodationId, ...stage.routepointIds, stage.endAccommodationId]) {
    if (!id) continue
    const point = points.find((candidate) => candidate.id === id)
    const stay = stays.get(id)
    const value = point ?? stay
    if (value?.lat !== undefined && value.lon !== undefined && validCoordinates({ lat: value.lat, lon: value.lon })) coordinates.push({ lat: value.lat, lon: value.lon })
  }
  return coordinates
}

function researchHtml(note: ResearchNote, codes: readonly string[]) {
  const source = safeUrl(note.sourceUrl, codes)
  return `<article class="note"><h4>${escapeHtml(stripSecrets(note.title, codes))}</h4><p class="tag">${escapeHtml(note.tag)}</p><p>${escapeHtml(stripSecrets(note.content, codes)).replace(/\r?\n/g, '<br>')}</p>${source ? `<a href="${escapeHtml(source)}" rel="noopener noreferrer">Quelle öffnen</a>` : ''}</article>`
}

export function sharePreviewFileName(trip: Trip) {
  return `${fileStem(trip.name).toLocaleLowerCase('de-DE').replace(/\s+/g, '_')}_vorschau.html`
}

export function buildSharePreviewHtml(
  trip: Trip,
  stages: readonly Stage[],
  points: readonly Routepoint[],
  accommodations: readonly Accommodation[],
  countries: readonly CountryInfo[],
  omitBookingNumbers = true,
) {
  const orderedStages = [...stages].sort((a, b) => a.dayNumber - b.dayNumber)
  const stayById = new Map(accommodations.map((stay) => [stay.id, stay]))
  const bookingCodes = accommodations.flatMap((stay) => stay.bookingNumber ? [stay.bookingNumber] : [])
  const scrub = (value: string) => stripSecrets(value, omitBookingNumbers ? bookingCodes : [])
  const allCoordinates = orderedStages.flatMap((stage) => coordinatesForStage(stage, points, stayById))
  const valid = allCoordinates.filter(validCoordinates)
  const minLat = valid.length ? Math.min(...valid.map((point) => point.lat)) : 0
  const maxLat = valid.length ? Math.max(...valid.map((point) => point.lat)) : 1
  const minLon = valid.length ? Math.min(...valid.map((point) => point.lon)) : 0
  const maxLon = valid.length ? Math.max(...valid.map((point) => point.lon)) : 1
  const project = (point: { lat: number; lon: number }) => ({
    x: 45 + ((point.lon - minLon) / Math.max(maxLon - minLon, 0.001)) * 710,
    y: 395 - ((point.lat - minLat) / Math.max(maxLat - minLat, 0.001)) * 350,
  })
  const svgStages = orderedStages.map((stage, index) => {
    const coords = coordinatesForStage(stage, points, stayById).filter(validCoordinates)
    if (!coords.length) return ''
    const path = coords.map((point) => {
      const { x, y } = project(point)
      return `${x.toFixed(2)},${y.toFixed(2)}`
    }).join(' ')
    const color = colors[index % colors.length]!
    return `<g class="map-stage stage-${stage.dayNumber}" data-day="${stage.dayNumber}" tabindex="0" role="button" aria-label="Tag ${stage.dayNumber}: ${escapeHtml(stage.title)}"><polyline points="${path}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>${coords.map((point) => { const { x, y } = project(point); return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="6" fill="${color}"/>` }).join('')}<text x="${project(coords[0]!).x + 8}" y="${project(coords[0]!).y - 10}" fill="${color}">Tag ${stage.dayNumber}</text></g>`
  }).join('')
  const stageHtml = orderedStages.map((stage, index) => {
    const start = stage.startAccommodationId ? stayById.get(stage.startAccommodationId) : undefined
    const end = stage.endAccommodationId ? stayById.get(stage.endAccommodationId) : undefined
    const stagePointsList = stagePoints(stage, [...points])
    const coordinates = coordinatesForStage(stage, points, stayById)
    const kurviger = coordinates.length ? safeUrl(buildKurvigerPointsUrl(coordinates)) : ''
    const color = colors[index % colors.length]!
    const stayText = (stay: Accommodation | undefined) => stay ? `${escapeHtml(scrub(stay.name))}${stay.address ? ` · ${escapeHtml(scrub(stay.address))}` : ''}${!omitBookingNumbers && stay.bookingNumber ? ` · Buchungsnummer: ${escapeHtml(stay.bookingNumber)}` : ''}` : 'Noch offen'
    return `<article class="day" id="day-${stage.dayNumber}" style="--day-color:${color}"><header><span class="day-index">TAG ${stage.dayNumber}</span><div><h3>${escapeHtml(scrub(stage.title))}</h3><p>${escapeHtml(formatDate(stage.date, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }))} · ${escapeHtml(stageLabels[stage.type])}</p></div></header><div class="metrics"><span>${formatKm(stage.estimatedDistanceKm)} km</span><span>${drivingMinutes(stage) === undefined ? 'Fahrzeit offen' : `ca. ${formatMinutes(drivingMinutes(stage)!)}`}</span></div><p><strong>Start:</strong> ${stayText(start)}<br><strong>Ziel:</strong> ${stayText(end)}</p>${kurviger ? `<a class="kurviger" href="${escapeHtml(kurviger)}" target="_blank" rel="noopener noreferrer">Kurviger öffnen · Tag ${stage.dayNumber}</a>` : '<p class="muted">Kurviger-Link nicht verfügbar: keine gültigen Koordinaten.</p>'}<ul class="destinations">${stagePointsList.map((point) => `<li><strong>${escapeHtml(scrub(point.name))}</strong><span class="surface surface-${escapeHtml(point.roadSurface ?? 'unknown')}">${escapeHtml(({ asphalt: 'Asphalt', mixed: 'Gemischt', gravel: 'Schotter', unknown: 'Unbekannt' } as const)[point.roadSurface ?? 'unknown'])}</span><p>${escapeHtml(scrub(point.description)).replace(/\r?\n/g, '<br>')}</p></li>`).join('')}</ul></article>`
  }).join('')
  const research = (trip.researchNotes ?? []).map((note) => researchHtml(note, omitBookingNumbers ? bookingCodes : [])).join('') || '<p class="muted">Keine Recherche-Notizen vorhanden.</p>'
  const mapLegend = orderedStages.map((stage, index) => `<button type="button" class="legend-item" data-day="${stage.dayNumber}" style="--day-color:${colors[index % colors.length]}"><span></span>Tag ${stage.dayNumber}</button>`).join('')
  const countryBadges = countries.map((country) => `<span class="country">${escapeHtml(country.country)}</span>`).join('')
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(scrub(trip.name))} · Vorschau für Mitfahrer</title><style>
:root{font:16px/1.55 system-ui,sans-serif;color:#20332d;background:#f3f5f1}*{box-sizing:border-box}body{max-width:1050px;margin:auto;padding:20px}header,.day,.map-panel,.research,.share-footer{background:#fff;border:1px solid #dce5dd;border-radius:14px;padding:20px;margin:0 0 16px}.hero{background:#233e32;color:#fff}.hero h1{font-size:clamp(1.8rem,5vw,3rem);margin:.2em 0}.meta,.metrics{display:flex;gap:12px;flex-wrap:wrap}.country,.metrics span{border-radius:999px;background:#e8f0e9;padding:5px 11px}.map{width:100%;height:auto;background:#f8faf8;border-radius:10px}.map-stage{cursor:pointer}.map-stage:focus{outline:none;filter:drop-shadow(0 0 4px #222)}.legend{display:flex;gap:8px;flex-wrap:wrap}.legend-item{border:1px solid #ccd8cf;background:white;border-radius:18px;padding:6px 10px}.legend-item span{display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--day-color);margin-right:6px}.day header{display:flex;align-items:center;gap:14px;border:0;padding:0;margin-bottom:12px}.day-index{color:var(--day-color);font-weight:800}.day h3{margin:0}.day header p{margin:0;color:#586b61}.kurviger{display:inline-block;background:#e8f0e9;padding:8px 13px;border-radius:8px;color:#183d2d}.destinations{padding-left:20px}.destinations li{margin:14px 0}.destinations li p{margin:3px 0}.surface{margin-left:8px;border-radius:10px;padding:2px 8px;font-size:.8rem;background:#edf0ed}.surface-asphalt{background:#d9eedf}.surface-mixed{background:#fff0c8}.surface-gravel{background:#ffe0dc}.note{border-top:1px solid #e1e8e2;padding:12px 0}.note h4,.note p{margin:4px 0}.tag,.muted{color:#66776d}.share-footer{background:#e8f0e9;text-align:center;font-weight:650}a{word-break:break-word}@media(min-width:760px){.days{display:grid;grid-template-columns:1fr 1fr;gap:14px}.day{margin:0}}@media print{body{background:white;padding:0}.legend{display:none}.day,.map-panel,.research{break-inside:avoid}}
</style></head><body>
<header class="hero"><h1>${escapeHtml(scrub(trip.name))}</h1><p>${escapeHtml(formatDate(trip.startDate, { day: '2-digit', month: 'long', year: 'numeric' }))} – ${escapeHtml(formatDate(trip.endDate, { day: '2-digit', month: 'long', year: 'numeric' }))} · v${escapeHtml(trip.version ?? 1)}</p><p>${escapeHtml(scrub(trip.commitMessage || 'Keine Versionsnotiz'))}</p><p>${formatKm(orderedStages.reduce((sum, stage) => sum + stage.estimatedDistanceKm, 0))} km geplant</p><div class="meta">${countryBadges}</div></header>
<section class="map-panel"><h2>Routenübersicht</h2><p>Offline-Übersichtskarte, Etappen farblich getrennt. Tag auswählen, um die zugehörigen Tagesdetails zu öffnen.</p><div class="legend">${mapLegend}</div><svg class="map" viewBox="0 0 800 440" role="img" aria-label="Offline-Kartenübersicht der Etappen">${svgStages || '<text x="30" y="50">Noch keine GPS-Punkte vorhanden.</text>'}</svg></section>
<main class="days">${stageHtml || '<p>Für diese Reise sind noch keine Etappen geplant.</p>'}</main>
<section class="research"><h2>Recherche-Notizen</h2>${research}</section><footer class="share-footer">Du bleibst der Master (Single Point of Truth). Änderungen einfach als Nachricht zurückschicken.</footer>
<script>document.querySelectorAll('.legend-item,.map-stage').forEach(function(item){item.addEventListener('click',function(){var day=item.dataset.day;var target=document.getElementById('day-'+day);if(target){target.scrollIntoView({behavior:'smooth',block:'start'});target.focus({preventScroll:true})}})});</script></body></html>`
}
