import { formatAprPercent } from '@/lib/format'
import type { Incentive } from '@/types/earn'
import type { StakingPool } from '@/types/staking'
import type { Token } from '@/types/token'

export interface ProgramGroup<T> {
    key: string
    items: T[]
}

/** Groups keep the order their first program appears in, so a sorted list stays sorted. */
export function groupPrograms<T>(
    programs: readonly T[],
    keyOf: (program: T) => string
): ProgramGroup<T>[] {
    const groups = new Map<string, ProgramGroup<T>>()
    for (const program of programs) {
        const key = keyOf(program)
        const group = groups.get(key)
        if (group) group.items.push(program)
        else groups.set(key, { key, items: [program] })
    }
    return [...groups.values()]
}

export function stakingGroupKey(pool: StakingPool): string {
    return pool.view.stakingToken.toLowerCase()
}

/** A farm stakes an LP position, so its asset is the pair; every fee tier of it shares one group. */
export function farmGroupKey(incentive: Incentive): string {
    return [incentive.poolToken0.address, incentive.poolToken1.address]
        .map((address) => address.toLowerCase())
        .sort()
        .join('-')
}

export function uniqueTokens(tokens: readonly Token[]): Token[] {
    return [...new Map(tokens.map((t) => [t.address.toLowerCase(), t])).values()]
}

/** "1 scheduled, 2 ended"; empty when every program is running. */
export function notRunningNote(scheduled: number, ended: number): string {
    return [scheduled && `${scheduled} scheduled`, ended && `${ended} ended`]
        .filter(Boolean)
        .join(', ')
}

/** "12.4% – 88.0%". Programs without an APR yet are left out rather than read as 0%. */
export function formatAprRange(aprs: readonly (number | null | undefined)[]): string {
    const known = aprs.filter((apr): apr is number => apr != null && Number.isFinite(apr))
    if (known.length === 0) return '—'
    const low = formatAprPercent(Math.min(...known))
    const high = formatAprPercent(Math.max(...known))
    return low === high ? low : `${low} – ${high}`
}
