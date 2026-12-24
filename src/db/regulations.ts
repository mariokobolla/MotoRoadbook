import { db } from './database'
import { COUNTRY_REFERENCE_SCOPE } from './countries'
import type { CountryInfo } from '../types/tour'
import type { RegulationsResult } from '../lib/regulations'
import { parseCountryInfo, timestamp } from '../lib/tourValidation'
import { optionalHttpUrl } from '../lib/ideaImport'

export async function saveCountryResearch(country: CountryInfo, result: RegulationsResult, database = db) {
  const checkedAt = timestamp(result.checkedAt, 'Abrufdatum')
  if (!result.text.trim() || !result.sources.length) throw new Error('Nur eine Prüfung mit Text und Webquellen kann gespeichert werden.')
  const sources = result.sources.map((source) => {
    const url = optionalHttpUrl(source.url, 'Webquelle')
    if (!url) throw new Error('Webquelle fehlt.')
    return `${source.title}: ${url}`
  })
  const block = `KI-Webprüfung · Abruf ${checkedAt}\nUngeprüfte Zusammenfassung, keine verbindliche Rechtsberatung. Gültigkeitsstand der Originalquellen vor Fahrt prüfen.\n${result.text}\nQuellen:\n${sources.join('\n')}`
  await database.transaction('rw', [database.trips, database.countryInfos], async () => {
    const current = await database.countryInfos.get(country.id)
    if (current && (current.tripId !== country.tripId || current.countryCode !== country.countryCode)) throw new Error('Der Ländereintrag wurde zwischenzeitlich anders zugeordnet.')
    if (country.tripId !== COUNTRY_REFERENCE_SCOPE && !await database.trips.get(country.tripId)) throw new Error('Die zugehörige Reise wurde gelöscht.')
    if (current?.notes.includes(block)) return
    const notes = `${current?.notes ?? country.notes}\n\n${block}`
    await database.countryInfos.put(parseCountryInfo({ ...(current ?? country), notes }))
  })
}
