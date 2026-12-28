import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'

for (const engine of ['brouter', 'osrm'] as const) {
  test(`shows a saved ${engine} stage route immediately on online and offline maps`, async ({ page }) => {
    const errors: string[] = []
    const geometry = [[18.0944, 42.6507], [17.6, 43.5], [17.815, 43.3373]]
    const expected = geometry.map(([lon, lat]) => ({ lat, lon }))
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route(/^https:\/\/tile\.openstreetmap\.(de|org)\//, (route) =>
      route.fulfill({ path: resolve('public', 'icons', 'icon-192.png'), contentType: 'image/png' }))
    await page.route('https://brouter.de/brouter**', (route) => {
      expect(route.request().method()).toBe('POST')
      const lonlats = new URLSearchParams(route.request().postData() ?? '').get('lonlats')
      expect(lonlats).toMatch(/^1[78]\.\d+,4[23]\.\d+\|1[78]\.\d+,4[23]\.\d+$/)
      return engine === 'osrm'
        ? route.fulfill({ status: 502, body: 'unavailable' })
        : route.fulfill({ json: { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates: geometry }, properties: {} }] } })
    })
    await page.route('https://router.project-osrm.org/route/v1/driving/**', (route) =>
      route.fulfill({ json: { code: 'Ok', routes: [{ distance: 23_400, geometry: { type: 'LineString', coordinates: geometry } }] } }))

    await page.goto('./')
    await page.getByRole('navigation', { name: 'Mobile Hauptnavigation', exact: true }).getByRole('button', { name: 'Etappen', exact: true }).click()
    const map = page.getByRole('region', { name: 'Kartenübersicht', exact: true })
    const mode = map.getByRole('combobox', { name: 'Kartenmodus', exact: true })
    await expect(map.locator('.leaflet-tile-loaded').first()).toBeVisible()
    if (engine === 'osrm') await mode.selectOption('offline')
    await page.getByRole('button', { name: '🛣️ Straßenroute für diesen Tag laden (BRouter)', exact: true }).click()
    await expect(page.locator('.stored-track')).toContainText('Straßenroute für diesen Tag')
    if (engine === 'osrm') await expect(page.getByRole('status').filter({ hasText: 'via OSRM berechnet' })).toContainText('HTTP 502')
    const stored = await page.evaluate(() => new Promise<{ segments: { lat: number; lon: number }[][]; distanceKm: number }>((resolve, reject) => {
      const request = indexedDB.open('MotoRoadbook')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        const stage = db.transaction('stages').objectStore('stages').get('stage-1')
        stage.onerror = () => reject(stage.error)
        stage.onsuccess = () => { resolve(stage.result.importedTrack); db.close() }
      }
    }))
    expect(stored.segments).toHaveLength(3)
    for (const segment of stored.segments) expect(segment).toEqual(expected)
    if (engine === 'osrm') expect(stored.distanceKm).toBeCloseTo(70.2)

    const assertOnlineTrack = async () => {
      await expect.poll(() => map.locator('.leaflet-overlay-pane canvas').evaluateAll((canvases) => canvases.some((canvas) => {
        const context = (canvas as HTMLCanvasElement).getContext('2d')
        if (!context) return false
        const pixels = context.getImageData(0, 0, context.canvas.width, context.canvas.height).data
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i] === 182 && pixels[i + 1] === 107 && pixels[i + 2] === 60 && pixels[i + 3]! >= 225) return true
        }
        return false
      }))).toBe(true)
      expect(await map.locator('.leaflet-overlay-pane').evaluate((pane) => Number(getComputedStyle(pane).zIndex))).toBeGreaterThan(
        await map.locator('.leaflet-tile-pane').evaluate((pane) => Number(getComputedStyle(pane).zIndex)),
      )
    }
    const assertOfflineTrack = async () => {
      const lines = map.locator('.offline-route-svg polyline.sketch-route')
      await expect(lines).toHaveCount(3)
      await expect(lines.first()).toBeVisible()
      await expect(lines.first()).toHaveAttribute('points', /.+,.+ .+,.+ .+,.+/)
    }
    if (engine === 'brouter') {
      await assertOnlineTrack()
      await mode.selectOption('offline')
      await assertOfflineTrack()
      await mode.selectOption('online')
    } else {
      await assertOfflineTrack()
      await mode.selectOption('online')
      await assertOnlineTrack()
    }
    await map.getByRole('combobox', { name: 'Kartensprache', exact: true }).selectOption('local')
    await expect(map.locator('.leaflet-tile-loaded').first()).toHaveAttribute('src', /^https:\/\/tile\.openstreetmap\.org\//)
    await assertOnlineTrack()
    expect(errors).toEqual([])
  })
}

