import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { api } from './api/client'
import { useApp } from './store'
import DashboardPage from './pages/DashboardPage'
import ConnectSourcePage from './pages/ConnectSourcePage'
import ProjectPage from './pages/ProjectPage'
import AnnotatePage from './pages/AnnotatePage'
import ChecklistPage from './pages/ChecklistPage'

function ModelDot() {
  const { data } = useQuery({ queryKey: ['health'], queryFn: api.health, refetchInterval: 5000 })
  const states = Object.values(data?.models ?? {})
  const enabled = states.filter((s) => s !== 'disabled')
  const ready = enabled.length > 0 && enabled.every((s) => s === 'ready')
  const anyError = states.includes('error')
  return (
    <div className="flex items-center gap-2 text-xs text-muted" title={JSON.stringify(data?.models ?? {}, null, 1)}>
      <span
        className={`inline-block h-2 w-2 rounded-full ${anyError ? 'bg-critical' : ready ? 'bg-good' : 'bg-warn animate-pulse-ring'}`}
      />
      {anyError ? 'model error' : ready ? 'models ready' : 'models loading'}
    </div>
  )
}

function UserPicker() {
  const { currentUser, setCurrentUser } = useApp()
  const { data: users } = useQuery({ queryKey: ['users'], queryFn: api.users })
  useEffect(() => {
    if (!currentUser && users?.length) setCurrentUser(users[0])
  }, [users, currentUser, setCurrentUser])
  if (!users) return null
  return (
    <select
      className="rounded-md border border-edge bg-raised px-2 py-1.5 text-sm text-ink outline-none"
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
  )
}

const NAV = [
  { to: '/', label: 'Home', icon: '⌂' },
  { to: '/sources', label: 'Data', icon: '⛁' },
  { to: '/checklist', label: 'Demo checklist', icon: '☑' },
]

export default function App() {
  const location = useLocation()
  const fullBleed = location.pathname.includes('/annotate/')
  return (
    <div className="flex h-full">
      <aside className="flex w-52 shrink-0 flex-col border-r border-edge bg-surface">
        <div className="flex items-center gap-2 px-4 py-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent font-bold text-white">R</div>
          <div>
            <div className="text-sm font-semibold leading-tight">Rubric A</div>
            <div className="text-[11px] text-muted leading-tight">Annotation Platform</div>
          </div>
        </div>
        <nav className="flex flex-col gap-1 px-2">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm ${
                  isActive ? 'bg-raised text-ink' : 'text-sub hover:bg-raised/60 hover:text-ink'
                }`
              }
            >
              <span className="text-base leading-none">{n.icon}</span>
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto px-4 py-4">
          <ModelDot />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-edge bg-surface px-6 py-3">
          <div className="text-sm text-muted">Training data, production-ready.</div>
          <UserPicker />
        </header>
        <main className={`min-h-0 flex-1 overflow-auto ${fullBleed ? '' : 'px-6 py-6'}`}>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/sources" element={<ConnectSourcePage />} />
            <Route path="/checklist" element={<ChecklistPage />} />
            <Route path="/projects/:id" element={<ProjectPage />} />
            <Route path="/projects/:id/annotate/:taskId" element={<AnnotatePage />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}
