import { expect, test, type Page } from '@playwright/test'
import type { CountryInfo, Routepoint, Stage, Trip } from '../../types/tour'

async function snapshot(page: Page) {
  return page.evaluate(async () => new Promise<{ trips: Trip[]; stages: Stage[]; points: Routepoint[]; countries: CountryInfo[] }>((resolve, reject) => {
    const request = indexedDB.open('MotoRoadbook')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result, transaction = database.transaction(['trips', 'stages', 'routepoints', 'countryInfos'], 'readonly')
      const trips = transaction.objectStore('trips').getAll(), stages = transaction.objectStore('stages').getAll()
      const points = transaction.objectStore('routepoints').getAll(), countries = transaction.objectStore('countryInfos').getAll()
      transaction.oncomplete = () => { database.close(); resolve({ trips: trips.result, stages: stages.result, points: points.result, countries: countries.result }) }
      transaction.onabort = () => { database.close(); reject(transaction.error) }
    }
  }))
}

test('auto-saves offline across navigation, logs only on opt-in, builds a separate prolog and restores deleted goals with button / Ctrl+Z', async ({ page, context }) => {
  test.setTimeout(150_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(/^https:\/\/tile\.openstreetmap\.(de|org)\//, (route) => route.abort())
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { document.documentElement.dataset.clipboard = text } } })
  })
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Balkan Test-Tour', exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 30_000 }).toBe(true)
  await context.setOffline(true)
  const nav = page.getByRole('navigation', { name: 'Mobile Hauptnavigation', exact: true })
  const notes = page.getByRole('textbox', { name: 'Allgemeine Reisenotizen', exact: true })
  await notes.fill('Erster Auto-Save')
  await expect.poll(async () => (await snapshot(page)).trips[0]?.notes).toBe('Erster Auto-Save')
  await expect(page.getByText('Automatisch lokal gespeichert', { exact: true })).toBeVisible()
  await notes.fill('Sofort vor Formularwechsel sichern')
  await page.getByRole('button', { name: 'Reise bearbeiten', exact: true }).click()
  const metadata = page.getByRole('dialog', { name: 'Reise bearbeiten', exact: true })
  await expect(metadata.getByRole('textbox', { name: 'Allgemeine Notizen', exact: true })).toHaveValue('Sofort vor Formularwechsel sichern')
  await metadata.getByRole('button', { name: 'Abbrechen', exact: true }).click()
  await notes.fill('Dritter Auto-Save nach Live-Query')
  await nav.getByRole('button', { name: 'Etappen', exact: true }).click()
  expect((await snapshot(page)).trips[0]?.notes).toBe('Dritter Auto-Save nach Live-Query')
  await page.getByText('Reisetagebuch & Prolog · optional', { exact: true }).click()
  const automatic = page.getByRole('checkbox', { name: /^Wichtige Planungs-Änderungen/ })
  await expect(automatic).not.toBeChecked()
  await automatic.check()
  await page.getByRole('textbox', { name: 'Meilenstein', exact: true }).fill('Fähre reserviert')
  await page.getByRole('button', { name: 'Meilenstein festhalten', exact: true }).click()
  await page.getByRole('textbox', { name: 'Unterwegs-Notiz · Fleisch für die Story', exact: true }).fill('Kaffee am Fluss, überraschender Sonnenstrahl.')
  const original = (await snapshot(page)).stages.find((stage) => stage.dayNumber === 1)!
  await page.getByRole('button', { name: 'Etappe bearbeiten', exact: true }).click()
  const stageForm = page.getByRole('dialog', { name: 'Etappe bearbeiten', exact: true })
  await stageForm.getByRole('textbox', { name: 'Titel', exact: true }).fill('Geloggte Planänderung')
  await stageForm.getByRole('button', { name: 'Etappe speichern', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Geloggte Planänderung', exact: true })).toBeVisible()
  await expect.poll(async () => (await snapshot(page)).trips[0]?.journalEntries?.length).toBe(2)
  await page.getByRole('button', { name: 'Rückgängig: Etappe geändert', exact: true }).click()
  await expect(page.getByRole('heading', { name: original.title, exact: true })).toBeVisible()
  expect((await snapshot(page)).trips[0]?.journalEntries?.map((entry) => entry.text)).toEqual(['Fähre reserviert'])
  await nav.getByRole('button', { name: 'Story', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Live-Prompt', exact: true })).toHaveValue(/Kaffee am Fluss/)
  await page.getByRole('textbox', { name: 'Polarsteps-Text', exact: true }).fill('Eine lokal gespeicherte Tagesgeschichte.')
  await page.getByRole('combobox', { name: 'Etappe für die Story', exact: true }).selectOption({ index: 1 })
  await page.getByRole('textbox', { name: 'Polarsteps-Text', exact: true }).fill('Tag zwei bleibt getrennt.')
  await page.getByRole('combobox', { name: 'Etappe für die Story', exact: true }).selectOption(original.id)
  await expect(page.getByRole('textbox', { name: 'Polarsteps-Text', exact: true })).toHaveValue('Eine lokal gespeicherte Tagesgeschichte.')
  await page.getByRole('combobox', { name: 'Beitragstyp', exact: true }).selectOption('prolog')
  await expect(page.getByRole('textbox', { name: 'Prolog-Prompt', exact: true })).toHaveValue(/Fähre reserviert/)
  await page.getByRole('textbox', { name: 'Prolog-Titel', exact: true }).fill('Vorfreude')
  await page.getByRole('textbox', { name: 'Prolog-Text', exact: true }).fill('Unsere Vorbereitung als eigene Geschichte.')
  await nav.getByRole('button', { name: 'Reise', exact: true }).click()
  await page.reload()
  await expect(notes).toHaveValue('Dritter Auto-Save nach Live-Query')
  await expect(page.getByRole('button', { name: 'Rückgängig', exact: true })).toBeDisabled()
  await nav.getByRole('button', { name: 'Story', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Polarsteps-Text', exact: true })).toHaveValue('Eine lokal gespeicherte Tagesgeschichte.')
  await page.getByRole('combobox', { name: 'Beitragstyp', exact: true }).selectOption('prolog')
  await expect(page.getByRole('textbox', { name: 'Prolog-Text', exact: true })).toHaveValue('Unsere Vorbereitung als eigene Geschichte.')
  await nav.getByRole('button', { name: 'Ziele', exact: true }).click()
  await page.getByRole('button', { name: 'Stari Most löschen', exact: true }).click()
  await page.getByRole('dialog', { name: 'Ziel löschen?', exact: true }).getByRole('button', { name: 'Endgültig löschen', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Stari Most', exact: true })).toHaveCount(0)
  await nav.getByRole('button', { name: 'Reise', exact: true }).click()
  await notes.focus(); await page.keyboard.press('Control+z')
  await expect(page.getByRole('button', { name: 'Rückgängig: Ziel gelöscht', exact: true })).toBeEnabled()
  expect((await snapshot(page)).points.some((point) => point.name === 'Stari Most')).toBe(false)
  await notes.blur(); await page.keyboard.press('Control+z')
  await expect.poll(async () => (await snapshot(page)).points.some((point) => point.name === 'Stari Most')).toBe(true)
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  expect(errors).toEqual([])
})

test('keeps Help offline and uses explicit consent for sourced Google Search checks, preserving prior results on failures', async ({ page, context }) => {
  test.setTimeout(100_000)
  await page.addInitScript(() => {
    localStorage.setItem('motoroadbook.geminiApiKey', 'fictional-help-check-key')
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { document.documentElement.dataset.clipboard = text } } })
  })
  let helpCalls = 0, searchCalls = 0
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    const body = route.request().postDataJSON()
    if (body.tools) {
      searchCalls++
      expect(body.tools).toEqual([{ google_search: {} }])
      expect(body.contents[0].parts[0].text).toContain('Frankreich')
      if (searchCalls === 2) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Keine Quellen' }] } }] }) })
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{
        finishReason: 'STOP', content: { parts: [{ text: 'Motorradklasse am Betreiber prüfen. Synthetische Webprüfung.' }] },
        groundingMetadata: { groundingChunks: [{ web: { uri: 'https://www.autoroutes.fr/', title: 'Test-Betreiberquelle' } }] },
      }] }) })
    }
    if (body.generationConfig?.responseSchema && body.contents[0].parts[0].text.includes('checkedAt muss exakt')) {
      const prompt = body.contents[0].parts[0].text
      const checkedAt = /checkedAt muss exakt "([^"]+)"/.exec(prompt)?.[1]
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({
        format: 'motoroadbook-country-check', checkedAt,
        tollMotorcycle: 'Motorradklasse prüfen.', tollCostEstimate: 'Kosten je nach Route.',
        entryAndDocuments: 'Ausweis mitführen.', insuranceAndAdac: 'Deckung bestätigen.',
        creditCardAndCash: 'Zweite Karte mitnehmen.', roamingAndMobile: 'Tarif prüfen.',
        notes: 'Synthetische Webprüfung.', sources: [{ title: 'Test-Betreiberquelle', url: 'https://www.autoroutes.fr/' }],
      }) }] } }] }) })
    }
    helpCalls++
    expect(body.contents[0].parts[0].text).toContain('Wie nutze ich OneDrive?')
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ answer: 'JSON herunterladen und manuell übertragen.' }) }] } }] }) })
  })
  await page.goto('./')
  const nav = page.getByRole('navigation', { name: 'Mobile Hauptnavigation', exact: true })
  await nav.getByRole('button', { name: 'Hilfe', exact: true }).click()
  await page.getByRole('textbox', { name: 'Bedienungsfrage', exact: true }).fill('Wie nutze ich OneDrive?')
  await page.getByRole('button', { name: 'Hilfe-Kontext + Frage kopieren', exact: true }).click()
  expect(await page.evaluate(() => document.documentElement.dataset.clipboard)).toContain('OneDrive')
  const help = page.getByRole('button', { name: 'Bedienungsfrage direkt mit Gemini beantworten', exact: true })
  await expect(help).toBeDisabled()
  expect(helpCalls).toBe(0)
  await page.getByRole('checkbox', { name: /^FAQ-Kontext/ }).check()
  await help.click()
  await expect(page.getByRole('textbox', { name: 'Letzte KI-Hilfe', exact: true })).toHaveValue('JSON herunterladen und manuell übertragen.')
  await nav.getByRole('button', { name: 'Länder', exact: true }).click()
  await page.locator('.country-references > summary').click()
  const france = page.locator('.country-panel').filter({ has: page.getByRole('heading', { name: /^F\s*Frankreich$/ }) })
  const check = france.getByRole('button', { name: 'Mit Gemini & Google Search prüfen', exact: true })
  await expect(check).toBeDisabled()
  expect(searchCalls).toBe(0)
  await page.getByRole('checkbox', { name: /^Ich stimme zu, die Länder-/ }).check()
  await france.getByText('Strukturierten Prüf-Prompt kopieren', { exact: true }).click()
  await expect(france.getByRole('button', { name: 'Prüf-Prompt kopieren', exact: true })).toBeVisible()
  await check.click()
  await expect(france.getByRole('heading', { name: /Vorher \/ Nachher/ })).toBeVisible()
  await expect(france.getByRole('link', { name: 'Test-Betreiberquelle', exact: true }).first()).toHaveAttribute('href', 'https://www.autoroutes.fr/')
  await expect(france.getByRole('button', { name: 'Vorschlag übernehmen', exact: true })).toBeVisible()
  await france.getByRole('button', { name: 'Vorschlag übernehmen', exact: true }).click()
  await expect(france.getByRole('link', { name: 'Test-Betreiberquelle', exact: true }).first()).toHaveAttribute('href', 'https://www.autoroutes.fr/')
  expect((await snapshot(page)).countries.find((country) => country.countryCode === 'F')?.notes).toContain('https://www.autoroutes.fr/')
  await check.click()
  await expect(france.getByText(/^Webprüfung fehlgeschlagen:/)).toBeVisible()
  await expect(france.getByRole('link', { name: 'Test-Betreiberquelle', exact: true }).first()).toHaveAttribute('href', 'https://www.autoroutes.fr/')
  await context.setOffline(true)
  await expect(check).toBeDisabled()
  await france.getByRole('button', { name: 'Prüf-Prompt kopieren', exact: true }).click()
  expect(await page.evaluate(() => document.documentElement.dataset.clipboard)).toContain('Bip&Go')
  await nav.getByRole('button', { name: 'Hilfe', exact: true }).click()
  await page.getByText('Offline / OneDrive', { exact: true }).click()
  await expect(page.getByText(/Es gibt keinen automatischen Cloud-Sync/)).toBeVisible()
  await page.getByRole('button', { name: 'Anzeige & Barrierefreiheit', exact: true }).click()
  const settings = page.getByRole('dialog', { name: 'Anzeige & Barrierefreiheit', exact: true })
  await settings.getByRole('combobox', { name: 'Schriftgröße', exact: true }).selectOption('xlarge')
  await settings.getByRole('checkbox', { name: 'Hoher Kontrast für Sonne draußen', exact: true }).check()
  await settings.getByRole('button', { name: 'Dialog schließen', exact: true }).click()
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  expect(helpCalls).toBe(1); expect(searchCalls).toBe(2)
})
