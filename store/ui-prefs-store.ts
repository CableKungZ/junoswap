import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface UiPrefsStore {
    /** Show the step-by-step transaction dialog. Off runs the same flow behind toasts only. */
    txDialogs: boolean
    setTxDialogs: (txDialogs: boolean) => void
    /** Newest changelog entry the visitor has opened "What's new" on. */
    changelogSeenId: string | null
    setChangelogSeenId: (id: string) => void
}

export const useUiPrefsStore = create<UiPrefsStore>()(
    persist(
        (set) => ({
            txDialogs: false,
            setTxDialogs: (txDialogs) => set({ txDialogs }),
            changelogSeenId: null,
            setChangelogSeenId: (changelogSeenId) => set({ changelogSeenId }),
        }),
        { name: 'junoswap-ui-prefs' }
    )
)
