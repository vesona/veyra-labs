import { copy } from './lib/copy'
import { lazy, Suspense, useEffect, useLayoutEffect } from 'react'
import { tellDone } from './places/progress'
import { padPlace, watchForPad } from './places/pad/connect'
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router'
import { Settings } from 'lucide-react'
import ActivityCenter from './components/ActivityCenter'
import BackToTop from './components/BackToTop'
import CommandPalette from './components/CommandPalette'
import LabLock from './components/LabLock'
import ModelPicker from './components/ModelPicker'
import PageFailure from './components/PageFailure'
import RestartNotice from './components/RestartNotice'
import SlowNotice from './components/SlowNotice'
import GraphicsNotice from './components/GraphicsNotice'
import { useFullScreenKey } from './places/full'
import { ServerGone } from './places/ServerGone'
import NeedsCard, { OfficeNeedsCard } from './components/NeedsCard'
import SideSwitch from './components/SideSwitch'
import TopBar from './components/TopBar'
import UpdateNotice from './components/UpdateNotice'
import VmSwitch from './components/VmSwitch'
import LabPartner from './components/partner/LabPartner'
import { cn, Loading } from './components/ui'
import DashboardPage from './pages/DashboardPage'
import HistoryPage from './pages/HistoryPage'
import ProblemsPage from './pages/ProblemsPage'
import SkillsPage from './pages/SkillsPage'
import { sections, shownSections, within } from './lib/menus'
import { usePrefs } from './lib/prefs'
import { everywhere, useKeptSide, useMenuPage, useSide } from './lib/side'
import { startPages } from './lib/startPages'
import { preloadAll, preloaded } from './lib/preload'
import { myPages } from './mine/pages'
import { jumpToTop, useKeptPlace, useLinkedSection, useSmoothScrolling } from './lib/scroll'

// The larger pages are fetched after the everyday ones, so those start sooner.
const AdvancedSettingsPage = preloaded(() => import('./pages/AdvancedSettingsPage'))
const AllSettingsPage = preloaded(() => import('./pages/AllSettingsPage'))
const AppearancePage = preloaded(() => import('./pages/AppearancePage'))
const AttemptPage = preloaded(() => import('./pages/AttemptPage'))
const CreatePage = preloaded(() => import('./pages/CreatePage'))
const JobAdPage = preloaded(() => import('./pages/JobAdPage'))
const LearnPage = preloaded(() => import('./pages/LearnPage'))
const LessonPage = preloaded(() => import('./pages/LessonPage'))
const PitfallsPage = preloaded(() => import('./pages/PitfallsPage'))
const RoomsPage = preloaded(() => import('./pages/RoomsPage'))
const PracticePage = preloaded(() => import('./pages/PracticePage'))
const RealPage = preloaded(() => import('./pages/RealPage'))
const ProjectsPage = preloaded(() => import('./pages/ProjectsPage'))
const SettingsPage = preloaded(() => import('./pages/SettingsPage'))
const StoragePage = preloaded(() => import('./pages/StoragePage'))
const PrivacyPage = preloaded(() => import('./pages/PrivacyPage'))
const SandboxPage = preloaded(() => import('./pages/SandboxPage'))
const SocPage = preloaded(() => import('./pages/SocPage'))
// Not fetched ahead: its 3D library is only worth downloading for someone who goes there.
const NightPage = lazy(() => import('./pages/NightPage'))
const BuildingPage = lazy(() => import('./pages/BuildingPage'))
const CasePage = lazy(() => import('./pages/CasePage'))
const PlacesPage = lazy(() => import('./pages/PlacesPage'))
const TestPage = preloaded(() => import('./pages/TestPage'))
const WarehousePage = lazy(() => import('./pages/WarehousePage'))
const SecOpsPage = lazy(() => import('./pages/SecOpsPage'))
const DataCenterPage = lazy(() => import('./pages/DataCenterPage'))
const OperationsPage = lazy(() => import('./pages/OperationsPage'))
const TerminalJobsPage = lazy(() => import('./pages/TerminalJobsPage'))
const DrillsPage = lazy(() => import('./pages/DrillsPage'))
const PermissionDrillsPage = lazy(() => import('./pages/PermissionDrillsPage'))
const WorkPage = lazy(() => import('./pages/WorkPage'))
const NocPage = lazy(() => import('./pages/NocPage'))
const BuilderPage = lazy(() => import('./pages/BuilderPage'))
const BenchPage = lazy(() => import('./pages/BenchPage'))
const WinServerPage = lazy(() => import('./winserver/WinServerPage'))
const CloudPage = lazy(() => import('./cloud/CloudPage'))
const SecurityPage = lazy(() => import('./security/SecurityPage'))
const NetworksPage = lazy(() => import('./networks/NetworksPage'))

