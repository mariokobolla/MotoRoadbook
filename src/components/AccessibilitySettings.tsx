import { useEffect, useState } from 'react'
import { Accessibility } from 'lucide-react'
import { Dialog } from './Dialog'

type DisplaySettings = { fontSize: 'normal' | 'large' | 'xlarge'; highContrast: boolean }
const storageKey = 'motoroadbook.display'
const sizes = { normal: '16px', large: '18px', xlarge: '20px' }
function readSettings(): { value: DisplaySettings; error: string } {
  const defaults: DisplaySettings = { fontSize: 'normal', highContrast: false }
  try {
    const stored = localStorage.getItem(storageKey)
    if (!stored) return { value: defaults, error: '' }
    const value: unknown = JSON.parse(stored)
    if (typeof value !== 'object' || value === null || !('fontSize' in value) || (value.fontSize !== 'normal' && value.fontSize !== 'large' && value.fontSize !== 'xlarge') || !('highContrast' in value) || typeof value.highContrast !== 'boolean') throw new Error('Ungültige Anzeige-Einstellungen.')
    return { value: { fontSize: value.fontSize, highContrast: value.highContrast }, error: '' }
  } catch (error) { return { value: defaults, error: `Anzeige-Einstellungen nicht lesbar: ${error instanceof Error ? error.message : String(error)} Standardgröße aktiv; bitte erneut auswählen.` } }
}

export function AccessibilitySettings() {
  const [stored, setStored] = useState(readSettings), [open, setOpen] = useState(false)
  useEffect(() => {
    document.documentElement.style.fontSize = sizes[stored.value.fontSize]
    document.documentElement.dataset.fontSize = stored.value.fontSize
    document.documentElement.dataset.highContrast = String(stored.value.highContrast)
  }, [stored.value])
  function change(value: DisplaySettings) {
    try { localStorage.setItem(storageKey, JSON.stringify(value)); setStored({ value, error: '' }) } catch (error) {
      setStored({ value, error: `Anzeige gilt nur bis zum Schließen: Speichern fehlgeschlagen. ${error instanceof Error ? error.message : String(error)}` })
    }
  }
  return <><button className="icon-button" aria-label="Anzeige & Barrierefreiheit" aria-haspopup="dialog" title="Schriftgröße & Kontrast" onClick={() => setOpen(true)}><Accessibility size={21} /></button>
    {open && <Dialog title="Anzeige & Barrierefreiheit" onClose={() => setOpen(false)}><div className="story-fields">
      <label className="story-field">Schriftgröße<select value={stored.value.fontSize} onChange={(event) => {
        const fontSize = event.target.value
        if (fontSize === 'normal' || fontSize === 'large' || fontSize === 'xlarge') change({ ...stored.value, fontSize })
      }}><option value="normal">Normal (16 px)</option><option value="large">Groß (18 px)</option><option value="xlarge">Extra groß (20 px)</option></select></label>
      <label className="story-consent"><input type="checkbox" checked={stored.value.highContrast} onChange={(event) => change({ ...stored.value, highContrast: event.target.checked })} /><span>Hoher Kontrast für Sonne draußen</span></label>
      <p className="page-hint">Änderungen gelten sofort für die gesamte App und bleiben auf diesem Gerät gespeichert. Vorlesen nutzt ausschließlich installierte lokale deutsche Systemstimmen. Gegebenenfalls eine Stimme in den Geräte-Einstellungen herunterladen.</p>
    </div></Dialog>}{stored.error && <p className="display-error" role="alert">{stored.error}</p>}</>
}
