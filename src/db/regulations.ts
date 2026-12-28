import { db } from './database'
import { COUNTRY_REFERENCE_SCOPE } from './countries'
import type { CountryInfo } from '../types/tour'
import type { RegulationsResult } from '../lib/regulations'
import { parseCountryInfo, timestamp } from '../lib/tourValidation'
import { optionalHttpUrl } from '../lib/ideaImport'
import { getUndoHistory } from './undo'
import { parseCountryCheckJson, type CountryCheckResult } from '../lib/countryCheck'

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

async function saveCountryFields(country: CountryInfo, changes: Partial<CountryInfo>, label: string, database = db, clearFields: (keyof CountryInfo)[] = []) {
  const keys = [...new Set([...Object.keys(changes), ...clearFields])]
  const history = getUndoHistory(database)
  return history.run(async () => {
    let before: CountryInfo | undefined
    let after: CountryInfo | undefined
    await database.transaction('rw', database.countryInfos, async () => {
      before = await database.countryInfos.get(country.id)
      if (!before || before.tripId !== country.tripId || before.countryCode !== country.countryCode) throw new Error('Der Ländereintrag wurde inzwischen geändert oder gelöscht.')
      if (country.tripId !== COUNTRY_REFERENCE_SCOPE && !await database.trips.get(country.tripId)) throw new Error('Die zugehörige Reise wurde gelöscht.')
      if (keys.some((key) => JSON.stringify(before![key as keyof CountryInfo]) !== JSON.stringify(country[key as keyof CountryInfo]))) throw new Error('Die Länderinfos wurden zwischenzeitlich geändert. Bitte den aktuellen Stand erneut öffnen.')
      const merged: Record<string, unknown> = { ...before, ...changes }
      for (const key of clearFields) delete merged[key]
      after = parseCountryInfo(merged)
      await database.countryInfos.put(after)
    })
    const savedBefore = structuredClone(before!), savedAfter = structuredClone(after!)
    history.push({ label, undo: async () => {
      await database.transaction('rw', database.countryInfos, async () => {
        const current = await database.countryInfos.get(country.id)
        if (!current || keys.some((key) => JSON.stringify(current[key as keyof CountryInfo]) !== JSON.stringify(savedAfter[key as keyof CountryInfo]))) throw new Error('Länderinfos wurden außerhalb des Undo-Verlaufs geändert. Rückgängig wurde nicht angewendet.')
        const restored: Record<string, unknown> = { ...current }
        for (const key of keys) {
          if (Object.hasOwn(savedBefore, key)) restored[key] = structuredClone(savedBefore[key as keyof CountryInfo])
          else delete restored[key]
        }
        await database.countryInfos.put(parseCountryInfo(restored))
      })
    } })
    return savedAfter
  })
}

export async function saveManualCountryInfo(country: CountryInfo, changes: Partial<CountryInfo>, database = db, clearFields: (keyof CountryInfo)[] = []) {
  return saveCountryFields(country, changes, 'Länderinfos manuell bearbeitet', database, clearFields)
}

export function countryCheckNotes(current: string, result: CountryCheckResult) {
  const details = [
    `Länderprüfung · Abruf ${result.checkedAt}`,
    'Ungeprüfte Zusammenfassung, keine verbindliche Rechtsberatung. Gültigkeitsstand der Originalquellen vor Fahrt prüfen.',
    result.notes.trim(),
    ...result.sources.map((source) => `${source.title}: ${source.url}`),
  ].filter(Boolean).join('\n')
  if (current.includes(`Länderprüfung · Abruf ${result.checkedAt}`)) return current
  return [current.trim(), details].filter(Boolean).join('\n\n')
}

export async function saveCountryCheck(country: CountryInfo, value: unknown, database = db) {
  const result = parseCountryCheckJson(value)
  const countryCheck = {
    checkedAt: timestamp(result.checkedAt, 'Prüfdatum'),
    sources: result.sources.map((source) => ({ title: source.title, url: optionalHttpUrl(source.url, 'Webquelle')! })),
  }
  const changes: Partial<CountryInfo> = {
    tollMotorcycle: result.tollMotorcycle,
    tollCostEstimate: result.tollCostEstimate,
    entryAndDocuments: result.entryAndDocuments,
    insuranceAndAdac: result.insuranceAndAdac,
    creditCardAndCash: result.creditCardAndCash,
    roamingAndMobile: result.roamingAndMobile,
    notes: countryCheckNotes(country.notes, result),
    countryCheck,
  }
  return saveCountryFields(country, changes, 'Länderprüfergebnis übernommen', database)
}

export async function saveCountryCheckText(country: CountryInfo, text: string, database = db) {
  const notes = text.trim()
  if (!notes) throw new Error('Bitte Länderprüfergebnis als Text einfügen.')
  const checkedAt = new Date().toISOString()
  const block = `Manuell eingefügtes Länderprüfergebnis · ${checkedAt}\nUngeprüfter Freitext, keine verifizierten Quellen.\n${notes}`
  return saveCountryFields(country, {
    notes: country.notes.includes(`Manuell eingefügtes Länderprüfergebnis · ${checkedAt}`) ? country.notes : [country.notes.trim(), block].filter(Boolean).join('\n\n'),
    countryCheck: { checkedAt, sources: [] },
  }, 'Länderprüfergebnis eingefügt', database)
}
