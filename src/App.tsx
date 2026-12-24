import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useRegisterSW } from 'virtual:pwa-register/react'
import {
  ArrowDownToLine, ArrowUpRight, BookOpen, Check, ChevronDown, Compass,
  Globe2, HardDrive, MapPin, Moon, Mountain, Route, Scissors, Sparkles, Sun, Wifi, WifiOff, X,
  type LucideIcon,
} from 'lucide-react'
import { db } from './db/database'
import { BackupView, CountryInfos, Overview, RoutepointPool, StagePlanner } from './components/TravelViews'
import { PolarstepsStory } from './components/PolarstepsStory'
import { COUNTRY_REFERENCE_SCOPE } from './db/countries'
import { useOnlineStatus } from './hooks/useOnlineStatus'
import { PearlChain } from './components/PearlChain'

type View = 'overview' | 'stages' | 'points' | 'chain' | 'countries' | 'story' | 'backup'
const navigation: { id: View; label: string; mobile: string; icon: LucideIcon; title: string; subtitle: string }[] = [
  { id: 'overview', label: 'Reise-Übersicht', mobile: 'Reise', icon: Compass, title: 'Dein nächstes Abenteuer.', subtitle: 'Alles an einem Ort. Und überall dabei.' },
  { id: 'stages', label: 'Etappen-Planer', mobile: 'Etappen', icon: Route, title: 'Der Weg ist das Erlebnis.', subtitle: 'Deine Tagesetappen, Stopps und kleinen Umwege.' },
  { id: 'points', label: 'Ziele-Pool', mobile: 'Ziele', icon: MapPin, title: 'Orte, die bleiben.', subtitle: 'Sammle Vorfreude. Deine Lieblingsorte fahren mit.' },
  { id: 'chain', label: 'Perlenkette', mobile: 'Perlenkette', icon: Scissors, title: 'Deine Ziele. Dein roter Faden.', subtitle: 'Geografisch ordnen, in Tage schneiden und als Etappen übernehmen.' },
  { id: 'countries', label: 'Länder- & Reiseinfos', mobile: 'Länder', icon: Globe2, title: 'Gut vorbereitet losfahren.', subtitle: 'Was du jenseits der nächsten Grenze wissen solltest.' },
  { id: 'story', label: 'Polarsteps-Story', mobile: 'Story', icon: Sparkles, title: 'Kurven werden Geschichten.', subtitle: 'Dein Magazintext. Dein Fotobuch. Deine Erinnerungen.' },
  { id: 'backup', label: 'Export / Backup', mobile: 'Backup', icon: ArrowDownToLine, title: 'Dein Roadbook. Deine Daten.', subtitle: 'Ein gutes Gefühl – auch wenn das Netz aufhört.' },
]

