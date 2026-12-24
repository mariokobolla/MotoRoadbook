import { useEffect, useRef, useState } from 'react'
import { Square, Volume2 } from 'lucide-react'

let activeUtterance: SpeechSynthesisUtterance | null = null
const stopEvent = 'motoroadbook:speech-stop'

export function SpeakButton({ text, label }: { text: string; label: string }) {
  const [speaking, setSpeaking] = useState(false), [message, setMessage] = useState('')
  const utterance = useRef<SpeechSynthesisUtterance | null>(null)
  useEffect(() => {
    if ('speechSynthesis' in window) window.speechSynthesis.getVoices()
    const stop = () => { utterance.current = null; setSpeaking(false) }
    window.addEventListener(stopEvent, stop)
    return () => {
      window.removeEventListener(stopEvent, stop)
      if (utterance.current && activeUtterance === utterance.current) {
        activeUtterance = null
        window.speechSynthesis.cancel()
      }
    }
  }, [])
  function toggle() {
    setMessage('')
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
      setMessage('Dieser Browser unterstützt kein Vorlesen. Bitte eine unterstützte Browser-/Systemstimme verwenden.')
      return
    }
    const engine = window.speechSynthesis
    if (speaking) {
      activeUtterance = null; engine.cancel(); window.dispatchEvent(new Event(stopEvent))
      return
    }
    const voices = engine.getVoices().filter((voice) => voice.localService && /^de(?:-|$)/i.test(voice.lang))
    const voice = voices.find((voice) => voice.lang.toLowerCase() === 'de-de') ?? voices[0]
    if (!voice) {
      setMessage('Keine lokale deutsche Stimme verfügbar. Bitte eine deutsche Offline-Stimme in den Geräte-Einstellungen herunterladen und danach erneut versuchen. Es wird keine Online-Stimme verwendet.')
      return
    }
    engine.cancel(); window.dispatchEvent(new Event(stopEvent))
    const next = new SpeechSynthesisUtterance(text)
    next.lang = 'de-DE'; next.voice = voice
    next.onend = () => { if (utterance.current === next) { utterance.current = null; activeUtterance = null; setSpeaking(false) } }
    next.onerror = (event) => {
      if (utterance.current !== next) return
      utterance.current = null; activeUtterance = null; setSpeaking(false)
      if (event.error !== 'canceled' && event.error !== 'interrupted') setMessage(`Vorlesen fehlgeschlagen: ${event.error}. Bitte die lokale Systemstimme prüfen.`)
    }
    utterance.current = next; activeUtterance = next; setSpeaking(true)
    try { engine.speak(next) } catch (error) {
      utterance.current = null; activeUtterance = null; setSpeaking(false)
      setMessage(`Vorlesen fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return <span className="speak-control"><button type="button" className="button secondary small speak-button" disabled={!text.trim()} aria-pressed={speaking} aria-label={`${speaking ? 'Vorlesen stoppen' : 'Vorlesen'}: ${label}`} onClick={toggle}>{speaking ? <Square size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}{speaking ? 'Stopp' : 'Vorlesen'}</button>{message && <span className="feedback" role="status">{message}</span>}</span>
}
