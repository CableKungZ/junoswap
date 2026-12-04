import { describe, expect, it } from 'vitest'
import {
    CHANGELOG,
    TOUR_STEPS,
    isAtHref,
    unseenEntries,
    type ChangelogEntry,
} from '@/lib/changelog'

const entry = (id: string, extra: Partial<ChangelogEntry> = {}): ChangelogEntry => ({
    id,
    date: '2026-01-01',
    title: id,
    body: '',
    ...extra,
})
const LOG = [entry('c'), entry('b'), entry('a')]

describe('unseenEntries', () => {
    it('shows everything on a first visit', () => {
        expect(unseenEntries(LOG, null)).toEqual(LOG)
    })

    it('shows only what is newer than the last seen entry', () => {
        expect(unseenEntries(LOG, 'b').map((e) => e.id)).toEqual(['c'])
        expect(unseenEntries(LOG, 'c')).toEqual([])
    })

    it('treats a seen id that was removed from the log as a first visit', () => {
        expect(unseenEntries(LOG, 'gone')).toEqual(LOG)
    })
})

describe('isAtHref', () => {
    const at = (query: string) => new URLSearchParams(query)

    it('matches the path and every query value the link sets', () => {
        expect(isAtHref('/earn?tab=lp-farming', '/earn', at('tab=lp-farming'))).toBe(true)
        expect(isAtHref('/earn?tab=lp-farming', '/earn', at('tab=liquidity'))).toBe(false)
        expect(isAtHref('/earn?tab=lp-farming', '/earn', at(''))).toBe(false)
        expect(isAtHref('/swap', '/earn', at(''))).toBe(false)
    })

    it('ignores params the page adds itself', () => {
        expect(isAtHref('/swap', '/swap', at('input=a&output=b&chain=96'))).toBe(true)
    })
})

describe('CHANGELOG', () => {
    it('has unique ids, newest first', () => {
        expect(new Set(CHANGELOG.map((e) => e.id)).size).toBe(CHANGELOG.length)
        const dates = CHANGELOG.map((e) => e.date)
        expect([...dates].sort().reverse()).toEqual(dates)
    })

    it('flattens every entry tour into one run, entries in order, ids unique', () => {
        const expected = CHANGELOG.flatMap((e) => (e.tour ?? []).map(() => e.id))
        expect(TOUR_STEPS.map((s) => s.entryId)).toEqual(expected)
        expect(new Set(TOUR_STEPS.map((s) => s.id)).size).toBe(TOUR_STEPS.length)
        expect(TOUR_STEPS.every((s) => s.hint.length > 0)).toBe(true)
    })
})