export default function App() {
  const [view, setView] = useState<View>('overview')
  const [tripId, setTripId] = useState('')
  const [selectedStageId, setSelectedStageId] = useState('')
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  const online = useOnlineStatus()
  const [swError, setSwError] = useState('')
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      setSwError(`Offline-Installation fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}. Bitte die App online neu laden.`)
    },
  })
  const data = useLiveQuery(async () => db.transaction('r', db.tables, async () => {
    const trips = await db.trips.orderBy('startDate').toArray()
    const trip = trips.find((item) => item.id === tripId) ?? trips[0]
    if (!trip) return { trips, trip, stages: [], points: [], countries: [], references: [], accommodations: [] }
    const [stages, points, countries, accommodations, references] = await Promise.all([
      db.stages.where('tripId').equals(trip.id).sortBy('dayNumber'),
      db.routepoints.where('tripId').equals(trip.id).toArray(),
      db.countryInfos.where('tripId').equals(trip.id).toArray(),
      db.accommodations.where('tripId').equals(trip.id).toArray(),
      db.countryInfos.where('tripId').equals(COUNTRY_REFERENCE_SCOPE).toArray(),
    ])
    return { trips, trip, stages, points, countries, accommodations, references }
  }), [tripId])

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])
  const active = navigation.find((item) => item.id === view)!
  useEffect(() => { document.title = `${active.label} · MotoRoadbook` }, [active.label])
  function navigate(next: View) {
    setView(next)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  function openPlan(id?: string) {
    if (id) setSelectedStageId(id)
    navigate('stages')
  }
  if (!data) return <div className="startup"><Mountain size={38} /><h1>Dein Roadbook wird geöffnet …</h1><p>Die Reise liegt direkt auf deinem Gerät.</p></div>
  const { trips, trip, stages, points, countries, accommodations, references } = data
  const statusText = !online ? 'Offline unterwegs' : offlineReady ? 'Offline bereit' : 'Lokal gespeichert'

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <a className="brand" href="#main" aria-label="MotoRoadbook – zum Inhalt"><span className="brand-icon"><Mountain size={24} strokeWidth={1.7} /></span><span>Moto<span className="brand-light">Roadbook</span><small>FÜR DEINEN EIGENEN WEG</small></span></a>
        <div className="sidebar-section-label">DEINE REISEWERKSTATT</div>
        <nav className="desktop-nav" aria-label="Hauptnavigation">{navigation.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => navigate(id)} className={view === id ? 'active' : ''} aria-current={view === id ? 'page' : undefined}><Icon size={19} strokeWidth={1.8} aria-hidden="true" />{label}{view === id && <span className="nav-active-dot" />}</button>)}</nav>
        <div className="sidebar-bottom">
          <div className="local-card"><span className="local-icon"><HardDrive size={19} aria-hidden="true" /></span><strong>Abenteuer ohne Empfang.</strong><p>Deine Pläne bleiben bei dir.<br />Ohne Konto. Ohne Cloud.</p><span className="local-check"><Check size={13} aria-hidden="true" />Auf diesem Gerät gespeichert</span></div>
          <div className="sidebar-footer"><span>MotoRoadbook <span className="version">v0.1</span></span><button className="icon-button" onClick={() => setDark(!dark)} aria-label={dark ? 'Helles Design aktivieren' : 'Dunkles Design aktivieren'}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button></div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb"><BookOpen size={16} aria-hidden="true" /><span>Meine Reisen</span><span className="breadcrumb-slash">/</span><strong>{trip?.region ?? 'MotoRoadbook'}</strong></div>
          <div className="topbar-right"><span className={`connection-status ${!online ? 'offline' : ''}`}>{online ? <Wifi size={15} aria-hidden="true" /> : <WifiOff size={15} aria-hidden="true" />}{statusText}</span><span className="topbar-divider" /><span className="private-label"><span />Nur für dich</span><button className="icon-button mobile-theme" onClick={() => setDark(!dark)} aria-label={dark ? 'Helles Design aktivieren' : 'Dunkles Design aktivieren'}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button></div>
        </header>
        <main id="main" className="main-content">
          <div className="page-heading"><div><span className="eyebrow">DEIN PERSÖNLICHES MOTO ROADBOOK</span><h1>{active.title}</h1><p>{active.subtitle}</p></div>{trips.length > 0 && <label className="trip-picker"><span className="sr-only">Aktive Reise</span><Mountain size={17} aria-hidden="true" /><select value={trip?.id ?? ''} onChange={(event) => { setTripId(event.target.value); setSelectedStageId('') }}>{trips.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select><ChevronDown size={14} aria-hidden="true" /></label>}</div>
          {swError && <div className="notice error" role="alert">{swError}</div>}
          {(offlineReady || needRefresh) && <div className="pwa-banner" role="status"><span><Check size={17} aria-hidden="true" />{needRefresh ? 'Eine neue App-Version ist verfügbar.' : 'Bereit für Funklöcher. Deine App ist jetzt offline verfügbar.'}</span>{needRefresh && <button className="text-button" onClick={() => { void updateServiceWorker(true).catch((error: unknown) => setSwError(`Update fehlgeschlagen: ${String(error)}`)) }}>Jetzt aktualisieren<ArrowUpRight size={15} aria-hidden="true" /></button>}<button className="icon-button" aria-label="Hinweis schließen" onClick={() => { setOfflineReady(false); setNeedRefresh(false) }}><X size={16} /></button></div>}
          {view === 'backup' ? <BackupView /> : !trip ? <div className="panel empty-state"><Mountain size={32} /><h2>Noch keine Reise vorhanden</h2><p>In dieser Datenbank gibt es aktuell keine gespeicherten Reisen.</p></div> : <>
            {view === 'overview' && <Overview trip={trip} stages={stages} points={points} countries={countries} onPlan={openPlan} />}
            {view === 'stages' && <StagePlanner key={trip.id} trip={trip} stages={stages} points={points} accommodations={accommodations} selectedId={selectedStageId} onSelect={setSelectedStageId} onStory={(id) => { setSelectedStageId(id); navigate('story') }} />}
            {view === 'points' && <RoutepointPool key={trip.id} tripId={trip.id} points={points} stages={stages} />}
            {view === 'chain' && <PearlChain key={trip.id} trip={trip} points={points} stages={stages} onPlan={openPlan} />}
            {view === 'countries' && <CountryInfos countries={countries} references={references} />}
            {view === 'story' && <PolarstepsStory stages={stages} points={points} accommodations={accommodations} selectedId={selectedStageId} onSelect={setSelectedStageId} online={online} />}
          </>}
          <footer className="main-footer"><span><Mountain size={14} aria-hidden="true" />Mit Vorfreude geplant. Für unterwegs gemacht.</span><span>Dein Weg beginnt hier.</span></footer>
        </main>
      </div>
      <nav className="mobile-nav" aria-label="Mobile Hauptnavigation">{navigation.map(({ id, mobile, icon: Icon }) => <button key={id} onClick={() => navigate(id)} className={view === id ? 'active' : ''} aria-current={view === id ? 'page' : undefined}><Icon size={21} strokeWidth={1.8} aria-hidden="true" /><span>{mobile}</span></button>)}</nav>
    </div>
  )
}
