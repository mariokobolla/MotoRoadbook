import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function Dialog({ title, children, onClose, busy = false, wide = false }: {
  title: string; children: ReactNode; onClose: () => void; busy?: boolean; wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const heading = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={ref} className={`app-dialog ${wide ? 'wide' : ''}`} aria-labelledby={heading} onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}>
    <div className="dialog-heading"><h2 id={heading}>{title}</h2><button className="icon-button" disabled={busy} onClick={onClose} aria-label="Dialog schließen" type="button"><X size={20} /></button></div>
    {children}
  </dialog>
}

export function ConfirmDialog({ title, children, onConfirm, onClose, confirmLabel = 'Endgültig löschen' }: {
  title: string; children: ReactNode; onConfirm: () => Promise<void>; onClose: () => void; confirmLabel?: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function confirm() {
    setBusy(true)
    setError('')
    try { await onConfirm() } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)) } finally { setBusy(false) }
  }
  return <Dialog title={title} onClose={onClose} busy={busy}><div className="dialog-copy">{children}</div>{error && <p className="notice error" role="alert">{error}</p>}<div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={onClose}>Abbrechen</button><button className="button danger" disabled={busy} onClick={() => { void confirm() }}>{busy ? 'Speichert …' : confirmLabel}</button></div></Dialog>
}
