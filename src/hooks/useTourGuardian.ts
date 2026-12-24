import { useEffect, useRef, useState } from 'react'
import { validCoordinates } from '../lib/geo'
import type { GuardianPosition } from '../lib/tourGuardian'

export function useTourGuardian() {
  const [active, setActive] = useState(false), [fix, setFix] = useState<GuardianPosition | null>(null), [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const watch = useRef<number | null>(null), generation = useRef(0), enabled = useRef(false)
  function stop() {
    generation.current++; enabled.current = false
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current)
    watch.current = null
    setActive(false); setFix(null)
  }
  useEffect(() => () => {
    generation.current++; enabled.current = false
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current)
  }, [])
  useEffect(() => {
    if (!active) return
    const update = () => setNow(Date.now())
    const timer = window.setInterval(update, 5000)
    document.addEventListener('visibilitychange', update)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', update) }
  }, [active])
  function toggle() {
    if (enabled.current) { stop(); setError(''); return }
    if (!window.isSecureContext || !navigator.geolocation) { setError('Browser-Standort ist nicht verfügbar. HTTPS (oder localhost), Browser-Unterstützung und Standortfreigabe prüfen.'); return }
    const current = ++generation.current
    enabled.current = true; setActive(true); setError(''); setFix(null)
    try {
      const id = navigator.geolocation.watchPosition((position) => {
        if (!enabled.current || generation.current !== current) return
        const next = { lat: position.coords.latitude, lon: position.coords.longitude, accuracyMeters: position.coords.accuracy, timestamp: position.timestamp }
        if (!validCoordinates(next) || !Number.isFinite(next.accuracyMeters) || next.accuracyMeters < 0 || !Number.isFinite(next.timestamp) || next.timestamp <= 0 || next.timestamp > Date.now() + 10_000) {
          setFix(null); setError('Der Browser liefert ungültige Standortdaten. Auf einen neuen Fix warten oder GPS aus- und einschalten.')
          return
        }
        setFix(next); setNow(Date.now()); setError('')
      }, (reason) => {
        if (!enabled.current || generation.current !== current) return
        setFix(null)
        if (reason.code === 1) { stop(); setError('Standortzugriff abgelehnt. Browser-/Systemfreigabe prüfen und den Tour-Wächter erneut aktivieren.') }
        else setError(reason.code === 3 ? 'GPS-Zeitlimit: noch kein neuer Standort. Messung läuft weiter; freie Sicht zum Himmel und Standortdienste prüfen.' : 'Standort momentan nicht verfügbar. Messung läuft weiter; Standortdienste prüfen oder GPS aus- und einschalten.')
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 })
      if (enabled.current && generation.current === current) watch.current = id
      else navigator.geolocation.clearWatch(id)
    } catch (reason) { stop(); setError(`Standortmessung nicht gestartet: ${reason instanceof Error ? reason.message : String(reason)}`) }
  }
  const stale = active && fix !== null && now - fix.timestamp > 60_000
  return { active, position: active && !stale ? fix : null, lastFix: fix, stale, error, toggle }
}
