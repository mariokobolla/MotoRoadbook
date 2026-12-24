import { expect, test } from '@playwright/test'

interface GuardianMock {
  starts: (PositionOptions | undefined)[]
  cleared: number[]
  fix: (lat: number, lon: number, index?: number, ageMs?: number, accuracy?: number) => void
  fail: (code: number, index?: number) => void
}
declare global { interface Window { guardianMock: GuardianMock } }

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/tile\.openstreetmap\.(de|org)\//, (route) => route.abort())
  await page.addInitScript(() => {
    const successes: PositionCallback[] = [], failures: (PositionErrorCallback | null | undefined)[] = []
    const mock: GuardianMock = {
      starts: [], cleared: [],
      fix(lat, lon, index = 0, ageMs = 0, accuracy = 8) {
        const callback = successes[index]
        if (!callback) throw new Error('No mocked watchPosition callback')
        callback({
          coords: { latitude: lat, longitude: lon, accuracy, altitude: null, altitudeAccuracy: null, heading: null, speed: null, toJSON: () => ({}) },
          timestamp: Date.now() - ageMs, toJSON: () => ({}),
        })
      },
      fail(code, index = 0) {
        const callback = failures[index]
        if (!callback) throw new Error('No mocked position error callback')
        callback({ code, message: 'Mocked GPS error', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 })
      },
    }
    window.guardianMock = mock
    Object.defineProperty(navigator, 'geolocation', { value: {
      watchPosition(success: PositionCallback, error?: PositionErrorCallback | null, options?: PositionOptions) {
        successes.push(success); failures.push(error); mock.starts.push(options)
        return successes.length - 1
      },
      clearWatch(id: number) { mock.cleared.push(id) },
    } })
  })
})

test('activates only on demand offline, navigates to the goal, updates both maps and clears GPS without late callbacks', async ({ page, context }) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Balkan Test-Tour', exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  expect(await page.evaluate(() => window.guardianMock.starts.length)).toBe(0)
  await context.setOffline(true)
  await page.reload()
  const toggle = page.getByRole('button', { name: 'Tour-Wächter (GPS)', exact: true })
  const guardian = page.getByRole('region', { name: 'Tour-Wächter-Status', exact: true })
  const nav = page.getByRole('navigation', { name: 'Mobile Hauptnavigation', exact: true })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => window.guardianMock.starts.length)).toBe(0)
  await toggle.click()
  await expect(guardian).toContainText('warte auf einen neuen Standort')
  expect(await page.evaluate(() => window.guardianMock.starts)).toEqual([{ enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 }])
  await page.evaluate(() => window.guardianMock.fix(46.056, 14.505))
  await expect(guardian).toContainText('Grobe Referenz: Slowenien')
  await expect(guardian.locator('.guardian-alarm')).toHaveCount(0)
  await page.evaluate(() => window.guardianMock.fix(45.20, 18.01))
  await expect(guardian.locator('.guardian-alarm')).toContainText('Bosnien-Herzegowina in Grenznähe')
  await expect(guardian.getByRole('button', { name: 'Vorlesen: Roaming-Alarm', exact: true })).toBeVisible()
  await page.evaluate(() => window.guardianMock.fix(43.2564, 17.903))
  await expect(guardian).toContainText('0 km bis Quelle der Buna · Tag 01')
  await guardian.getByRole('button', { name: 'Zur passenden Etappe / Ziel springen', exact: true }).click()
  await expect(page.locator('#routepoint-point-blagaj')).toBeFocused()
  await expect(page.getByRole('img', { name: 'Eigener GPS-Standort', exact: true })).toHaveCount(1)
  const routeMarker = page.locator('.sketch-point').first()
  const before = await routeMarker.getAttribute('transform')
  await page.evaluate(() => window.guardianMock.fix(43.2664, 17.903))
  await expect(guardian).toContainText('1,1 km bis Quelle der Buna')
  expect(await routeMarker.getAttribute('transform')).toBe(before)
  await nav.getByRole('button', { name: 'Perlenkette', exact: true }).click()
  await expect(page.getByRole('img', { name: 'Eigener GPS-Standort', exact: true })).toHaveCount(1)
  expect(await page.evaluate(() => window.guardianMock.starts.length)).toBe(1)
  await page.getByRole('button', { name: 'Meinen Standort anzeigen', exact: true }).click()
  await page.getByRole('button', { name: 'Anzeige & Barrierefreiheit', exact: true }).click()
  const settings = page.getByRole('dialog', { name: 'Anzeige & Barrierefreiheit', exact: true })
  await settings.getByRole('combobox', { name: 'Schriftgröße', exact: true }).selectOption('xlarge')
  await settings.getByRole('button', { name: 'Dialog schließen', exact: true }).click()
  for (const width of [320, 390, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(await page.locator('.topbar button').evaluateAll((buttons) => {
      const bar = document.querySelector('.topbar')!.getBoundingClientRect()
      return buttons.filter((button) => button.getClientRects().length > 0).every((button) => {
        const bounds = button.getBoundingClientRect()
        return bounds.left >= bar.left && bounds.right <= bar.right && bounds.top >= bar.top && bounds.bottom <= bar.bottom
      })
    })).toBe(true)
  }
  await toggle.click()
  await expect(guardian).toHaveCount(0)
  await expect(page.getByRole('img', { name: 'Eigener GPS-Standort', exact: true })).toHaveCount(0)
  expect(await page.evaluate(() => window.guardianMock.cleared)).toEqual([0])
  await page.evaluate(() => window.guardianMock.fix(42.66, 21.16))
  await expect(guardian).toHaveCount(0)
  await toggle.click()
  await page.evaluate(() => window.guardianMock.fix(42.66, 21.16, 0))
  await expect(guardian).toContainText('warte auf einen neuen Standort')
  await page.evaluate(() => window.guardianMock.fix(42.66, 21.16, 1))
  await expect(guardian).toContainText('Kosovo')
  await expect(guardian).toContainText('Grenz-Haftpflichtversicherung')
  await guardian.getByRole('button', { name: 'GPS ausschalten', exact: true }).click()
  expect(await page.evaluate(() => window.guardianMock.cleared)).toEqual([0, 1])
  await page.reload()
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  expect(await page.evaluate(() => window.guardianMock.starts.length)).toBe(0)
  expect(errors).toEqual([])
})

