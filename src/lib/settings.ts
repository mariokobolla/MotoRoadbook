export const GEMINI_API_KEY_STORAGE = 'motoroadbook.geminiApiKey'

export function readApiKey() {
  try {
    return { key: localStorage.getItem(GEMINI_API_KEY_STORAGE) ?? '', message: '' }
  } catch {
    return { key: '', message: 'Lokale Einstellungen sind nicht lesbar. Bitte Browser-Speicherzugriff erlauben. Die Offline-Funktionen bleiben verfügbar.' }
  }
}
