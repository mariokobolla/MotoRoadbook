import { useEffect, useState } from 'react'
import { createAutoSaver, type AutoSaveState } from '../lib/autoSave'

export function useAutoSavedValue<T>(persisted: T, persist: (value: T, expected: T) => Promise<T>) {
  const [value, setValue] = useState(persisted)
  const [state, setState] = useState<AutoSaveState>({ status: 'idle', error: '' })
  const [received, setReceived] = useState(persisted)
  const [controller] = useState(() => {
    let expected = persisted, source = persisted, save = persist, mounted = false
    const saver = createAutoSaver<T>(async (next) => {
      const result = await save(next, expected)
      expected = result
      if (mounted) setValue((current) => JSON.stringify(current) === JSON.stringify(next) ? result : current)
    }, (next) => { if (mounted) setState(next) }, () => {
      expected = source
      if (mounted) setValue(source)
    })
    return {
      ...saver,
      configure(next: T, persist: (value: T, expected: T) => Promise<T>) {
        const changed = JSON.stringify(source) !== JSON.stringify(next)
        source = next; save = persist
        if (changed && !saver.hasPending()) expected = next
      },
      mount() { mounted = true },
      unmount() { mounted = false; void saver.flush().catch(() => { /* The global registry retains failed drafts. */ }) },
    }
  })
  if (JSON.stringify(received) !== JSON.stringify(persisted)) {
    setReceived(persisted)
    if (!controller.hasPending()) setValue(persisted)
  }
  useEffect(() => { controller.configure(persisted, persist) }, [controller, persisted, persist])
  useEffect(() => {
    controller.mount()
    return () => controller.unmount()
  }, [controller])
  function change(next: T) { setValue(next); controller.schedule(next) }
  return { value, change, state, flush: controller.flush, discard: controller.discard, dirty: state.status === 'pending' || state.status === 'saving' || state.status === 'error' }
}