test('reports permission, temporary failures, inaccurate and stale fixes without showing stale safety or markers', async ({ page }) => {
  await page.goto('./')
  const toggle = page.getByRole('button', { name: 'Tour-Wächter (GPS)', exact: true })
  const guardian = page.getByRole('region', { name: 'Tour-Wächter-Status', exact: true })
  await toggle.click()
  await expect(guardian).toContainText('warte auf einen neuen Standort', { timeout: 30_000 })
  await page.evaluate(() => window.guardianMock.fail(3))
  await expect(guardian).toContainText('GPS-Zeitlimit')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await page.evaluate(() => window.guardianMock.fix(Number.NaN, 18))
  await expect(guardian).toContainText('ungültige Standortdaten')
  await page.evaluate(() => window.guardianMock.fix(43.2564, 17.903, 0, 61_000))
  await expect(guardian).toContainText('Standort veraltet')
  await expect(guardian.locator('.guardian-alarm')).toHaveCount(0)
  await page.getByRole('navigation', { name: 'Mobile Hauptnavigation', exact: true }).getByRole('button', { name: 'Etappen', exact: true }).click()
  await expect(page.locator('.route-map')).toHaveCount(1)
  await expect(page.getByRole('img', { name: 'Eigener GPS-Standort', exact: true })).toHaveCount(0)
  await page.evaluate(() => window.guardianMock.fix(43.2564, 17.903, 0, 0, 2500))
  await expect(guardian).toContainText('GPS ungenau: ±2.500 m')
  await expect(page.getByRole('img', { name: 'Eigener GPS-Standort', exact: true })).toHaveCount(1)
  await page.evaluate(() => window.guardianMock.fail(1))
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  await expect(guardian).toContainText('Standortzugriff abgelehnt')
  await expect(page.getByRole('img', { name: 'Eigener GPS-Standort', exact: true })).toHaveCount(0)
  expect(await page.evaluate(() => window.guardianMock.cleared)).toEqual([0])
  await toggle.click()
  await page.evaluate(() => window.guardianMock.fail(2, 1))
  await expect(guardian).toContainText('Standort momentan nicht verfügbar')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await page.evaluate(() => window.guardianMock.fix(46.056, 14.505, 1))
  await expect(guardian).toContainText('Grobe Referenz: Slowenien')
  await expect(guardian.getByRole('alert')).toHaveCount(0)
  await toggle.click()
})

test('reveals an unassigned nearest goal even when the current pool filters hide it', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('navigation', { name: 'Mobile Hauptnavigation', exact: true }).getByRole('button', { name: 'Ziele', exact: true }).click()
  await page.getByRole('button', { name: 'Ziel anlegen', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Neues Ziel anlegen', exact: true })
  await form.getByRole('textbox', { name: 'Name', exact: true }).fill('GPS Pool Test')
  await form.getByRole('spinbutton', { name: 'Breitengrad (lat)', exact: true }).fill('46.056')
  await form.getByRole('spinbutton', { name: 'Längengrad (lon)', exact: true }).fill('14.505')
  await form.getByRole('button', { name: 'Ziel speichern', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'GPS Pool Test', exact: true })).toBeVisible()
  const search = page.getByRole('searchbox', { name: 'Ziele durchsuchen', exact: true })
  const category = page.getByRole('combobox', { name: 'Kategorie filtern', exact: true })
  await search.fill('Stari')
  await category.selectOption('fuel')
  await page.getByRole('button', { name: 'Tour-Wächter (GPS)', exact: true }).click()
  await page.evaluate(() => window.guardianMock.fix(46.056, 14.505))
  const guardian = page.getByRole('region', { name: 'Tour-Wächter-Status', exact: true })
  await expect(guardian).toContainText('0 km bis GPS Pool Test · noch keiner Etappe zugeordnet')
  await guardian.getByRole('button', { name: 'Zur passenden Etappe / Ziel springen', exact: true }).click()
  await expect(search).toHaveValue('')
  await expect(category).toHaveValue('all')
  await expect(page.locator('.point-card').filter({ has: page.getByRole('heading', { name: 'GPS Pool Test', exact: true }) })).toBeFocused()
  await guardian.getByRole('button', { name: 'GPS ausschalten', exact: true }).click()
})
