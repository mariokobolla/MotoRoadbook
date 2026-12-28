import { afterEach, describe, expect, it, vi } from 'vitest'
import { generateGeminiCountryCheck, generateGeminiCover, generateGeminiEmergency, generateGeminiHelp, generateGeminiIdeas, generateGeminiRegulations, generateGeminiStory } from './gemini'
import { emergencyPackageFixture } from '../test/weatherFixtures'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('optional Gemini generation', () => {
  it('uses explicit Google Search grounding without incompatible JSON output constraints', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ candidates: [{
      finishReason: 'STOP', content: { parts: [{ text: 'Aktuelle Quellen prüfen.' }] },
      groundingMetadata: { groundingChunks: [{ web: { uri: 'https://www.adac.de/', title: 'ADAC' } }] },
    }] })))
    vi.stubGlobal('fetch', fetch)
    expect(await generateGeminiRegulations('Nur dieser Länder-Prompt', 'test-placeholder')).toMatchObject({ text: 'Aktuelle Quellen prüfen.', sources: [{ title: 'ADAC' }] })
    const body = JSON.parse(fetch.mock.calls[0]![1].body)
    expect(body.tools).toEqual([{ google_search: {} }])
    expect(body.contents[0].parts[0].text).toBe('Nur dieser Länder-Prompt')
    expect(body.generationConfig).not.toHaveProperty('responseMimeType')
    expect(body.generationConfig).not.toHaveProperty('responseSchema')
  })
  it('uses a grounded text-first call followed by separate schema JSON and keeps only verified source URLs', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-02T12:00:00.000Z'))
    const structured = {
      format: 'motoroadbook-country-check', checkedAt: '2026-06-02T12:00:00.000Z',
      tollMotorcycle: 'Motorradklasse prüfen.', tollCostEstimate: 'Kosten je nach Route.',
      entryAndDocuments: 'Ausweis mitführen.', insuranceAndAdac: 'Deckung bestätigen.',
      creditCardAndCash: 'Zweite Karte mitnehmen.', roamingAndMobile: 'Tarif prüfen.',
      notes: 'Keine verbindliche Beratung.', sources: [{ title: 'Gemini erfunden', url: 'https://fake.example/' }],
    }
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{
        finishReason: 'STOP', content: { parts: [{ text: 'Erste Recherche mit Quellen.' }] },
        groundingMetadata: { groundingChunks: [{ web: { uri: 'https://www.adac.de/', title: 'ADAC' } }] },
      }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(structured) }] } }] })))
    vi.stubGlobal('fetch', fetch)
    const result = await generateGeminiCountryCheck('Nur Länder-Prompt', 'Frankreich', 'test-placeholder')
    expect(result).toMatchObject({ format: 'motoroadbook-country-check', checkedAt: '2026-06-02T12:00:00.000Z', sources: [{ title: 'ADAC', url: 'https://www.adac.de/' }] })
    expect(fetch).toHaveBeenCalledTimes(2)
    const first = JSON.parse(fetch.mock.calls[0]![1].body), second = JSON.parse(fetch.mock.calls[1]![1].body)
    expect(first.tools).toEqual([{ google_search: {} }])
    expect(first.contents[0].parts[0].text).toBe('Nur Länder-Prompt')
    expect(first.generationConfig).not.toHaveProperty('responseMimeType')
    expect(second).not.toHaveProperty('tools')
    expect(second.generationConfig.responseMimeType).toBe('application/json')
    expect(second.generationConfig.responseSchema.properties.sources.type).toBe('ARRAY')
    expect(second.contents[0].parts[0].text).toContain('Erste Recherche mit Quellen.')
    expect(second.contents[0].parts[0].text).toContain('https://www.adac.de/')
  })
  it('does not make the structure call when the initial web search has no grounded sources', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ candidates: [{
      finishReason: 'STOP', content: { parts: [{ text: 'Unbelegte Antwort.' }] }, groundingMetadata: { groundingChunks: [] },
    }] })))
    vi.stubGlobal('fetch', fetch)
    await expect(generateGeminiCountryCheck('Länder-Prompt', 'Frankreich', 'test-placeholder')).rejects.toThrow(/Webquellen/)
    expect(fetch).toHaveBeenCalledOnce()
  })
  it('validates help answers and does not fall back to empty success-shaped responses', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"answer":"Backup manuell übertragen."}' }] } }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"answer":""}' }] } }] })))
    vi.stubGlobal('fetch', fetch)
    expect(await generateGeminiHelp('Nur FAQ und Frage', 'test-placeholder')).toBe('Backup manuell übertragen.')
    await expect(generateGeminiHelp('Test', 'test-placeholder')).rejects.toThrow(/Hilfe-Antwort/)
  })
  it('validates emergency packages from the shared transport and never imports model output', async () => {
    const fixture = emergencyPackageFixture()
    const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(fixture) }] } }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"format":"motoroadbook"}' }] } }] })))
    vi.stubGlobal('fetch', fetch)
    expect(await generateGeminiEmergency('Nur dieser Notfall-Prompt', 'test-placeholder')).toEqual(fixture)
    const body = JSON.parse(fetch.mock.calls[0]![1].body)
    expect(body.contents[0].parts[0].text).toBe('Nur dieser Notfall-Prompt')
    expect(body.generationConfig.responseSchema.properties.stages.type).toBe('ARRAY')
    await expect(generateGeminiEmergency('Test', 'test-placeholder')).rejects.toThrow(/Notfallpaket/)
  })
  it('requests a 1K Nano Banana image in the selected ratio and decodes inline image bytes', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ inlineData: { mimeType: 'image/png', data: btoa('image-bytes') } }] } }],
    })))
    vi.stubGlobal('fetch', fetchMock)
    const blob = await generateGeminiCover('Nur dieser Bild-Prompt', 'test-placeholder', '16:9')
    expect(blob.type).toBe('image/png')
    expect(await blob.text()).toBe('image-bytes')
    const [url, options] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-2.1:generateContent')
    expect(options.headers['x-goog-api-key']).toBe('test-placeholder')
    expect(JSON.parse(options.body)).toEqual({
      contents: [{ role: 'user', parts: [{ text: 'Nur dieser Bild-Prompt' }] }],
      generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '16:9', imageSize: '1K' } },
    })
  })
  it('rejects missing image output and surfaces unavailable model and billing errors without retrying paid calls', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Kein Bild' }] } }] })))
      .mockResolvedValueOnce(new Response('', { status: 404 })).mockResolvedValueOnce(new Response('', { status: 403 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(generateGeminiCover('Bild', 'placeholder', '1:1')).rejects.toThrow(/kein Bild/)
    await expect(generateGeminiCover('Bild', 'placeholder', '1:1')).rejects.toThrow(/Modell/)
    await expect(generateGeminiCover('Bild', 'placeholder', '1:1')).rejects.toThrow(/Billing/)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
  it('sends only an explicit request and validates the structured title/text response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ title: 'Kurven und Kaffee', text: 'Ein kurzer Testartikel.' }) }] } }],
    })))
    vi.stubGlobal('fetch', fetchMock)
    expect(await generateGeminiStory('Nur dieser Prompt', 'test-placeholder')).toEqual({ title: 'Kurven und Kaffee', text: 'Ein kurzer Testartikel.' })
    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, options] = fetchMock.mock.calls[0]!
    expect(url).not.toContain('test-placeholder')
    expect(options.headers['x-goog-api-key']).toBe('test-placeholder')
    expect(JSON.parse(options.body).contents[0].parts[0].text).toBe('Nur dieser Prompt')
    expect(options.cache).toBe('no-store')
  })

  it('reports API errors and rejects incomplete or malformed output', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 429 })))
    await expect(generateGeminiStory('Test', 'test-placeholder')).rejects.toThrow('Kontingent')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"title":"Kurz"}' }] } }],
    }))))
    await expect(generateGeminiStory('Test', 'test-placeholder')).rejects.toThrow('keinen vollständigen Text')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"title":"Ohne Text"}' }] } }],
    }))))
    await expect(generateGeminiStory('Test', 'test-placeholder')).rejects.toThrow('keinen gültigen Titel und Text')
  })

  it('structures only supplied ideas and rejects invalid model coordinates before offering an import', async () => {
    const idea = { name: 'Mostar', category: 'sight', lat: 43.3, lon: 17.8, stayMinutes: 30, description: 'Alte Brücke' }
    const response = (lat: number) => new Response(JSON.stringify({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ thought: true, text: 'Kein Ergebnistext' }, { text: JSON.stringify([{ ...idea, lat }]) }] } }],
    }))
    const fetchMock = vi.fn().mockResolvedValueOnce(response(43.3)).mockResolvedValueOnce(response(999))
    vi.stubGlobal('fetch', fetchMock)
    expect(await generateGeminiIdeas('Mostar besuchen.', 'test-placeholder')).toEqual([idea])
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body)
    expect(body.contents[0].parts[0].text).toContain('Meine gesammelten Ideen:\nMostar besuchen.')
    expect(body.generationConfig.responseSchema.type).toBe('ARRAY')
    await expect(generateGeminiIdeas('Mostar besuchen.', 'test-placeholder')).rejects.toThrow(/GPS/)
    await expect(generateGeminiIdeas('', 'test-placeholder')).rejects.toThrow(/Freitext/)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
