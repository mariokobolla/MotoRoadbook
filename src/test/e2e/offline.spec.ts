import { expect, test } from '@playwright/test'

test('opens, edits, searches and exports the roadbook after an offline restart', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Balkan Test-Tour', exact: true })).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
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
  expect(backup.data.countryInfos).toHaveLength(3)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
