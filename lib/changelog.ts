/** Set-up a tour step does so the feature has something to show. Each is undone when the step ends. */
export interface TourDemo {
    /** Typed into the swap amount, only if it is empty. */
    swapAmount?: string
    /** The swap Route card shows sample quotes instead of waiting on live ones. */
    sampleRoutes?: boolean
    /** `data-guide` id of a control to click open (a menu, say) once the page has it. */
    open?: string
}

export interface TourStepSpec {
    href: string
    /** `data-guide` id of the element to spotlight; without one the card sits centred. */
    guide?: string
    /** What the card says; the entry's body when absent. */
    hint?: string
    demo?: TourDemo
}

export interface ChangelogEntry {
    /** Stable and unique; the newest one a visitor has seen is what marks the rest as read. */
    id: string
    date: string
    title: string
    body: string
    /** The steps "Show me" walks through for this entry. */
    tour?: readonly TourStepSpec[]
}

export interface TourStep extends TourStepSpec {
    id: string
    entryId: string
    title: string
    hint: string
}

/** Newest first. Add new entries at the top. */
export const CHANGELOG: readonly ChangelogEntry[] = [
    {
        id: '2026-12-04-farm-page',
        date: '2026-12-04',
        title: 'Farm pages, redesigned',
        body: 'Every farm now shows its APR, TVL, rewards left and time left up top, and your pending rewards across all staked positions at a glance.',
        tour: [
            {
                href: '/earn?tab=lp-farming',
                guide: 'earn-farm-list',
                hint: 'Every pair with a farm is listed here. After the tour, open one and any farm in it to see its new page.',
            },
        ],
    },
    {
        id: '2026-12-04-stablecoins',
        date: '2026-12-04',
        title: 'Swap into any stablecoin',
        body: 'Swap can quote other stablecoins on the same DEX and asks before switching when one pays more. You can also keep the amount after a swap.',
        tour: [
            {
                href: '/swap',
                guide: 'swap-settings-panel',
                demo: { open: 'swap-settings' },
                hint: '"Any stablecoin" and "Keep amount after swap" are switched on here, in swap settings.',
            },
            {
                href: '/swap',
                guide: 'swap-routes',
                demo: { sampleRoutes: true },
                hint: 'A sample, 1 KUB to USDT. With "Any stablecoin" on, the DEXes with no USDT route quote KUSDT instead, and Kublerx offers USDC.e under its own quote because it pays more. Picking either asks first.',
            },
        ],
    },
    {
        id: '2026-12-04-quotes',
        date: '2026-12-04',
        title: 'Clearer swap quotes',
        body: 'Quote details fold away until you need them, and price impact is measured on the pools your trade actually uses.',
        tour: [
            {
                href: '/swap',
                guide: 'swap-quote-details',
                demo: { swapAmount: '1' },
                hint: 'A sample quote. Folded, it shows just the rate, network fee and any price-impact warning. Tap the arrow to unfold min. received, price impact, fees and route.',
            },
        ],
    },
]

/** Entries newer than the last one seen; all of them for a first visit. */
export function unseenEntries(
    entries: readonly ChangelogEntry[],
    seenId: string | null
): readonly ChangelogEntry[] {
    const index = seenId === null ? -1 : entries.findIndex((e) => e.id === seenId)
    return index === -1 ? entries : entries.slice(0, index)
}

/** Every entry's steps in changelog order: what "Take the tour" walks through. */
export const TOUR_STEPS: readonly TourStep[] = CHANGELOG.flatMap((entry) =>
    (entry.tour ?? []).map((spec, i) => ({
        ...spec,
        id: `${entry.id}#${i}`,
        entryId: entry.id,
        title: entry.title,
        hint: spec.hint ?? entry.body,
    }))
)

/**
 * Whether the current page is the one `href` points to: the same path, and every query value
 * `href` sets. Extra params the page adds itself (swap's token pair, say) don't count against it.
 */
export function isAtHref(
    href: string,
    pathname: string,
    search: { get(name: string): string | null }
): boolean {
    const url = new URL(href, 'http://localhost')
    if (url.pathname !== pathname) return false
    for (const [key, value] of url.searchParams) if (search.get(key) !== value) return false
    return true
}
