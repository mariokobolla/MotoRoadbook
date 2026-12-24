import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAutoSaver, discardPendingAutoSaves, flushAllAutoSaves, getAutoSaveSnapshot, type AutoSaveState } from './autoSave'

afterEach(() => { discardPendingAutoSaves(); vi.useRealTimers() })
describe('debounced local Auto-Save', () => {
  it('coalesces edits and waits a full 800 ms after the last input', async () => {
    vi.useFakeTimers()
    const save = vi.fn().mockResolvedValue(undefined), states: AutoSaveState[] = []
    const saver = createAutoSaver<string>(save, (state) => states.push(state))
    saver.schedule('M'); await vi.advanceTimersByTimeAsync(500); saver.schedule('Motorrad')
    await vi.advanceTimersByTimeAsync(799)
    expect(save).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(save.mock.calls).toEqual([['Motorrad']])
    expect(states.at(-1)?.status).toBe('saved')
    expect(getAutoSaveSnapshot().pending).toBe(0)
  })
  it('retains the debounce for edits arriving during an in-flight write and never overlaps writes', async () => {
    vi.useFakeTimers()
    let release!: () => void
    const save = vi.fn().mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve })).mockResolvedValue(undefined)
    const saver = createAutoSaver<string>(save, () => {})
    saver.schedule('Alt'); await vi.advanceTimersByTimeAsync(800)
    saver.schedule('Neu'); await vi.advanceTimersByTimeAsync(100)
    release(); await vi.advanceTimersByTimeAsync(0)
    expect(save.mock.calls).toEqual([['Alt']])
    await vi.advanceTimersByTimeAsync(699)
    expect(save).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(save.mock.calls).toEqual([['Alt'], ['Neu']])
    expect(saver.hasPending()).toBe(false)
  })
  it('flushes immediately on navigation, including input arriving during the flushed write', async () => {
    vi.useFakeTimers()
    let release!: () => void
    const save = vi.fn().mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve })).mockResolvedValue(undefined)
    const saver = createAutoSaver<string>(save, () => {})
    saver.schedule('Erste Eingabe')
    const flushing = flushAllAutoSaves()
    saver.schedule('Letzte Eingabe')
    release(); await flushing
    expect(save.mock.calls).toEqual([['Erste Eingabe'], ['Letzte Eingabe']])
    await vi.advanceTimersByTimeAsync(800)
    expect(save).toHaveBeenCalledTimes(2)
    expect(getAutoSaveSnapshot().pending).toBe(0)
  })
  it('publishes errors, retains failed drafts after a background failure and permits retry or explicit discard', async () => {
    vi.useFakeTimers()
    const save = vi.fn().mockRejectedValueOnce(new Error('Speicher voll')).mockResolvedValue(undefined)
    const discarded = vi.fn(), states: AutoSaveState[] = []
    const saver = createAutoSaver<string>(save, (state) => states.push(state), discarded)
    saver.schedule('Nicht verlieren'); await vi.advanceTimersByTimeAsync(800)
    expect(states.at(-1)).toEqual({ status: 'error', error: 'Speicher voll' })
    expect(getAutoSaveSnapshot()).toEqual({ pending: 1, error: 'Speicher voll' })
    await flushAllAutoSaves()
    expect(save.mock.calls).toEqual([['Nicht verlieren'], ['Nicht verlieren']])
    saver.schedule('Verwerfen'); saver.discard()
    await vi.advanceTimersByTimeAsync(800)
    expect(discarded).toHaveBeenCalledOnce()
    expect(save).toHaveBeenCalledTimes(2)
    expect(states.at(-1)?.status).toBe('idle')
  })
})
