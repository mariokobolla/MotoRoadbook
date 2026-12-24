export interface UndoStep { label: string; undo: () => Promise<void> }
export class UndoHistory {
  private steps: UndoStep[] = []
  private listeners = new Set<() => void>()
  private queue: Promise<unknown> = Promise.resolve()
  private state = { label: '', count: 0, busy: false }
  readonly subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  readonly getSnapshot = () => this.state
  private publish(busy = this.state.busy) {
    this.state = { label: this.steps.at(-1)?.label ?? '', count: this.steps.length, busy }
    this.listeners.forEach((listener) => listener())
  }
  run<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation)
    this.queue = result.then(() => undefined, () => undefined)
    return result
  }
  push(step: UndoStep) {
    this.steps = [...this.steps, step].slice(-10)
    this.publish()
  }
  clear() { this.steps = []; this.publish() }
  undo() {
    return this.run(async () => {
      const step = this.steps.at(-1)
      if (!step) throw new Error('Kein Schritt zum Rückgängigmachen vorhanden.')
      this.publish(true)
      try {
        await step.undo()
        this.steps.pop()
      } finally { this.publish(false) }
    })
  }
}
