import { create } from 'zustand'
import type { TourStep } from '@/lib/changelog'

/** The running "What's new" tour. In memory, not the URL: pages rewrite their own query strings. */
interface TourStore {
    steps: readonly TourStep[]
    index: number
    start: (steps: readonly TourStep[], index?: number) => void
    go: (index: number) => void
    end: () => void
}

export const useTourStore = create<TourStore>()((set) => ({
    steps: [],
    index: 0,
    start: (steps, index = 0) => set({ steps, index }),
    go: (index) => set({ index }),
    end: () => set({ steps: [], index: 0 }),
}))
