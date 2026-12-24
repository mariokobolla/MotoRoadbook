export type AutoSaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error'
export interface AutoSaveState { status: AutoSaveStatus; error: string }
type PendingSave = { flush: () => Promise<void>; discard: () => void }
const pending = new Set<PendingSave>()
const listeners = new Set<() => void>()
let globalState = { pending: 0, error: '' }
function publish() {
  globalState = { pending: pending.size, error: [...pending].map((item) => states.get(item)?.error).find(Boolean) ?? '' }
  listeners.forEach((listener) => listener())
}
const states = new WeakMap<PendingSave, AutoSaveState>()
export const subscribeAutoSaves = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const getAutoSaveSnapshot = () => globalState
export async function flushAllAutoSaves() { await Promise.all([...pending].map((item) => item.flush())) }
export function discardPendingAutoSaves() { [...pending].forEach((item) => item.discard()) }

export function createAutoSaver<T>(save: (value: T) => Promise<void>, onState: (state: AutoSaveState) => void, onDiscard: () => void = () => {}, delay = 800) {
  let timer: ReturnType<typeof setTimeout> | undefined, revision = 0, savedRevision = 0, value: T
  let running: Promise<void> | null = null
  function state(status: AutoSaveStatus, error = '') {
    const next = { status, error }
    states.set(controller, next); onState(next); publish()
  }
  function clearTimer() { if (timer !== undefined) clearTimeout(timer); timer = undefined }
  async function drain(force: boolean) {
    while (savedRevision < revision) {
      const savingRevision = revision, savingValue = value
      state('saving')
      try { await save(savingValue) } catch (error) {
        state('error', error instanceof Error ? error.message : String(error))
        throw error
      }
      savedRevision = savingRevision
      if (!force && savedRevision < revision && timer !== undefined) { state('pending'); return }
    }
    pending.delete(controller); state('saved')
  }
  const controller = {
    hasPending: () => savedRevision < revision,
    schedule(next: T) {
      value = next; revision++; pending.add(controller); clearTimer(); state('pending')
      timer = setTimeout(() => { timer = undefined; void start(false).catch(() => { /* The error remains visible and the draft stays pending. */ }) }, delay)
    },
    async flush(): Promise<void> {
      clearTimer()
      await start(true)
    },
    discard() {
      if (running) throw new Error('Während des Speicherns können Eingaben nicht verworfen werden.')
      clearTimer(); savedRevision = revision; pending.delete(controller); onDiscard(); state('idle')
    },
  }
  async function start(force: boolean): Promise<void> {
    if (running) { await running; if (savedRevision < revision && (force || timer === undefined)) await start(force); return }
    if (savedRevision === revision) return
    running = drain(force)
    try { await running } finally { running = null }
  }
  return controller
}
