import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { NavLink, Route, Routes, useLocation, useMatch } from 'react-router-dom'
import { api } from './api/client'
import { useApp } from './store'
import {
  AnnotateIcon,
  ChecklistIcon,
  DataIcon,
  ExportIcon,
  HomeIcon,
  ReviewIcon,
  SourceIcon,
  TeamIcon,
  UserIcon,
} from './components/icons'
import DashboardPage from './pages/DashboardPage'
import ConnectSourcePage from './pages/ConnectSourcePage'
import ProjectPage from './pages/ProjectPage'
import AnnotatePage from './pages/AnnotatePage'
import AnnotateHubPage from './pages/AnnotateHubPage'
import ReviewPage from './pages/ReviewPage'
import TeamPage from './pages/TeamPage'
import ExportPage from './pages/ExportPage'
import ChecklistPage from './pages/ChecklistPage'

const NAV = [
  { to: '/', label: 'Home', Icon: HomeIcon },
  { to: '/sources', label: 'Data', Icon: DataIcon },
  { to: '/annotate', label: 'Annotate', Icon: AnnotateIcon, badge: 'annotate' },
  { to: '/review', label: 'Review', Icon: ReviewIcon, badge: 'review' },
  { to: '/team', label: 'Team', Icon: TeamIcon },
  { to: '/export', label: 'Export', Icon: ExportIcon },
  { to: '/checklist', label: 'Demo checklist', Icon: ChecklistIcon },
] as const

/** Top-bar caption per route — the editor supplies its own breadcrumb instead. */
const TITLES: Record<string, string> = {
  '/': 'Command centre',
  '/sources': 'Connect data source',
  '/annotate': 'Annotate',
  '/review': 'Review queue',
  '/team': 'Team',
  '/export': 'Export',
  '/checklist': 'Demo checklist',
}

function ModelStatus() {
  const { data } = useQuery({ queryKey: ['health'], queryFn: api.health, refetchInterval: 5000 })
  const states = Object.values(data?.models ?? {})
  const enabled = states.filter((s) => s !== 'disabled')
  const ready = enabled.length > 0 && enabled.every((s) => s === 'ready')
  const anyError = states.includes('error')
  return (
    <div className="flex items-center gap-2 text-xs text-muted" title={JSON.stringify(data?.models ?? {}, null, 1)}>
      <span
        className={`inline-block h-2 w-2 shrink-0 rounded-full ${
          anyError ? 'bg-critical' : ready ? 'bg-good' : 'bg-warn animate-pulse-ring'
        }`}
      />
      {anyError ? 'model error' : ready ? 'models ready · 4 modalities' : 'models loading'}
    </div>
  )
}

function Sidebar() {
  const { data: projects } = useQuery({ queryKey: ['projects'], queryFn: api.projects, refetchInterval: 8000 })
  const { data: dash } = useQuery({ queryKey: ['dashboard'], queryFn: api.dashboard, refetchInterval: 8000 })
  const badges: Record<string, number> = {
    annotate: (projects ?? []).filter((p) => p.stats.total - p.stats.unlabeled < p.stats.total).length,
    review: dash?.pending_review ?? 0,
  }

  return (
    <aside className="flex w-[264px] shrink-0 flex-col border-r border-edge bg-surface">
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="relative">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-ink text-sm font-bold tracking-tight text-white">
            RA
          </div>
          <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface bg-good" />
        </div>
        <div className="min-w-0">
          <div className="text-[15px] font-semibold leading-tight">Rubric A</div>
          <div className="text-xs leading-tight text-muted">Annotation Platform</div>
        </div>
      </div>

      <nav className="flex flex-col gap-0.5 px-3">
        {NAV.map(({ to, label, Icon, ...rest }) => {
          const badge = 'badge' in rest ? badges[rest.badge as string] : 0
          return (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                  isActive ? 'bg-accentsoft font-medium text-accentink' : 'text-sub hover:bg-raised hover:text-ink'
                }`
              }
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {badge > 0 && <span className="tnum text-xs text-muted">{badge}</span>}
            </NavLink>
          )
        })}
      </nav>

      <div className="mt-auto border-t border-edge px-5 py-4">
        <ModelStatus />
      </div>
    </aside>
  )
}

function SourceChip() {
  const { data: sources } = useQuery({ queryKey: ['sources'], queryFn: api.sources })
  const connected = sources?.find((s) => s.status === 'connected') ?? sources?.[0]
  if (!connected) return null
  return (
    <span className="flex items-center gap-1.5 rounded-lg border border-edge bg-surface px-3 py-1.5 text-xs text-sub">
      <SourceIcon className="h-4 w-4 text-muted" />
      <span className="font-mono">{connected.name}</span>
    </span>
  )
}

function UserChip() {
  const { currentUser, setCurrentUser } = useApp()
  const { data: users } = useQuery({ queryKey: ['users'], queryFn: api.users })
  useEffect(() => {
    if (!currentUser && users?.length) setCurrentUser(users[0])
  }, [users, currentUser, setCurrentUser])
  if (!users) return null
  return (
    <label className="flex items-center gap-1.5 rounded-lg border border-edge bg-surface px-3 py-1.5 text-xs text-sub">
      <UserIcon className="h-4 w-4 text-muted" />
      <select
        className="cursor-pointer bg-transparent pr-1 text-xs text-ink outline-none"
        value={currentUser?.id ?? ''}
        onChange={(e) => {
          const u = users.find((x) => x.id === Number(e.target.value))
          if (u) setCurrentUser(u)
        }}
      >
        {users.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name} — {u.role}
          </option>
        ))}
      </select>
    </label>
  )
}

export default function App() {
  const location = useLocation()
  const inEditor = !!useMatch('/projects/:id/annotate/:taskId')
  const projectMatch = useMatch('/projects/:id')
  const title = TITLES[location.pathname] ?? (projectMatch ? 'Project' : 'Rubric A')

  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[52px] shrink-0 items-center justify-between gap-4 border-b border-edge bg-surface px-6">
          <div className="min-w-0 truncate text-sm font-medium text-ink">{inEditor ? '' : title}</div>
          <div className="flex shrink-0 items-center gap-2">
            <SourceChip />
            <UserChip />
          </div>
        </header>
        <main className={`min-h-0 flex-1 overflow-auto ${inEditor ? '' : 'px-10 pb-10 pt-8'}`}>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/sources" element={<ConnectSourcePage />} />
            <Route path="/annotate" element={<AnnotateHubPage />} />
            <Route path="/review" element={<ReviewPage />} />
            <Route path="/team" element={<TeamPage />} />
            <Route path="/export" element={<ExportPage />} />
            <Route path="/checklist" element={<ChecklistPage />} />
            <Route path="/projects/:id" element={<ProjectPage />} />
            <Route path="/projects/:id/annotate/:taskId" element={<AnnotatePage />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}
