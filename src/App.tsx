import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useRegisterSW } from 'virtual:pwa-register/react'
import {
  ArrowDownToLine, ArrowUpRight, BookOpen, Check, ChevronDown, ClipboardCheck, Compass,
  Globe2, HardDrive, LifeBuoy, MapPin, Moon, Mountain, Route, Scissors, Sparkles, Sun, Wifi, WifiOff, X, CircleHelp,
  StickyNote, PanelLeftClose, PanelLeftOpen, type LucideIcon,
} from 'lucide-react'
import { db } from './db/database'
import { BackupView, CountryInfos, Overview, RoutepointPool, StagePlanner } from './components/TravelViews'
import { canonicalCountryCode, completeCountryCatalog, COUNTRY_REFERENCE_SCOPE } from './db/countries'
import { useOnlineStatus } from './hooks/useOnlineStatus'
import { RoadbookPrint } from './components/RoadbookPrint'
import { AccessibilitySettings } from './components/AccessibilitySettings'
import { useTourGuardian } from './hooks/useTourGuardian'
import type { ResearchNote, Routepoint, Stage } from './types/tour'
import { flushAllAutoSaves } from './lib/autoSave'

const TourGuardianBanner = lazy(() => import('./components/TourGuardianBanner'))
const PearlChain = lazy(() => import('./components/PearlChain').then((module) => ({ default: module.PearlChain })))
const TripManager = lazy(() => import('./components/TripManager'))
const ChecklistView = lazy(() => import('./components/ChecklistView'))
const PolarstepsStory = lazy(() => import('./components/PolarstepsStory').then((module) => ({ default: module.PolarstepsStory })))
const EmergencyKit = lazy(() => import('./components/EmergencyKit'))
const UndoControls = lazy(() => import('./components/UndoControls'))
const HelpCenter = lazy(() => import('./components/HelpCenter'))
const ResearchNotesView = lazy(() => import('./components/ResearchNotesView').then((module) => ({ default: module.ResearchNotesView })))
const ResearchNoteModal = lazy(() => import('./components/ResearchNotesView').then((module) => ({ default: module.ResearchNoteModal })))
const ResearchNoteEditor = lazy(() => import('./components/ResearchNotesView').then((module) => ({ default: module.ResearchNoteEditor })))

type View = 'overview' | 'stages' | 'points' | 'chain' | 'countries' | 'story' | 'checklist' | 'emergency' | 'research' | 'backup' | 'help'
const navigation: { id: View; label: string; mobile: string; icon: LucideIcon; title: string; subtitle: string }[] = [
  { id: 'overview', label: 'Reise-Übersicht', mobile: 'Reise', icon: Compass, title: 'Dein nächstes Abenteuer.', subtitle: 'Alles an einem Ort. Und überall dabei.' },
  { id: 'stages', label: 'Etappen-Planer', mobile: 'Etappen', icon: Route, title: 'Der Weg ist das Erlebnis.', subtitle: 'Deine Tagesetappen, Stopps und kleinen Umwege.' },
  { id: 'points', label: 'Ziele-Pool', mobile: 'Ziele', icon: MapPin, title: 'Orte, die bleiben.', subtitle: 'Sammle Vorfreude. Deine Lieblingsorte fahren mit.' },
  { id: 'chain', label: 'Perlenkette', mobile: 'Perlenkette', icon: Scissors, title: 'Deine Ziele. Dein roter Faden.', subtitle: 'Geografisch ordnen, in Tage schneiden und als Etappen übernehmen.' },
  { id: 'countries', label: 'Länder- & Reiseinfos', mobile: 'Länder', icon: Globe2, title: 'Gut vorbereitet losfahren.', subtitle: 'Was du jenseits der nächsten Grenze wissen solltest.' },
  { id: 'story', label: 'Polarsteps-Story', mobile: 'Story', icon: Sparkles, title: 'Kurven werden Geschichten.', subtitle: 'Dein Magazintext. Dein Fotobuch. Deine Erinnerungen.' },
  { id: 'checklist', label: 'Packliste & Check', mobile: 'Packliste', icon: ClipboardCheck, title: 'Mit gutem Gefühl losfahren.', subtitle: 'Wochen vorher. Tage vorher. Und am Abreisetag.' },
  { id: 'emergency', label: 'Notfall-Koffer', mobile: 'Notfall', icon: LifeBuoy, title: 'Ruhe bewahren. Gut vorbereitet.', subtitle: 'Wetter vergleichen, Umplanung prüfen, wichtige Informationen griffbereit.' },
  { id: 'research', label: 'Recherche-Notizen', mobile: 'Recherche', icon: StickyNote, title: 'Erst recherchieren. Dann losfahren.', subtitle: 'Vergleiche, Routenlogik und sichtbare Regionen an einem Ort.' },
  { id: 'backup', label: 'Export / Backup', mobile: 'Backup', icon: ArrowDownToLine, title: 'Dein Roadbook. Deine Daten.', subtitle: 'Ein gutes Gefühl – auch wenn das Netz aufhört.' },
  { id: 'help', label: 'Hilfe', mobile: 'Hilfe', icon: CircleHelp, title: 'Gut erklärt. Einfach loslegen.', subtitle: 'Praktische Hilfe für Planung, Gerätewechsel und unterwegs.' },
]

