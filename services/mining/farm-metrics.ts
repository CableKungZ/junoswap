import type { Incentive } from '@/types/earn'

export const SECONDS_PER_YEAR = 31_536_000

const Q128 = 2n ** 128n

/**
 * USD value of one position's underlying tokens. Null unless both sides are priced — summing only
 * the priced side would understate TVL, which in turn overstates APR.
 */
export function positionValueUsd(
    amount0: bigint,
    decimals0: number,
    price0: number | undefined,
    amount1: bigint,
    decimals1: number,
    price1: number | undefined
): number | null {
    if (price0 === undefined || price1 === undefined) return null
    const value =
        (Number(amount0) / 10 ** decimals0) * price0 + (Number(amount1) / 10 ** decimals1) * price1
    return Number.isFinite(value) ? value : null
}

/** What a full-range position of this liquidity holds at the pool's current price. */
export function fullRangeAmounts(
    liquidity: bigint,
    sqrtPriceX96: bigint
): { amount0: bigint; amount1: bigint } {
    if (sqrtPriceX96 === 0n) return { amount0: 0n, amount1: 0n }
    return {
        amount0: (liquidity << 96n) / sqrtPriceX96,
        amount1: (liquidity * sqrtPriceX96) >> 96n,
    }
}

/**
 * Reward tokens the farm pays per second to the whole liquidity it is shared between, in whole
 * units. Mirrors each staker's own RewardMath:
 * - v3 spreads what is unclaimed over every liquidity-second not yet claimed — counted from the
 *   start, not from now, because what current stakers have accrued is still in the unclaimed pot.
 * - juno-v3 drips totalReward / duration, fixed for the life of the farm.
 */
export function farmRewardPerSecond(incentive: Incentive, now: number): number {
    const duration = incentive.endTime - incentive.startTime
    if (now >= incentive.endTime || duration <= 0) return 0
    const unit = 10 ** incentive.rewardTokenInfo.decimals

    if (incentive.program === 'juno-v3') {
        return Number(incentive.totalReward ?? 0n) / unit / duration
    }
    const unclaimedSecondsX128 = BigInt(duration) * Q128 - incentive.totalSecondsClaimedX128
    if (unclaimedSecondsX128 <= 0n) return 0
    const unclaimedSeconds = Number(unclaimedSecondsX128) / Number(Q128)
    return Number(incentive.totalRewardUnclaimed) / unit / unclaimedSeconds
}

/** The liquidity a staked position competes with: the whole pool's, or only what is staked. */
export function farmSharedLiquidity(incentive: Incentive, poolLiquidity: bigint): bigint {
    return incentive.program === 'juno-v3' ? (incentive.stakedLiquidity ?? 0n) : poolLiquidity
}

/** One in-range position's cut of the farm, in whole reward tokens per second. */
export function liquidityRewardPerSecond(
    farmPerSecond: number,
    liquidity: bigint,
    sharedLiquidity: bigint
): number {
    if (sharedLiquidity <= 0n) return 0
    // The indexed pool can trail a fresh stake, and nobody earns more than the whole farm.
    return farmPerSecond * Math.min(1, Number(liquidity) / Number(sharedLiquidity))
}

/** Percent per year; undefined where there is nothing to divide by. */
export function aprPercent(
    rewardPerSecond: number,
    rewardPriceUsd: number | undefined,
    valueUsd: number | null | undefined
): number | undefined {
    if (rewardPriceUsd === undefined || valueUsd == null || valueUsd <= 0) return undefined
    const apr = ((rewardPerSecond * SECONDS_PER_YEAR * rewardPriceUsd) / valueUsd) * 100
    return Number.isFinite(apr) ? apr : undefined
}
