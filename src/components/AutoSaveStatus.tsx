import type { AutoSaveState } from '../lib/autoSave'

export function AutoSaveStatus({ state, onRetry, onDiscard }: { state: AutoSaveState; onRetry: () => void; onDiscard: () => void }) {
  return <div className="feedback" role="status">{state.status === 'saved' ? 'Automatisch lokal gespeichert' : state.status === 'pending' ? 'Änderungen werden gleich lokal gespeichert …' : state.status === 'saving' ? 'Wird lokal gespeichert …' : state.status === 'error' ? <><span>Auto-Save fehlgeschlagen: {state.error} Deine Eingabe bleibt erhalten.</span><div className="point-actions"><button type="button" className="button secondary small" onClick={onRetry}>Speichern erneut versuchen</button><button type="button" className="button secondary small" onClick={onDiscard}>Ungespeicherte Eingabe verwerfen & gespeicherten Stand laden</button></div></> : 'Auto-Save nach 800 ms Eingabepause · nur auf diesem Gerät'}</div>
}
