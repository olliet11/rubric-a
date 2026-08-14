import type { Project, ResultItem, Task } from '../../api/types'

export interface EditorProps {
  task: Task
  project: Project
  items: ResultItem[]
  suggestions: ResultItem[]
  selectedId: string | null
  activeLabel: string
  tool: 'select' | 'draw' | 'sam'
  colorOf: (name?: string) => string
  setItems: React.Dispatch<React.SetStateAction<ResultItem[]>>
  setSelectedId: (id: string | null) => void
  acceptSuggestion: (s: ResultItem) => void
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 12)
}
