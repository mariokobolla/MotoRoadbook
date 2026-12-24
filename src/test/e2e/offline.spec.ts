import { expect, test } from '@playwright/test'
import { referenceCountries } from '../../db/countries'

test('opens, edits, searches and exports the roadbook after an offline restart', async ({ page, context }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Balkan Test-Tour', exact: true })).toBeVisible()
  const manifestResponse = await page.request.get('manifest.webmanifest')
  const manifest = await manifestResponse.json()
  expect(manifest.start_url).toBe('./')
  expect(manifest.scope).toBe('./')
  for (const icon of manifest.icons) {
    const response = await page.request.get(icon.src)
    expect(response.headers()['content-type']).toContain('image/png')
  }
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('MotoRoadbook')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const database = request.result
        const transaction = database.transaction('stages', 'readwrite')
        const store = transaction.objectStore('stages')
        const stage = store.get('stage-1')
        stage.onsuccess = () => store.put({ ...stage.result, departureTime: '13:17' })
        transaction.oncomplete = () => { database.close(); resolve() }
        transaction.onabort = () => { database.close(); reject(transaction.error) }
      }
    })
  })

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText('Offline unterwegs', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Balkan Test-Tour', exact: true })).toBeVisible()

  const nav = page.getByRole('navigation', { name: 'Mobile Hauptnavigation', exact: true })
  const notes = page.getByRole('textbox', { name: 'Allgemeine Reisenotizen' })
  await notes.fill('Diese Notiz wurde ohne Internet gespeichert.')
  await page.getByRole('button', { name: 'Speichern', exact: true }).click()
  await expect(page.getByText('Notizen auf diesem Gerät gespeichert.', { exact: true })).toBeVisible()
  await page.reload()
  await expect(notes).toHaveValue('Diese Notiz wurde ohne Internet gespeichert.')

  await nav.getByRole('button', { name: 'Etappen', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('29 Minuten bis Sonnenuntergang')
  await expect(page.getByRole('button', { name: /^TAG/ })).toHaveCount(7)
  await page.getByRole('button', { name: /TAG 04/ }).click()
  await expect(page.getByRole('heading', { name: 'Sedlo-Pass', exact: true })).toBeVisible()
  await page.getByRole('button', { name: /TAG 06/ }).click()
  await expect(page.getByRole('heading', { name: 'Lepetane → Kamenari', exact: true })).toBeVisible()

  await nav.getByRole('button', { name: 'Ziele', exact: true }).click()
  await page.getByRole('searchbox', { name: 'Ziele durchsuchen' }).fill('Piva')
  await expect(page.getByRole('heading', { level: 3 })).toHaveText('Piva-Schlucht')

  await nav.getByRole('button', { name: 'Länder', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Auswärtiges Amt', exact: true })).toHaveCount(3)
  await page.getByText('Länder-Referenz · Europa, Mittelmeer & Kaukasus', { exact: false }).click()
  await expect(page.getByRole('heading', { name: 'EST Estland', exact: true })).toBeVisible()

  await nav.getByRole('button', { name: 'Backup', exact: true }).click()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'JSON-Backup herunterladen', exact: true }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^motoroadbook-backup-.*\.json$/)
  const stream = await download.createReadStream()
  stream.setEncoding('utf8')
  let content = ''
  for await (const chunk of stream) content += chunk
  const backup = JSON.parse(content)
  expect(backup.format).toBe('motoroadbook')
  expect(backup.data.trips[0].notes).toBe('Diese Notiz wurde ohne Internet gespeichert.')
  expect(backup.data.stages).toHaveLength(7)
  expect(backup.data.routepoints).toHaveLength(9)
  expect(backup.data.accommodations).toHaveLength(6)
  expect(backup.schemaVersion).toBe(4)
  expect(backup.data.countryInfos).toHaveLength(3 + referenceCountries.length)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('writes and copies a story offline, restores its draft and uses Gemini only with consent', async ({ page, context }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { document.documentElement.dataset.testClipboard = text } } })
  })
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Balkan Test-Tour', exact: true })).toBeVisible()
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await context.setOffline(true)
  await page.reload()
  const nav = page.getByRole('navigation', { name: 'Mobile Hauptnavigation', exact: true })
  await nav.getByRole('button', { name: 'Etappen', exact: true }).click()
  await page.getByRole('button', { name: 'Polarsteps-Story für diese Etappe', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Etappe für die Story', exact: true })).toHaveValue('stage-1')
  await page.getByRole('checkbox', { name: /^Stari Most/ }).uncheck()
  await page.getByRole('textbox', { name: '1–2 Anekdoten / Erlebnisse', exact: true }).fill('Unser Kaffee wurde beim Fotografieren kalt.')
  await page.getByRole('textbox', { name: 'Motorrad (optional)', exact: true }).fill('Reiseenduro')
  await page.getByRole('combobox', { name: 'Schreibstil', exact: true }).selectOption('photobook_short')
  const prompt = page.getByRole('textbox', { name: 'Live-Prompt', exact: true })
  await expect(prompt).toHaveValue(/Unser Kaffee wurde beim Fotografieren kalt/)
  expect(await prompt.inputValue()).not.toContain('2. Stari Most')
  await page.getByRole('button', { name: 'Prompt kopieren', exact: true }).click()
  expect(await page.evaluate(() => document.documentElement.dataset.testClipboard)).toContain('Unser Kaffee')
  await page.getByRole('textbox', { name: 'Titel', exact: true }).fill('Kaffee statt Kilometer')
  await page.getByRole('textbox', { name: 'Polarsteps-Text', exact: true }).fill('Kurven '.repeat(120).trim())
  await expect(page.getByText('120 Wörter · ~0:40 Min. Lesezeit – Ideal für Polarsteps-Fotobuch', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Entwurf speichern', exact: true }).click()
  await expect(page.getByText('Story-Entwurf auf diesem Gerät gespeichert.', { exact: true })).toBeVisible()
  await page.reload()
  await nav.getByRole('button', { name: 'Story', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Titel', exact: true })).toHaveValue('Kaffee statt Kilometer')
  await expect(page.getByRole('checkbox', { name: /^Stari Most/ })).not.toBeChecked()
  await page.getByRole('button', { name: 'Für Polarsteps kopieren', exact: true }).click()
  expect(await page.evaluate(() => document.documentElement.dataset.testClipboard)).toMatch(/^Kaffee statt Kilometer\n\nKurven/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  await context.setOffline(false)
  let calls = 0
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    calls++
    expect(route.request().headers()['x-goog-api-key']).toBe('fictional-test-key')
    if (calls > 1) return route.fulfill({ status: 429, body: '{}' })
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ title: 'KI-Testtitel', text: 'Ein kontrollierter Testtext.' }) }] } }],
    }) })
  })
  await page.getByText('Lokale Einstellungen · optionaler Gemini-API-Key', { exact: false }).click()
  await page.getByLabel('Eigener Gemini-API-Key', { exact: true }).fill('fictional-test-key')
  await page.getByRole('button', { name: 'API-Key lokal speichern', exact: true }).click()
  expect(calls).toBe(0)
  const generate = page.getByRole('button', { name: 'Text direkt mit KI generieren', exact: true })
  await expect(generate).toBeDisabled()
  await page.getByRole('checkbox', { name: /^Ich möchte den sichtbaren Prompt/ }).check()
  await generate.click()
  await expect(page.getByRole('textbox', { name: 'Titel', exact: true })).toHaveValue('KI-Testtitel')
  await expect(page.getByRole('textbox', { name: 'Polarsteps-Text', exact: true })).toHaveValue('Ein kontrollierter Testtext.')
  await generate.click()
  await expect(page.getByText(/KI-Abruf fehlgeschlagen:.*HTTP 429/)).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Polarsteps-Text', exact: true })).toHaveValue('Ein kontrollierter Testtext.')
  await page.getByRole('button', { name: 'API-Key entfernen', exact: true }).click()
  await expect(generate).toHaveCount(0)
})
