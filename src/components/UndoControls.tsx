import { useEffect, useState, useSyncExternalStore } from 'react'
import { Undo2 } from 'lucide-react'
import { db } from '../db/database'
import { getUndoHistory } from '../db/undo'
import { discardPendingAutoSaves, flushAllAutoSaves, getAutoSaveSnapshot, subscribeAutoSaves } from '../lib/autoSave'

const history = getUndoHistory(db)
export default function UndoControls() {
  const state = useSyncExternalStore(history.subscribe, history.getSnapshot)
  const saves = useSyncExternalStore(subscribeAutoSaves, getAutoSaveSnapshot)
  const label = saves.pending ? 'aktuelle Eingabe (zuerst sichern)' : state.label
  const [message, setMessage] = useState('')
  async function undo() {
    setMessage('')
    try { await flushAllAutoSaves(); await history.undo() } catch (error) { setMessage(`Rückgängig fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}`) }
  }
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      const target = event.composedPath()[0]
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) return
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'z' && (history.getSnapshot().count || getAutoSaveSnapshot().pending) && !history.getSnapshot().busy) { event.preventDefault(); void undo() }
    }
    const beforeUnload = (event: BeforeUnloadEvent) => { if (getAutoSaveSnapshot().pending) { event.preventDefault(); event.returnValue = '' } }
    const hidden = () => { if (document.visibilityState === 'hidden') void flushAllAutoSaves().catch(() => {}) }
    window.addEventListener('keydown', keydown); window.addEventListener('beforeunload', beforeUnload); document.addEventListener('visibilitychange', hidden)
    return () => { window.removeEventListener('keydown', keydown); window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('visibilitychange', hidden) }
  }, [])
  return <div className="undo-controls"><button className="button secondary" disabled={(!state.count && !saves.pending) || state.busy} aria-label={label ? `Rückgängig: ${label}` : 'Rückgängig'} title="Bis zu 10 Schritte, nur in dieser Sitzung · Strg+Z außerhalb von Textfeldern · Offene Eingaben werden zuerst gesichert" onClick={() => { void undo() }}><Undo2 size={17} aria-hidden="true" /><span>{state.busy ? 'Wird rückgängig gemacht …' : label ? `Rückgängig: ${label}` : 'Rückgängig'}</span></button>
    {(message || saves.error) && <div className="undo-feedback" role="alert">{message || `Auto-Save fehlgeschlagen: ${saves.error}. Ungespeicherte Eingaben bleiben im Sitzungsspeicher.`}<div className="point-actions">{saves.error ? <><button className="button secondary small" onClick={() => { void flushAllAutoSaves().catch(() => {}) }}>Auto-Save erneut versuchen</button><button className="button secondary small" onClick={() => { try { discardPendingAutoSaves() } catch (error) { setMessage(String(error)) } }}>Ungespeicherte Eingaben verwerfen</button></> : <button className="button secondary small" onClick={() => { history.clear(); setMessage('') }}>Undo-Verlauf verwerfen</button>}</div></div>}
  </div>
}
