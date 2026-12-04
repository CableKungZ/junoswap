'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, Megaphone, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { CHANGELOG, TOUR_STEPS, unseenEntries, type ChangelogEntry } from '@/lib/changelog'
import { useTourStore } from '@/store/tour-store'
import { useUiPrefsStore } from '@/store/ui-prefs-store'

/**
 * Unread changelog entries, or none before mount: the server has no localStorage, so reading it
 * during the first render would disagree with the HTML it sent.
 */
export function useUnseenChangelog() {
    const seenId = useUiPrefsStore((s) => s.changelogSeenId)
    const [mounted, setMounted] = useState(false)
    useEffect(() => setMounted(true), [])
    return mounted ? unseenEntries(CHANGELOG, seenId) : []
}

function useMarkAllSeen() {
    const setSeen = useUiPrefsStore((s) => s.setChangelogSeenId)
    return () => CHANGELOG[0] && setSeen(CHANGELOG[0].id)
}

/** Starts the tour at the first step of `from`, or at the very first step. */
function useStartTour() {
    const start = useTourStore((s) => s.start)
    return (from?: ChangelogEntry) =>
        start(
            TOUR_STEPS,
            from
                ? Math.max(
                      0,
                      TOUR_STEPS.findIndex((s) => s.entryId === from.id)
                  )
                : 0
        )
}

const formatDay = (date: string) =>
    new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export function WhatsNew() {
    const unseen = useUnseenChangelog()
    const markAllSeen = useMarkAllSeen()
    const startTour = useStartTour()
    const [open, setOpen] = useState(false)
    // Opening marks everything read; keep this visit's "New" pills until the list closes.
    const [newIds, setNewIds] = useState<ReadonlySet<string>>(new Set())

    const onOpenChange = (next: boolean) => {
        if (next) {
            setNewIds(new Set(unseen.map((e) => e.id)))
            markAllSeen()
        }
        setOpen(next)
    }
    const tour = (from?: ChangelogEntry) => {
        setOpen(false)
        startTour(from)
    }

    return (
        <Popover open={open} onOpenChange={onOpenChange}>
            <PopoverTrigger
                aria-label={unseen.length ? `What's new (${unseen.length} unread)` : "What's new"}
                title="What's new"
                className="relative flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground data-[state=open]:bg-muted data-[state=open]:text-foreground"
            >
                <Megaphone className="h-4 w-4" />
                <span className="hidden lg:inline">What&apos;s new</span>
                {unseen.length > 0 && (
                    <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                        {unseen.length}
                    </span>
                )}
            </PopoverTrigger>
            <PopoverContent
                align="end"
                sideOffset={8}
                className="w-[min(92vw,380px)] overflow-hidden rounded-2xl border-border/60 bg-popover/95 p-0 backdrop-blur"
            >
                <div className="flex items-center justify-between gap-3 border-b border-border/50 px-4 py-3">
                    <span className="text-sm font-semibold">What&apos;s new</span>
                    <Button size="sm" className="h-7 px-3 text-xs" onClick={() => tour()}>
                        Take the tour
                    </Button>
                </div>
                <ol className="max-h-[min(70vh,480px)] divide-y divide-border/50 overflow-y-auto">
                    {CHANGELOG.map((entry) => (
                        <li key={entry.id} className="space-y-1.5 px-4 py-3">
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                {newIds.has(entry.id) && (
                                    <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                                        New
                                    </span>
                                )}
                                <time dateTime={entry.date}>{formatDay(entry.date)}</time>
                            </div>
                            <div className="text-sm font-medium">{entry.title}</div>
                            <p className="text-xs leading-relaxed text-muted-foreground">
                                {entry.body}
                            </p>
                            {!!entry.tour?.length && (
                                <button
                                    type="button"
                                    onClick={() => tour(entry)}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                                >
                                    Show me
                                    <ArrowRight className="h-3 w-3" />
                                </button>
                            )}
                        </li>
                    ))}
                </ol>
            </PopoverContent>
        </Popover>
    )
}

/** Offers the tour once there is something unread, until the visitor takes it or waves it off. */
export function WhatsNewPrompt() {
    const unseen = useUnseenChangelog()
    const markAllSeen = useMarkAllSeen()
    const startTour = useStartTour()
    const touring = useTourStore((s) => s.steps.length > 0)
    if (unseen.length === 0 || touring) return null

    return (
        <div
            role="dialog"
            aria-label="What's new"
            className="fixed bottom-[calc(min(18vw,71px)+env(safe-area-inset-bottom)+12px)] right-4 z-40 w-[min(340px,calc(100vw-2rem))] rounded-2xl border border-border/60 bg-popover/95 p-4 shadow-2xl backdrop-blur xl:bottom-6 xl:right-6"
        >
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-primary">
                        <Megaphone className="h-4 w-4" />
                    </span>
                    <div>
                        <div className="text-sm font-semibold">What&apos;s new</div>
                        <div className="text-xs text-muted-foreground">
                            {unseen.length} update{unseen.length === 1 ? '' : 's'} since your last
                            visit
                        </div>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={markAllSeen}
                    aria-label="Dismiss"
                    className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                    <X className="h-4 w-4" />
                </button>
            </div>
            <ul className="mt-3 space-y-1 text-sm">
                {unseen.slice(0, 3).map((e) => (
                    <li key={e.id} className="flex gap-2">
                        <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-primary" />
                        <span className="truncate">{e.title}</span>
                    </li>
                ))}
                {unseen.length > 3 && (
                    <li className="pl-3 text-xs text-muted-foreground">
                        and {unseen.length - 3} more
                    </li>
                )}
            </ul>
            <div className="mt-4 flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={markAllSeen}>
                    Later
                </Button>
                <Button
                    size="sm"
                    onClick={() => {
                        markAllSeen()
                        startTour()
                    }}
                >
                    Take the tour
                </Button>
            </div>
        </div>
    )
}