const sidebarStorageKey = 'motoroadbook.sidebarCollapsed'
function readSidebarState(): { collapsed: boolean; error: string } {
  try {
    const stored = localStorage.getItem(sidebarStorageKey)
    if (stored !== null && stored !== 'true' && stored !== 'false') throw new Error('Ungültiger gespeicherter Zustand.')
    return { collapsed: stored === 'true', error: '' }
  } catch (error) {
    return { collapsed: false, error: `Menü-Einstellung nicht lesbar: ${error instanceof Error ? error.message : String(error)}` }
  }
}

export default function App() {
  const [view, setView] = useState<View>('overview')
  const [sidebarState, setSidebarState] = useState(readSidebarState)
  const [printing, setPrinting] = useState(false)
  const [tripId, setTripId] = useState('')
  const [selectedStageId, setSelectedStageId] = useState('')
  const [jumpTarget, setJumpTarget] = useState<{ pointId: string; view: View } | null>(null)
  const [poolJump, setPoolJump] = useState(0)
  const [researchReading, setResearchReading] = useState<ResearchNote | null>(null)
  const [researchEditing, setResearchEditing] = useState<ResearchNote | null>(null)
  const guardian = useTourGuardian()
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  const online = useOnlineStatus()
  const [swError, setSwError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [navigating, setNavigating] = useState(false)
  const navigationFocus = useRef<HTMLElement | null>(null)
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
    const [trips, savedReferences] = await Promise.all([
      db.trips.orderBy('startDate').toArray(),
      db.countryInfos.where('tripId').equals(COUNTRY_REFERENCE_SCOPE).toArray(),
    ])
    const references = completeCountryCatalog(savedReferences)
    const trip = trips.find((item) => item.id === tripId) ?? trips[0]
    if (!trip) return { trips, trip, stages: [], points: [], countries: [], references, accommodations: [], checklistItems: [] }
    const [stages, points, countryRows, accommodations, checklistItems] = await Promise.all([
      db.stages.where('tripId').equals(trip.id).sortBy('dayNumber'),
      db.routepoints.where('tripId').equals(trip.id).toArray(),
      db.countryInfos.where('tripId').equals(trip.id).toArray(),
      db.accommodations.where('tripId').equals(trip.id).toArray(),
      db.checklistItems.where('tripId').equals(trip.id).toArray(),
    ])
    const selectedCodes = new Set(trip.countryCodes.map(canonicalCountryCode))
    const countries = countryRows.filter((country) => selectedCodes.has(canonicalCountryCode(country.countryCode)))
    return { trips, trip, stages, points, countries, accommodations, references, checklistItems }
  }), [tripId])

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }, [dark])
  const active = navigation.find((item) => item.id === view)!
  useEffect(() => { document.title = `${active.label} · MotoRoadbook` }, [active.label])
  useEffect(() => {
    if (navigating) return
    const previousFocus = navigationFocus.current
    navigationFocus.current = null
    if (!jumpTarget || jumpTarget.view !== view) {
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
      return
    }
    const target = document.getElementById(`routepoint-${jumpTarget.pointId}`)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'center', behavior: 'instant' })
  }, [jumpTarget, view, navigating])
  function withSaved(action: () => void) {
    navigationFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setNavigating(true)
    void flushAllAutoSaves().then(() => { setSaveError(''); action() }).catch((error: unknown) => setSaveError(`Änderungen konnten nicht gesichert werden. Eingaben bleiben erhalten: ${String(error)}`)).finally(() => setNavigating(false))
  }
  function navigate(next: View, action?: () => void) {
    withSaved(() => { action?.(); setJumpTarget(null); setView(next); window.scrollTo({ top: 0, behavior: 'instant' }) })
  }
  function toggleSidebar() {
    const collapsed = !sidebarState.collapsed
    try {
      localStorage.setItem(sidebarStorageKey, String(collapsed))
      setSidebarState({ collapsed, error: '' })
    } catch (error) {
      setSidebarState({ collapsed, error: `Menü-Einstellung gilt nur bis zum Schließen: ${error instanceof Error ? error.message : String(error)}` })
    }
  }
  function openPlan(id?: string) {
    navigate('stages', () => { if (id) setSelectedStageId(id) })
  }
  function jumpToPosition(stage: Stage | undefined, point: Routepoint | undefined) {
    withSaved(() => {
      if (stage) { setSelectedStageId(stage.id); setView('stages') }
      else { setPoolJump((current) => current + 1); setView('points') }
      setJumpTarget(point ? { pointId: point.id, view: stage ? 'stages' : 'points' } : null)
      window.scrollTo({ top: 0, behavior: 'instant' })
    })
  }
  if (!data) return <div className="startup"><Mountain size={38} /><h1>Dein Roadbook wird geöffnet …</h1><p>Die Reise liegt direkt auf deinem Gerät.</p></div>
  const { trips, trip, stages, points, countries, accommodations, references, checklistItems } = data
  const statusText = !online ? 'Offline unterwegs' : offlineReady ? 'Offline bereit' : 'Lokal gespeichert'
  if (printing && trip) return <RoadbookPrint trip={trip} stages={stages} points={points} accommodations={accommodations} countries={countries} references={references} onBack={() => setPrinting(false)} />

  return (
    <>{navigating && <p className="save-transition" role="status">Änderungen werden lokal gesichert …</p>}<div className={`app-layout ${sidebarState.collapsed ? 'sidebar-collapsed' : ''}`} inert={navigating} aria-busy={navigating}>
      <aside className="sidebar">
        <a className="brand" href="#main" aria-label="MotoRoadbook – zum Inhalt"><span className="brand-icon"><Mountain size={24} strokeWidth={1.7} /></span><span className="brand-text">Moto<span className="brand-light">Roadbook</span><small>FÜR DEINEN EIGENEN WEG</small></span></a>
        <button type="button" className="icon-button sidebar-toggle" onClick={toggleSidebar} aria-label={sidebarState.collapsed ? 'Menü ausklappen' : 'Menü einklappen'} title={sidebarState.collapsed ? 'Menü ausklappen' : 'Menü einklappen'} aria-expanded={!sidebarState.collapsed} aria-controls="desktop-navigation">{sidebarState.collapsed ? <PanelLeftOpen size={20} aria-hidden="true" /> : <PanelLeftClose size={20} aria-hidden="true" />}</button>
        <div className="sidebar-section-label">DEINE REISEWERKSTATT</div>
        <nav id="desktop-navigation" className="desktop-nav" aria-label="Hauptnavigation">{navigation.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => navigate(id)} className={view === id ? 'active' : ''} aria-label={label} title={label} aria-current={view === id ? 'page' : undefined}><Icon size={19} strokeWidth={1.8} aria-hidden="true" /><span className="nav-label">{label}</span>{view === id && <span className="nav-active-dot" />}</button>)}</nav>
        <div className="sidebar-bottom">
          <div className="local-card"><span className="local-icon"><HardDrive size={19} aria-hidden="true" /></span><strong>Abenteuer ohne Empfang.</strong><p>Deine Pläne bleiben bei dir.<br />Ohne Konto. Ohne Cloud.</p><span className="local-check"><Check size={13} aria-hidden="true" />Auf diesem Gerät gespeichert</span></div>
          <div className="sidebar-footer"><span title={`${__BUILD_DATE__} · ${__COMMIT_HASH__}`}>MotoRoadbook <span className="version">v{__APP_VERSION__}</span></span><button className="icon-button" onClick={() => setDark(!dark)} aria-label={dark ? 'Helles Design aktivieren' : 'Dunkles Design aktivieren'}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button></div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb"><BookOpen size={16} aria-hidden="true" /><span>Meine Reisen</span><span className="breadcrumb-slash">/</span><strong>{trip?.region ?? 'MotoRoadbook'}</strong></div>
          <div className="topbar-right"><Suspense fallback={null}><UndoControls /></Suspense><AccessibilitySettings /><button className="button secondary guardian-toggle" aria-label="Tour-Wächter (GPS)" aria-pressed={guardian.active} onClick={guardian.toggle}><MapPin size={17} aria-hidden="true" />Tour-Wächter (GPS)<span aria-hidden="true">{guardian.active ? 'Ein' : 'Aus'}</span></button><span className={`connection-status ${!online ? 'offline' : ''}`}>{online ? <Wifi size={15} aria-hidden="true" /> : <WifiOff size={15} aria-hidden="true" />}{statusText}</span><span className="topbar-divider" /><span className="private-label"><span />Nur für dich</span><button className="icon-button mobile-theme" onClick={() => setDark(!dark)} aria-label={dark ? 'Helles Design aktivieren' : 'Dunkles Design aktivieren'}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button></div>
        </header>
        <main id="main" className="main-content">
          <div className="page-heading"><div><span className="eyebrow">DEIN PERSÖNLICHES MOTO ROADBOOK</span><h1>{active.title}</h1><p>{active.subtitle}</p></div><div className="trip-controls">{trips.length > 0 && <label className="trip-picker"><span className="sr-only">Aktive Reise</span><Mountain size={17} aria-hidden="true"           /><select value={trip?.id ?? ''} onChange={(event) => { const id = event.target.value; withSaved(() => { setTripId(id); setSelectedStageId(''); setJumpTarget(null) }) }}>{trips.map((item) => <option value={item.id} key={item.id}>{item.name} · v{item.version ?? 1}{item.parentTripName ? ` · Variante von ${item.parentTripName}` : ''}</option>)}</select><ChevronDown size={14} aria-hidden="true" /></label>}<Suspense fallback={<p className="page-hint" role="status">Reiseverwaltung wird geöffnet …</p>}><TripManager key={trip?.id ?? 'empty'} {...(trip ? { trip } : {})} catalog={references} onSaved={(saved) => { setTripId(saved.id); setSelectedStageId(''); navigate('overview') }} onDeleted={() => { setTripId(''); setSelectedStageId(''); navigate('overview') }} /></Suspense></div></div>
          {swError && <div className="notice error" role="alert">{swError}</div>}
          {saveError && <div className="notice error" role="alert">{saveError}</div>}
          {sidebarState.error && <div className="notice error" role="alert">{sidebarState.error}</div>}
          {(offlineReady || needRefresh) && <div className="pwa-banner" role="status"><span><Check size={17} aria-hidden="true" />{needRefresh ? 'Eine neue App-Version ist verfügbar.' : 'Bereit für Funklöcher. Deine App ist jetzt offline verfügbar.'}</span>{needRefresh && <button           className="text-button" onClick={() => { void flushAllAutoSaves().then(() => updateServiceWorker(true)).catch((error: unknown) => setSwError(`Speichern / Update fehlgeschlagen: ${String(error)}`)) }}>Jetzt aktualisieren<ArrowUpRight size={15} aria-hidden="true" /></button>}<button className="icon-button" aria-label="Hinweis schließen" onClick={() => { setOfflineReady(false); setNeedRefresh(false) }}><X size={16} /></button></div>}
          {(guardian.active || guardian.error) && <Suspense fallback={<p className="page-hint" role="status">Tour-Wächter wird geöffnet …</p>}><TourGuardianBanner {...guardian} stages={stages} points={points} accommodations={accommodations} countries={[...countries, ...references]} onJump={jumpToPosition} onStop={guardian.toggle} /></Suspense>}
          {view === 'help' ? <Suspense fallback={<p role="status">Hilfe wird geöffnet …</p>}><HelpCenter online={online} /></Suspense> : view === 'backup' ? <BackupView {...(trip ? { trip } : {})} stages={stages} points={points} accommodations={accommodations} countries={countries} onTripImported={(imported) => { setTripId(imported.id); setSelectedStageId('') }} /> : !trip ? <div className="panel empty-state"><Mountain size={32} /><h2>Noch keine Reise vorhanden</h2><p>In dieser Datenbank gibt es aktuell keine gespeicherten Reisen.</p></div> : <>
            {view === 'research' && <Suspense fallback={<p role="status">Recherche-Notizen werden geöffnet …</p>}><ResearchNotesView trip={trip} points={points} onOpenNote={setResearchReading} onShowOnMap={() => navigate('chain')} /></Suspense>}
            {view === 'overview' && <Overview trip={trip} stages={stages} points={points} accommodations={accommodations} countries={countries}             onPlan={openPlan} onResearch={() => navigate('research')} onPrint={() => withSaved(() => { setPrinting(true); window.scrollTo(0, 0) })} />}
            {view === 'stages' && <StagePlanner key={trip.id} trip={trip} stages={stages} points={points} accommodations={accommodations}             selectedId={selectedStageId} onSelect={(id) => withSaved(() => setSelectedStageId(id))} onPrint={() => withSaved(() => { setPrinting(true); window.scrollTo(0, 0) })} onStory={(id) => navigate('story', () => setSelectedStageId(id))} onOpenResearchNote={setResearchReading} {...(guardian.position ? { gpsPosition: guardian.position } : {})} />}
            {view === 'points' && <RoutepointPool key={`${trip.id}-${poolJump}`} tripId={trip.id} tripName={trip.name} points={points} stages={stages} />}
            {view === 'chain' && <Suspense fallback={<p className="page-hint" role="status">Perlenkette wird geöffnet …</p>}><PearlChain key={trip.id} trip={trip} points={points} stages={stages} onPlan={openPlan} onOpenResearchNote={setResearchReading} {...(guardian.position ? { gpsPosition: guardian.position } : {})} /></Suspense>}
            {view === 'countries' && <CountryInfos countries={countries} references={references} />}
            {view === 'story' && <Suspense fallback={<p className="page-hint" role="status">Polarsteps-Story wird geöffnet …</p>}><PolarstepsStory trip={trip} stages={stages} points={points} accommodations={accommodations}             selectedId={selectedStageId} onSelect={(id) => withSaved(() => setSelectedStageId(id))} online={online} /></Suspense>}
            {view === 'checklist' && <Suspense fallback={<p className="page-hint" role="status">Packliste wird geöffnet …</p>}><ChecklistView key={trip.id} tripId={trip.id} items={checklistItems} /></Suspense>}
            {view === 'emergency' && <Suspense fallback={<p className="page-hint" role="status">Notfall-Koffer wird geöffnet …</p>}><EmergencyKit key={trip.id} trip={trip} stages={stages} points={points} accommodations={accommodations} countries={countries}             selectedId={selectedStageId} onSelect={(id) => withSaved(() => setSelectedStageId(id))} online={online} {...(guardian.position ? { gpsPosition: guardian.position } : {})} /></Suspense>}
          </>}
          <footer className="main-footer"><span><Mountain size={14} aria-hidden="true" />Mit Vorfreude geplant. Für unterwegs gemacht.</span><span>Dein Weg beginnt hier.</span></footer>
        </main>
      </div>
          {trip && researchReading && <Suspense fallback={null}><ResearchNoteModal note={trip.researchNotes?.find((note) => note.id === researchReading.id) ?? researchReading} points={points} onClose={() => setResearchReading(null)} onEdit={() => { setResearchReading(null); setResearchEditing(researchReading) }} /></Suspense>}
          {trip && researchEditing && <Suspense fallback={null}><ResearchNoteEditor trip={trip} points={points} note={researchEditing} onClose={() => setResearchEditing(null)} onSaved={(saved) => { setResearchEditing(null); setResearchReading(saved) }} /></Suspense>}
      <nav className="mobile-nav" aria-label="Mobile Hauptnavigation">{navigation.map(({ id, mobile, icon: Icon }) => <button key={id} onClick={() => navigate(id)} className={view === id ? 'active' : ''} aria-current={view === id ? 'page' : undefined}><Icon size={21} strokeWidth={1.8} aria-hidden="true" /><span>{mobile}</span></button>)}</nav>
    </div></>
  )
}
