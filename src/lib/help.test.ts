import { describe, expect, it } from 'vitest'
import { buildHelpContext } from './help'

describe('offline Help context', () => {
  it('includes practical documented workflows and a clearly separated question, not private app state', () => {
    const prompt = buildHelpContext('  Wie übertrage ich meine Reise?  ')
    for (const phrase of ['OneDrive', 'Zumo', 'Perlenkette', 'iPhone', 'Tour-Wächter', 'Recherche-Notizen', 'Notiz-Regionen', '800 ms', 'zehn', 'ersetzt', 'keinen automatischen']) {
      expect(prompt.toLowerCase()).toContain(phrase.toLowerCase())
    }
    expect(prompt).toContain('FRAGE ZUR BEDIENUNG: "Wie übertrage ich meine Reise?"')
    expect(prompt).not.toContain('Balkan Test-Tour')
    expect(prompt).not.toContain('AIza')
    expect(() => buildHelpContext('  ')).toThrow(/Frage/)
  })
})