/** The older address of the window that makes a problem, with what it was asked for. */
function MakeProblem() {
  const wish = new URLSearchParams(useLocation().search).get('wish')
  return <Navigate to={`/problems?make${wish ? `&wish=${encodeURIComponent(wish)}` : ''}`} replace />
}

export default function App() {
  const location = useLocation()
  const side = useSide()
  const menuPage = useMenuPage()
  useKeptSide()
  useSmoothScrolling()
  useEffect(preloadAll, [])
  // A game controller walks the 3D places, and works every other page like a mouse.
  const walked = /^\/(night|secops|case|datacenter|basement)\b/.test(location.pathname)
  useEffect(() => { padPlace.walked = walked }, [walked])
  useFullScreenKey(walked)
  useEffect(watchForPad, [])
  useEffect(tellDone, [])
  // The chosen start page, when the app is opened at its front. Today stays where its tab leads.
  const navigate = useNavigate()
  const { prefs } = usePrefs()
  const { startPage } = prefs
  useEffect(() => {
    if (window.location.pathname === '/' && !window.location.search && startPage !== 'today' && (startPage !== 'night' || prefs.tabPlaces)) navigate(startPages[startPage] ?? '/', { replace: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Create keeps one page while moving between its sessions, so the list beside them does not blink.
  // A walked place fills the window, so the app's notices wait until it is left.
  const inRoom = /^\/(secops|case|datacenter|basement)\b/.test(location.pathname)
  // A workbench is exactly as tall as the window, so a question above it would push its foot out of sight.
  const atBench = /^\/(attempts|sandbox)\//.test(location.pathname)
  const page = location.pathname.startsWith('/create') ? '/create' : location.pathname
  // The accent and the picture on Today follow it.
  useLayoutEffect(() => { document.documentElement.dataset.area = side === 'operations' ? side : prefs.system }, [side, prefs.system])
  useEffect(() => {
    jumpToTop()
  }, [page])
  useEffect(() => {
    const section = sections.find((s) => s.to !== '/' && within(s, menuPage))
    document.title = [section && 'side' in section ? `${section.label}, Operations` : section?.label, copy, 'Veyra Labs'].filter(Boolean).join(' · ')
  }, [menuPage])
  useLinkedSection()
  useKeptPlace()
  return (
    <div className="flex min-h-screen flex-col [--masthead:3.5rem]">
      {/* Filled by AiWaiting. */}
      <p id="ai-waiting" aria-live="polite" className="sr-only" />
      <a href="#main" className="sr-only z-50 bg-accent px-3 py-2 font-semibold text-on-accent focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <TopBar still={walked}>
        <NavLink to="/" className="flex h-(--masthead) items-center gap-2.5" aria-label="Veyra Labs, today">
          <img src="/mark.svg" alt="" className="mark-light h-6 w-6" />
          <img src="/mark-dark.svg" alt="" className="mark-dark h-6 w-6" />
          <span className="hidden font-serif text-lg font-bold whitespace-nowrap md:inline lg:max-[1120px]:hidden">Veyra Labs</span>
        </NavLink>
        <SideSwitch />
        <nav aria-label="Main" className="tabs order-last flex w-full min-w-0 flex-wrap items-stretch lg:order-none lg:w-auto lg:flex-nowrap lg:overflow-x-auto text-[0.9rem] lg:h-(--masthead) min-[1400px]:text-base">
          {shownSections(prefs, side).map((section) => {
            const here = within(section, menuPage)
            return (
              <Link key={section.label} to={section.to} aria-current={here ? 'page' : undefined}
                className={cn('mr-3 flex h-10 shrink-0 items-center font-semibold last:mr-0 lg:h-auto whitespace-nowrap sm:mr-5 lg:max-[1600px]:mr-3.5', here ? 'text-ink' : 'text-muted hover:text-ink')}>
                {section.label}
              </Link>
            )
          })}
        </nav>
        <div className="ml-auto flex items-stretch gap-3 sm:gap-5">
          <CommandPalette />
          <ModelPicker header />
          <VmSwitch />
          <ActivityCenter />
          <Link to="/settings" aria-label="Settings" title="Settings" aria-current={location.pathname.startsWith('/settings') ? 'page' : undefined}
            className={cn('-m-1 flex items-center self-center p-1', location.pathname.startsWith('/settings') ? 'text-accent' : 'text-muted hover:text-ink')}>
            <Settings size={18} aria-hidden />
          </Link>
        </div>
      </TopBar>
      {!inRoom && <RestartNotice />}
      {!inRoom && !atBench && <UpdateNotice />}
      <SlowNotice />
      <GraphicsNotice />
      <ServerGone />
      {/* Drawn afresh for another page. A page that lists one system's work is drawn afresh for another system too;
          something open, such as a problem or a lesson, is left alone. */}
      <div className="partner-room min-w-0 flex-1" key={everywhere.includes(page) ? `${page} ${prefs.system}` : page}>
        <PageFailure>
        <Suspense fallback={<Loading />}>
        <Routes location={location}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/practice" element={<PracticePage />} />
          <Route path="/learn" element={<LearnPage />} />
          <Route path="/learn/pitfalls" element={<PitfallsPage />} />
          <Route path="/learn/drills" element={<PermissionDrillsPage />} />
          <Route path="/learn/:id" element={<LessonPage />} />
          <Route path="/rooms" element={<Navigate to="/learn" replace />} />
          <Route path="/rooms/:id" element={<RoomsPage />} />
          <Route path="/problems" element={<ProblemsPage />} />
          <Route path="/test" element={<TestPage />} />
          <Route path="/winserver/:id" element={<WinServerPage />} />
          <Route path="/cloud/:id" element={<CloudPage />} />
          <Route path="/security/:id" element={<SecurityPage />} />
          <Route path="/networks/:id" element={<NetworksPage />} />
          <Route path="/ask" element={<MakeProblem />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/real/:id" element={<RealPage />} />
          <Route path="/create" element={<CreatePage />} />
          <Route path="/night" element={<OfficeNeedsCard><NightPage /></OfficeNeedsCard>} />
          <Route path="/building" element={<BuildingPage />} />
          <Route path="/case/:id" element={<NeedsCard><CasePage /></NeedsCard>} />
          <Route path="/case/warehouse" element={<NeedsCard><WarehousePage /></NeedsCard>} />
          <Route path="/places" element={<PlacesPage />} />
          <Route path="/secops" element={<NeedsCard><SecOpsPage /></NeedsCard>} />
          <Route path="/datacenter" element={<NeedsCard><DataCenterPage key="hall" place="hall" /></NeedsCard>} />
          <Route path="/basement" element={<NeedsCard><DataCenterPage key="basement" place="basement" /></NeedsCard>} />
          <Route path="/operations" element={<OperationsPage />} />
          <Route path="/operations/places" element={<PlacesPage />} />
          <Route path="/operations/learn" element={<LearnPage />} />
          <Route path="/operations/security" element={<TerminalJobsPage part="security" />} />
          <Route path="/operations/routers" element={<TerminalJobsPage part="networks" />} />
          <Route path="/operations/cloud" element={<TerminalJobsPage part="cloud" />} />
          <Route path="/operations/drills" element={<DrillsPage />} />
          <Route path="/operations/progress" element={<WorkPage />} />
          <Route path="/operations/history" element={<HistoryPage />} />
          <Route path="/soc" element={<SocPage />} />
          <Route path="/noc" element={<NocPage />} />
          <Route path="/builder/:job?" element={<BuilderPage />} />
          <Route path="/bench" element={<BenchPage />} />
          <Route path="/create/:id" element={<CreatePage />} />
          <Route path="/attempts/:id" element={<AttemptPage />} />
          <Route path="/sandbox/:id" element={<SandboxPage />} />
          <Route path="/skills" element={<SkillsPage />} />
          <Route path="/skills/job" element={<JobAdPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/settings/all" element={<AllSettingsPage />} />
          <Route path="/settings/appearance" element={<AppearancePage />} />
          <Route path="/settings/advanced" element={<AdvancedSettingsPage />} />
          <Route path="/settings/storage" element={<StoragePage />} />
          <Route path="/settings/privacy" element={<PrivacyPage />} />
          {myPages.map(({ path, Page }) => <Route key={path} path={path} element={<Page />} />)}
          <Route path="*" element={<DashboardPage />} />
        </Routes>
        </Suspense>
        </PageFailure>
      </div>
      <BackToTop />
      <LabPartner />
      <LabLock />
    </div>
  )
}