test('defaults to German tiles, switches provider without resetting the map and keeps the sketch tile-free', async ({ page }) => {
  const errors: string[] = [], hosts: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(/^https:\/\/tile\.openstreetmap\.(de|org)\//, async (route) => {
    hosts.push(new URL(route.request().url()).hostname)
    await route.fulfill({ path: resolve('public', 'icons', 'icon-192.png'), contentType: 'image/png' })
  })
  await page.goto('./')
  const nav = page.getByRole('navigation', { name: 'Mobile Hauptnavigation', exact: true })
  await nav.getByRole('button', { name: 'Etappen', exact: true }).click()
  const map = page.getByRole('region', { name: 'Kartenübersicht', exact: true })
  const language = map.getByRole('combobox', { name: 'Kartensprache', exact: true })
  await expect(language).toHaveValue('de')
  await expect(map.locator('.leaflet-tile-loaded').first()).toBeVisible()
  await expect(map.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap-Mitwirkende, Kacheln: openstreetmap.de')
  expect(hosts).toContain('tile.openstreetmap.de')
  expect(hosts).not.toContain('tile.openstreetmap.org')
  await map.locator('.leaflet-map-pane').evaluate((pane) => { pane.setAttribute('data-test-retained', 'yes') })
  await language.selectOption('local')
  await expect(map.locator('.leaflet-tile-loaded').first()).toHaveAttribute('src', /^https:\/\/tile\.openstreetmap\.org\//)
  await expect(map.locator('.leaflet-control-attribution')).toContainText('Kacheln: openstreetmap.org')
  await expect(map.locator('.map-disclaimer')).toContainText('Online-Kacheln: tile.openstreetmap.org')
  await expect(map.locator('.leaflet-map-pane')).toHaveAttribute('data-test-retained', 'yes')
  expect(hosts).toContain('tile.openstreetmap.org')
  await map.locator('.leaflet-control-zoom-in').click()
  await expect(map.locator('.leaflet-tile-loaded').first()).toBeVisible()
  await language.selectOption('de')
  await expect(map.locator('.leaflet-tile-loaded').first()).toHaveAttribute('src', /^https:\/\/tile\.openstreetmap\.de\//)
  await map.locator('.route-number-icon').first().click()
  await expect(map.locator('.leaflet-popup-content a')).toHaveAttribute('href', /&hl=de$/)
  await map.getByRole('combobox', { name: 'Kartenmodus', exact: true }).selectOption('offline')
  await expect(map.locator('.offline-route-svg')).toBeVisible()
  await page.waitForLoadState('networkidle')
  const calls = hosts.length
  await language.selectOption('local')
  await expect(map.locator('.leaflet-tile')).toHaveCount(0)
  await expect(map.locator('.offline-route-svg')).toBeVisible()
  await expect(map.locator('.sketch-legend a').first()).toHaveAttribute('href', /&hl=de$/)
  expect(hosts).toHaveLength(calls)
  expect(errors).toEqual([])
})

test('switches to an offline SVG, explicitly searches OSM, adopts stops with Undo and retains rules / POI details offline', async ({ page, context }) => {
  test.setTimeout(150_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route(/^https:\/\/tile\.openstreetmap\.(de|org)\//, (route) => route.abort())
  let calls = 0, fail = false
  await page.route(/^https:\/\/(?:overpass\.private\.coffee|overpass-api\.de)\/api\/interpreter$/, async (route) => {
    calls++
    const query = new URLSearchParams(route.request().postData() ?? '').get('data')!
    expect(route.request().method()).toBe('POST')
    if (fail) return route.fulfill({ status: 429, body: 'Busy' })
    if (new URL(route.request().url()).hostname === 'overpass.private.coffee') return route.fulfill({ status: 503, body: 'Mirror busy' })
    expect(query).toContain('out center 25;')
    expect(query).not.toContain('nwr')
    const match = /around:(\d+),(-?[\d.]+),(-?[\d.]+)/.exec(query)!
    const fuel = query.includes('"fuel"')
    const lat = Number(match[2]), lon = Number(match[3])
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ elements: [{
      type: 'node', id: fuel ? 2002 : 2001, lat, lon,
      tags: { amenity: fuel ? 'fuel' : 'cafe', name: fuel ? 'OSM Abend-Tanke' : 'OSM Kaffeeplatz', opening_hours: fuel ? '24/7' : 'Mo-Su 09:00-17:00', surface: 'gravel', parking: 'yes', brand: fuel ? 'Testmarke' : '' },
    }] }) })
  })
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Balkan Test-Tour', exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 30_000 }).toBe(true)
  const nav = page.getByRole('navigation', { name: 'Mobile Hauptnavigation', exact: true })
  await nav.getByRole('button', { name: 'Etappen', exact: true }).click()
  await expect(page.locator('.offline-route-svg')).toBeVisible()
  await expect(page.locator('.sketch-point')).toHaveCount(2)
  await expect(page.locator('.sketch-stay')).toHaveCount(2)
  await expect(page.locator('.sketch-north')).toBeVisible()
  await expect(page.locator('.sketch-scale')).toContainText('km')
  await page.getByRole('combobox', { name: 'Kartenmodus', exact: true }).selectOption('online')
  await expect(page.getByRole('region', { name: 'Interaktive Routenkarte', exact: true })).toBeVisible()
  await expect(page.locator('.route-stay-icon')).toHaveCount(2)
  await page.getByRole('combobox', { name: 'Kartenmodus', exact: true }).selectOption('offline')
  await expect(page.locator('.offline-route-svg')).toBeVisible()
  await page.getByRole('button', { name: 'Etappe bearbeiten', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Etappe bearbeiten', exact: true })
  await form.getByRole('spinbutton', { name: 'Geschätzte Distanz km', exact: true }).fill('600')
  await form.getByRole('spinbutton', { name: 'Durchschnittsgeschwindigkeit km/h', exact: true }).fill('45')
  await form.getByRole('textbox', { name: 'Kurviger-Fahrzeit (HH:MM, optional)', exact: true }).fill('10:00')
  await expect(form.getByRole('spinbutton', { name: 'Durchschnittsgeschwindigkeit km/h', exact: true })).toHaveValue('60')
  await expect(form.getByRole('spinbutton', { name: 'Durchschnittsgeschwindigkeit km/h', exact: true })).toBeDisabled()
  await form.getByLabel('Abfahrtszeit', { exact: true }).fill('08:00')
  await form.getByRole('button', { name: 'Etappe speichern', exact: true }).click()
  const planning = page.getByRole('region', { name: 'Tour-Taktung & OSM-Stopps', exact: true })
  await expect(planning.getByText(/Wunsch-Zielzeit: 18:00.*zu spät/)).toBeVisible()
  await expect(planning.getByLabel('Wunsch-Ankunft spätestens', { exact: true })).toHaveValue('18:00')
  expect(calls).toBe(0)
  const coffee = planning.getByRole('region', { name: 'Pausen-Suche 10:00 · Kaffee / Bistro', exact: true })
  await coffee.getByLabel('POI-Quelle', { exact: true }).selectOption('overpass')
  await coffee.getByRole('button', { name: 'POIs mit Detail-Tags suchen', exact: true }).click()
  await expect(coffee.getByRole('heading', { name: 'OSM Kaffeeplatz', exact: true })).toBeVisible()
  await expect(coffee.getByText(/^Belag am Objekt:.*unbefestigt \/ Schotter möglich/)).toBeVisible()
  await expect(coffee.getByText(/^Öffnungszeiten: Mo-Su/)).toBeVisible()
  await expect(coffee.getByRole('link', { name: 'In Google Maps prüfen', exact: true })).toHaveAttribute('href', /^https:\/\/www.google.com\/maps\/search\/\?api=1&query=[^&]+&hl=de$/)
  fail = true
  await coffee.getByRole('button', { name: 'POIs mit Detail-Tags suchen', exact: true }).click()
  await expect(coffee.getByRole('alert')).toContainText('429')
  await expect(coffee.getByRole('link', { name: 'Stattdessen in Google Maps suchen', exact: true })).toHaveAttribute('href', /^https:\/\/www.google.com\/maps\/search\/\?api=1&query=.+&hl=de$/)
  await expect(coffee.getByRole('heading', { name: 'OSM Kaffeeplatz', exact: true })).toBeVisible()
  await coffee.getByRole('button', { name: 'Als Etappenziel übernehmen', exact: true }).click()
  await expect(page.locator('.stage-points').getByRole('heading', { name: 'OSM Kaffeeplatz', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Rückgängig: OSM-Pausenziel übernommen', exact: true }).click()
  await expect(page.locator('.stage-points').getByRole('heading', { name: 'OSM Kaffeeplatz', exact: true })).toHaveCount(0)
  fail = false
  const fuel = planning.getByRole('region', { name: 'Abend-Tankstopp vor Ziel-Unterkunft', exact: true })
  await fuel.getByLabel('POI-Quelle', { exact: true }).selectOption('overpass')
  await fuel.getByRole('combobox', { name: 'Suchradius', exact: true }).selectOption('10')
  await fuel.getByRole('button', { name: 'Tankstellen mit Detail-Tags suchen', exact: true }).click()
  await expect(fuel.getByRole('heading', { name: 'OSM Abend-Tanke', exact: true })).toBeVisible()
  await fuel.getByRole('button', { name: 'Als Etappenziel übernehmen', exact: true }).click()
  await expect(page.locator('.stage-points .point-card h3').last()).toHaveText('OSM Abend-Tanke')
  await planning.getByLabel('Wunsch-Ankunft spätestens', { exact: true }).fill('17:30')
  await planning.getByRole('button', { name: 'Tagesregeln speichern', exact: true }).click()
  await expect(planning.getByText('Tagesregeln lokal gespeichert.', { exact: true })).toBeVisible()
  await context.setOffline(true)
  await page.reload()
  await nav.getByRole('button', { name: 'Etappen', exact: true }).click()
  await expect(planning.getByLabel('Wunsch-Ankunft spätestens', { exact: true })).toHaveValue('17:30')
  await fuel.getByLabel('POI-Quelle', { exact: true }).selectOption('overpass')
  await expect(planning.getByRole('button', { name: 'Tankstellen mit Detail-Tags suchen', exact: true })).toBeDisabled()
  await expect(page.locator('.stage-points').getByRole('heading', { name: 'OSM Abend-Tanke', exact: true })).toBeVisible()
  await expect(page.locator('.stage-points').getByText(/Öffnungszeiten: 24\/7/)).toBeVisible()
  await expect(page.locator('.offline-route-svg')).toBeVisible()
  await page.getByRole('button', { name: 'Anzeige & Barrierefreiheit', exact: true }).click()
  const display = page.getByRole('dialog', { name: 'Anzeige & Barrierefreiheit', exact: true })
  await display.getByRole('combobox', { name: 'Schriftgröße', exact: true }).selectOption('xlarge')
  await display.getByRole('button', { name: 'Dialog schließen', exact: true }).click()
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  expect(calls).toBe(5)
  expect(errors).toEqual([])
})
