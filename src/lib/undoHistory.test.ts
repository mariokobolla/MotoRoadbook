import { describe, expect, it } from 'vitest'
import { UndoHistory } from './undoHistory'

describe('session-only Undo history', () => {
  it('retains exactly the latest ten steps and restores in reverse order', async () => {
    const history = new UndoHistory(), restored: number[] = []
    for (let index = 0; index < 12; index++) history.push({ label: `Aktion ${index}`, undo: async () => { restored.push(index) } })
    expect(history.getSnapshot()).toMatchObject({ label: 'Aktion 11', count: 10 })
    for (let index = 0; index < 10; index++) await history.undo()
    expect(restored).toEqual([11, 10, 9, 8, 7, 6, 5, 4, 3, 2])
    await expect(history.undo()).rejects.toThrow(/Kein Schritt/)
  })
  it('keeps a failed step for retry and resets busy status without dropping earlier steps', async () => {
    const history = new UndoHistory()
    let failed = true
    history.push({ label: 'Behalten', undo: async () => { if (failed) throw new Error('Datenkonflikt') } })
    await expect(history.undo()).rejects.toThrow('Datenkonflikt')
    expect(history.getSnapshot()).toEqual({ count: 1, label: 'Behalten', busy: false })
    failed = false; await history.undo()
    expect(history.getSnapshot().count).toBe(0)
  })
  it('serializes Undo after the pending mutation and keeps the queue usable after failures', async () => {
    const history = new UndoHistory(), events: string[] = []
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const mutation = history.run(async () => { events.push('write'); await gate; history.push({ label: 'Neu', undo: async () => { events.push('restore') } }) })
    const undo = history.undo()
    await Promise.resolve()
    expect(events).toEqual(['write'])
    release(); await Promise.all([mutation, undo])
    expect(events).toEqual(['write', 'restore'])
    await expect(history.run(async () => { throw new Error('Fehler') })).rejects.toThrow('Fehler')
    expect(await history.run(async () => 'Weiter')).toBe('Weiter')
  })
})
