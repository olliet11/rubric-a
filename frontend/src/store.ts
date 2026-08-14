import { create } from 'zustand'
import type { User } from './api/types'

interface AppState {
  currentUser: User | null
  setCurrentUser: (u: User) => void
}

export const useApp = create<AppState>((set) => ({
  currentUser: null,
  setCurrentUser: (u) => set({ currentUser: u }),
}))
