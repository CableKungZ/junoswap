import { formatUnits } from 'viem'
import type { FarmStatusFilter } from '@/types/earn'
import type { StakingPool, StakingPoolStatus, StakingPoolView } from '@/types/staking'

/** `rewardRate` and `rewardPerTokenStored` are scaled by 1e36 in StakingRewards. */
const REWARD_PRECISION_DECIMALS = 36
export const REWARD_PRECISION = 10n ** 36n

const SECONDS_PER_YEAR = 31_536_000

export function getStakingStatus(view: StakingPoolView, nowSeconds: number): StakingPoolStatus {
    if (view.closed) return 'closed'
    if (nowSeconds < Number(view.startTime)) return 'pending'
    return nowSeconds < Number(view.periodFinish) ? 'active' : 'ended'
}

/** Reward tokens emitted per second, in whole units. */
export function rewardPerSecond(view: StakingPoolView, rewardDecimals: number): number {
    // Scaled down in one step: dividing the bigint first drops any rate under one raw unit a second,
    // which a 6-decimal reward token is often below.
    return Number(formatUnits(view.rewardRate, REWARD_PRECISION_DECIMALS + rewardDecimals))
}

/**
 * Annualised reward value over staked value, in percent. Needs both token prices — unless the pool
 * pays its own token, where the price cancels out. Null when a price is unknown or nothing is
 * staked yet (an APR against a zero stake is meaningless).
 */
export function getStakingApr(
    pool: StakingPool,
    prices: { stakingUsd?: number; rewardUsd?: number }
): number | null {
    const isSameToken =
        pool.view.stakingToken.toLowerCase() === pool.view.rewardsToken.toLowerCase()
    const { stakingUsd, rewardUsd } = isSameToken ? { stakingUsd: 1, rewardUsd: 1 } : prices
    if (stakingUsd === undefined || rewardUsd === undefined) return null
    if (pool.view.totalSupply === 0n || pool.view.rewardRate === 0n) return null

    const stakedTokens = Number(formatUnits(pool.view.totalSupply, pool.stakingTokenInfo.decimals))
    const stakedValue = stakedTokens * stakingUsd
    if (stakedValue <= 0) return null

    const rewardValuePerYear =
        rewardPerSecond(pool.view, pool.rewardTokenInfo.decimals) * SECONDS_PER_YEAR * rewardUsd
    return (rewardValuePerYear / stakedValue) * 100
}

/** Pools the viewer has something in — a live stake or rewards still to claim. */
export function hasPosition(pool: StakingPool): boolean {
    return pool.user.balance > 0n || pool.user.earned > 0n
}

const FILTER_OF_STATUS: Record<StakingPoolStatus, FarmStatusFilter> = {
    active: 'active',
    pending: 'upcoming',
    ended: 'ended',
    closed: 'ended',
}

export function filterStakingPools(
    pools: readonly StakingPool[],
    filter: FarmStatusFilter,
    nowSeconds: number
): StakingPool[] {
    return pools.filter(
        (p) => filter === 'all' || FILTER_OF_STATUS[getStakingStatus(p.view, nowSeconds)] === filter
    )
}

/** Active pools first, then by staked size — an empty live pool still beats a finished one. */
export function sortStakingPools(pools: readonly StakingPool[], nowSeconds: number): StakingPool[] {
    const rank: Record<StakingPoolStatus, number> = { active: 0, pending: 1, ended: 2, closed: 3 }
    return [...pools].sort((a, b) => {
        const byStatus =
            rank[getStakingStatus(a.view, nowSeconds)] - rank[getStakingStatus(b.view, nowSeconds)]
        if (byStatus !== 0) return byStatus
        return a.view.totalSupply > b.view.totalSupply ? -1 : 1
    })
}
