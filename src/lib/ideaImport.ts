import { categoryLabels } from './format'
import { validCoordinates } from './geo'
import type { Routepoint } from '../types/tour'

export type RoutepointIdea = Pick<Routepoint, 'name' | 'category' | 'lat' | 'lon' | 'stayMinutes' | 'description' | 'wikipediaUrl' | 'roadSurface' | 'roadConditionNote' | 'sourceUrl' | 'sourceYear'>

export const IDEA_MASTER_PROMPT = `Strukturiere meine gesammelten Motorrad-Reiseideen als JSON-Array.
Gib ausschließlich das Array aus, ohne Erklärung oder Markdown.
Jeder Eintrag hat: name, category, lat, lon, stayMinutes, description, wikipediaUrl, roadSurface, roadConditionNote, sourceUrl, sourceYear.
category ist genau einer dieser Werte: sight, pass, fuel, food, ferry, accommodation, other.
lat und lon sind numerische WGS84-Dezimalgrade (lat -90 bis 90, lon -180 bis 180).
stayMinutes ist eine nichtnegative Zahl in Minuten.
description erklärt auf Deutsch: Warum bin ich hier / Was gibt es zu sehen?
wikipediaUrl ist optional, leer oder eine vollständige https://…wikipedia.org/…-URL.
roadSurface ist optional und genau asphalt, mixed, gravel oder unknown; nur setzen, wenn die Quelle den Straßenbelag konkret beschreibt.
roadConditionNote und sourceUrl (vollständige http-/https-URL, z. B. Blogbericht) sind optional. sourceYear ist optional eine vierstellige Jahreszahl der Quelle, nicht das Abrufjahr.
Keine IDs, keine Buchungsdaten und keine weiteren Felder.
Koordinaten müssen zum benannten Ort passen. Erfinde keine genauen Koordinaten oder Links, wenn du den Ort nicht zuverlässig zuordnen kannst: Lasse solche Ideen aus dem Array heraus und frage stattdessen nach einer Präzisierung.
Alle Koordinaten werden anschließend von mir per Maps-Check geprüft.
Beispiel:
[{"name":"Stari Most","category":"sight","lat":43.3373,"lon":17.8148,"stayMinutes":60,"description":"Die alte Brücke und die Altstadt von Mostar entdecken.","wikipediaUrl":"https://de.wikipedia.org/wiki/Stari_most"}]

Meine gesammelten Ideen:
`

export function optionalHttpUrl(value: string, label: string) {
  if (!value.trim()) return undefined
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new Error(`${label}: vollständige http-/https-URL angeben.`) }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error(`${label}: nur http-/https-Links ohne Zugangsdaten sind erlaubt.`)
  return url.href
}

function numberField(value: unknown, label: string) {
  const parsed = typeof value === 'string' && /^[+-]?\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : value
  if (typeof parsed !== 'number' || !Number.isFinite(parsed)) throw new Error(`${label} muss eine endliche Zahl sein (Dezimalpunkt verwenden).`)
  return parsed
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseIdeaValues(value: unknown): RoutepointIdea[] {
  if (!Array.isArray(value) || !value.length) throw new Error('Ein nicht leeres JSON-Array mit Reiseideen ist erforderlich.')
  return value.map((row: unknown, index) => {
    try {
      if (!isRecord(row)) throw new Error('Ein Objekt pro Ziel ist erforderlich.')
      const item = row
      if (typeof item.name !== 'string' || !item.name.trim()) throw new Error('name darf nicht leer sein.')
      const category = Object.keys(categoryLabels).find((key) => key === item.category)
      if (!category) throw new Error(`category muss einer dieser Werte sein: ${Object.keys(categoryLabels).join(', ')}.`)
      const lat = numberField(item.lat, 'lat')
      const lon = numberField(item.lon, 'lon')
      if (!validCoordinates({ lat, lon })) throw new Error('GPS außerhalb des gültigen Bereichs: lat -90 bis 90, lon -180 bis 180.')
      const stayMinutes = numberField(item.stayMinutes, 'stayMinutes')
      if (stayMinutes < 0) throw new Error('stayMinutes darf nicht negativ sein.')
      if (typeof item.description !== 'string') throw new Error('description muss ein Text sein.')
      if (item.wikipediaUrl !== undefined && item.wikipediaUrl !== null && typeof item.wikipediaUrl !== 'string') throw new Error('wikipediaUrl muss ein Link oder leer sein.')
      const wikipediaUrl = optionalHttpUrl(typeof item.wikipediaUrl === 'string' ? item.wikipediaUrl : '', 'wikipediaUrl')
      if (wikipediaUrl) {
        const host = new URL(wikipediaUrl).hostname
        if (host !== 'wikipedia.org' && !host.endsWith('.wikipedia.org')) throw new Error('wikipediaUrl muss auf wikipedia.org verweisen.')
      }
      const roadSurface = item.roadSurface === undefined || item.roadSurface === null || item.roadSurface === ''
        ? undefined
        : item.roadSurface === 'asphalt' || item.roadSurface === 'mixed' || item.roadSurface === 'gravel' || item.roadSurface === 'unknown'
          ? item.roadSurface
          : (() => { throw new Error('roadSurface muss asphalt, mixed, gravel oder unknown sein.') })()
      if (item.roadConditionNote !== undefined && item.roadConditionNote !== null && typeof item.roadConditionNote !== 'string') throw new Error('roadConditionNote muss Text sein.')
      if (item.sourceUrl !== undefined && item.sourceUrl !== null && typeof item.sourceUrl !== 'string') throw new Error('sourceUrl muss ein Link oder leer sein.')
      const sourceUrl = optionalHttpUrl(typeof item.sourceUrl === 'string' ? item.sourceUrl : '', 'sourceUrl')
      let sourceYear: number | undefined
      if (item.sourceYear !== undefined && item.sourceYear !== null && item.sourceYear !== '') {
        sourceYear = numberField(item.sourceYear, 'sourceYear')
        if (!Number.isInteger(sourceYear) || sourceYear < 1900 || sourceYear > 9999) throw new Error('sourceYear muss ein gültiges vierstelliges Jahr sein.')
      }
      return {
        name: item.name.trim(), category: category as Routepoint['category'], lat, lon, stayMinutes,
        description: item.description.trim(), ...(wikipediaUrl ? { wikipediaUrl } : {}),
        ...(roadSurface ? { roadSurface } : {}),
        ...(typeof item.roadConditionNote === 'string' && item.roadConditionNote.trim() ? { roadConditionNote: item.roadConditionNote.trim() } : {}),
        ...(sourceUrl ? { sourceUrl } : {}),
        ...(sourceYear ? { sourceYear } : {}),
      }
    } catch (error) {
      throw new Error(`Zeile ${index + 1}: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
    }
  })
}

export function parseJsonInput(input: string): unknown {
  const text = input.trim().replace(/^\uFEFF/, '')
  let value: unknown
  try { value = JSON.parse(text) } catch {
    const blocks = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)]
    if (blocks.length > 1) throw new Error('Bitte nur ein JSON-Dokument bzw. einen Markdown-Codeblock einfügen.')
    if (blocks.length !== 1) throw new Error('Ungültiges JSON. Kommentare oder abschließende Kommas entfernen. Ein Markdown-Codeblock ist erlaubt.')
    try { value = JSON.parse(blocks[0]![1]!.trim()) } catch { throw new Error('Der Markdown-Codeblock enthält kein gültiges JSON. Kommentare und abschließende Kommas entfernen.') }
  }
  return value
}
export function parseIdeaJson(input: string) { return parseIdeaValues(parseJsonInput(input)) }
