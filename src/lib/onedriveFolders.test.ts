import { describe, expect, it } from 'vitest'
import { buildPowerShellFolderCommand, getFolderStructure, sanitizeFolderName } from './onedriveFolders'
import { buildSharePreviewHtml } from './sharePreview'
import { seedAccommodations, seedRoutepoints, seedStages, seedTrip } from '../db/seed'
import type { Accommodation, Routepoint, Stage, Trip } from '../types/tour'

describe('OneDrive archive folders', () => {
  it('cleans unsafe, blank, trailing-dot, and reserved Windows folder names', () => {
    expect(sanitizeFolderName(' Balkan: 2027/Final. ')).toBe('Balkan- 2027-Final')
    expect(sanitizeFolderName('CON')).toBe('reise-CON')
    expect(sanitizeFolderName('   ')).toBe('Reise')
    expect(getFolderStructure('Balkan / 2027').trip).toBe('Balkan - 2027')
    expect(buildPowerShellFolderCommand("Sandy's Tour")).toContain("'Sandy''s Tour'")
  })
})

describe('standalone companion preview', () => {
  it('escapes user content and omits booking numbers by default', () => {
    const trip: Trip = {
      ...seedTrip, name: '<img src=x onerror=alert(1)> Balkan', version: 3, commitMessage: 'API_KEY=private-token',
      researchNotes: [{ id: 'research', title: '<script>research</script>', tag: 'route', content: 'Buchungsnummer BOOKING-SECRET-9281', sourceUrl: 'https://example.test/?token=research-secret&source=public', createdAt: '', updatedAt: '' }],
    }
    const stage: Stage = { ...seedStages[0]!, startAccommodationId: 'private-stay', endAccommodationId: 'private-stay', routepointIds: ['unsafe-point'] }
    const stay: Accommodation = { ...seedAccommodations[0]!, id: 'private-stay', bookingNumber: 'BOOKING-SECRET-9281', name: '<script>alert(2)</script>', lat: 43.3, lon: 17.8 }
    const point: Routepoint = { ...seedRoutepoints[0]!, id: 'unsafe-point', name: '<svg onload=alert(3)>', description: 'Aussicht & Buchung BOOKING-SECRET-9281; api_key=some-private-value', lat: 43.4, lon: 17.9, roadSurface: 'gravel' }
    const html = buildSharePreviewHtml(trip, [stage], [point], [stay], [])
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(html).toContain('&lt;svg onload=alert(3)&gt;')
    expect(html).not.toContain('<img src=x')
    expect(html).not.toContain('<svg onload=')
    expect(html).not.toContain('BOOKING-SECRET-9281')
    expect(html).not.toContain('private-token')
    expect(html).not.toContain('some-private-value')
    expect(html).not.toContain('research-secret')
    expect(html).toContain('&lt;script&gt;research&lt;/script&gt;')
    expect(html).toContain('Du bleibst der Master (Single Point of Truth)')
    expect(html).toContain('Schotter')
  })
})
