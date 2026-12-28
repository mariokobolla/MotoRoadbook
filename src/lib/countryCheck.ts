import { optionalHttpUrl } from './ideaImport'
import { list, object, textValue, timestamp } from './validation'

export interface CountryCheckSource { title: string; url: string }
export interface CountryCheckResult {
  format: 'motoroadbook-country-check'
  checkedAt: string
  tollMotorcycle: string
  tollCostEstimate: string
  entryAndDocuments: string
  insuranceAndAdac: string
  creditCardAndCash: string
  roamingAndMobile: string
  notes: string
  sources: CountryCheckSource[]
}

const textFields = [
  'tollMotorcycle', 'tollCostEstimate', 'entryAndDocuments', 'insuranceAndAdac',
  'creditCardAndCash', 'roamingAndMobile', 'notes',
] as const

export function parseCountryCheckJson(value: unknown): CountryCheckResult {
  const row = object(value, 'Länderprüfergebnis')
  if (row.format !== 'motoroadbook-country-check') throw new Error('Unbekanntes Format. Erwartet wird motoroadbook-country-check.')
  const result: CountryCheckResult = {
    format: 'motoroadbook-country-check',
    checkedAt: timestamp(row.checkedAt, 'Prüfdatum'),
    tollMotorcycle: textValue(row.tollMotorcycle, 'Motorrad-Maut'),
    tollCostEstimate: textValue(row.tollCostEstimate, 'Mautkostenschätzung'),
    entryAndDocuments: textValue(row.entryAndDocuments, 'Einreise & Dokumente'),
    insuranceAndAdac: textValue(row.insuranceAndAdac, 'Versicherung & ADAC'),
    creditCardAndCash: textValue(row.creditCardAndCash, 'Kreditkarte & Bargeld'),
    roamingAndMobile: textValue(row.roamingAndMobile, 'Roaming & Mobilfunk'),
    notes: textValue(row.notes, 'Notizen'),
    sources: list(row.sources, 'Quellen').map((item) => {
      const source = object(item, 'Quelle')
      const title = textValue(source.title, 'Quellentitel', true)
      const url = optionalHttpUrl(textValue(source.url, 'Quell-URL', true), 'Quell-URL')
      if (!url) throw new Error('Quell-URL fehlt.')
      return { title, url }
    }),
  }
  if (!result.sources.length) throw new Error('Mindestens eine echte http-/https-Quelle ist erforderlich.')
  return result
}

export function countryCheckResponseSchema() {
  return {
    type: 'OBJECT',
    properties: {
      format: { type: 'STRING', enum: ['motoroadbook-country-check'] },
      checkedAt: { type: 'STRING' },
      tollMotorcycle: { type: 'STRING' },
      tollCostEstimate: { type: 'STRING' },
      entryAndDocuments: { type: 'STRING' },
      insuranceAndAdac: { type: 'STRING' },
      creditCardAndCash: { type: 'STRING' },
      roamingAndMobile: { type: 'STRING' },
      notes: { type: 'STRING' },
      sources: { type: 'ARRAY', items: { type: 'OBJECT', properties: { title: { type: 'STRING' }, url: { type: 'STRING' } }, required: ['title', 'url'] } },
    },
    required: ['format', 'checkedAt', ...textFields, 'sources'],
  }
}

export function buildCountryCheckJsonPrompt(country: string, checkedAt: string, text: string, sources: CountryCheckSource[]) {
  return [
    `Strukturiere ausschließlich die folgende Webrecherche für ${country} in ein kompaktes deutsches JSON.`,
    'Die Recherche ist nicht verbindliche Planungshilfe, keine Rechts- oder Versicherungsberatung. Unsicherheiten und fehlende Informationen klar kennzeichnen, nichts ergänzen oder erfinden.',
    `checkedAt muss exakt "${checkedAt}" lauten. Quellen-URLs ausschließlich aus der bereitgestellten Quellenliste übernehmen; keine neuen Links erfinden.`,
    'format muss "motoroadbook-country-check" sein. Die sieben Textfelder müssen kurze, verständliche deutsche Hinweise enthalten; leere oder ungeklärte Daten als "Noch prüfen" kennzeichnen.',
    'Gib ausschließlich JSON, ohne Markdown oder Einleitung.',
    `Webrecherche:\n${text}`,
    `Verifizierte groundingChunks-Quellen:\n${JSON.stringify(sources)}`,
  ].join('\n\n')
}

export function countryCheckResultFromJsonText(text: string): CountryCheckResult {
  let value: unknown
  try { value = JSON.parse(text) } catch (error) { throw new Error('Kein gültiges JSON im Länderprüfergebnis.', { cause: error }) }
  return parseCountryCheckJson(value)
}
