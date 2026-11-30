import { describe, it, expect } from 'vitest'
import {
    SECONDS_PER_YEAR,
    aprPercent,
    farmRewardPerSecond,
    farmSharedLiquidity,
    fullRangeAmounts,
    liquidityRewardPerSecond,
    positionValueUsd,
} from '@/services/mining/farm-metrics'
import type { Incentive } from '@/types/earn'

const NOW = 1_700_000_000
const DAY = 86_400
const E18 = 10n ** 18n

function farm(overrides: Partial<Incentive> = {}): Incentive {
    return {
        program: 'v3',
        startTime: NOW - 50 * DAY,
        endTime: NOW + 50 * DAY,
        totalRewardUnclaimed: 100n * E18,
        totalSecondsClaimedX128: 0n,
        rewardTokenInfo: { decimals: 18 },
        ...overrides,
    } as Incentive
}

describe('positionValueUsd', () => {
    it('sums both sides at their own decimals', () => {
        // 2 KKUB at $1.50 + 3 KUSDT (6 decimals) at $1.00
        expect(positionValueUsd(2n * E18, 18, 1.5, 3_000_000n, 6, 1)).toBeCloseTo(6)
    })

    it('returns null when either side is unpriced, rather than understating', () => {
        expect(positionValueUsd(E18, 18, 1, E18, 18, undefined)).toBeNull()
        expect(positionValueUsd(E18, 18, undefined, E18, 18, 1)).toBeNull()
    })
})

describe('farmRewardPerSecond', () => {
    it('does not speed up as a v3 farm ages with nobody claiming', () => {
        // Half way through, what stakers accrued is still unclaimed; 100 tokens over 100 days stays 1 a day.
        expect(farmRewardPerSecond(farm(), NOW) * DAY).toBeCloseTo(1)
        expect(farmRewardPerSecond(farm(), NOW + 49 * DAY) * DAY).toBeCloseTo(1)
    })

    it('keeps a v3 farm at the same rate after stakers claim', () => {
        // Claimed seconds shrink the denominator along with the reward that left.
        const claimed = farm({
            totalRewardUnclaimed: 90n * E18,
            totalSecondsClaimedX128: BigInt(10 * DAY) << 128n,
        })
        expect(farmRewardPerSecond(claimed, NOW) * DAY).toBeCloseTo(1)
    })

    it('drips a juno-v3 farm at totalReward over its whole run, whatever was claimed', () => {
        const juno = farm({ program: 'juno-v3', totalReward: 200n * E18, totalRewardUnclaimed: 1n })
        expect(farmRewardPerSecond(juno, NOW) * DAY).toBeCloseTo(2)
    })

    it('pays nothing once the farm is over', () => {
        expect(farmRewardPerSecond(farm(), NOW + 50 * DAY)).toBe(0)
    })
})

describe('liquidityRewardPerSecond', () => {
    it('shares a pool-wide farm with liquidity that is not staked', () => {
        const shared = farmSharedLiquidity(farm({ stakedLiquidity: 10n }), 1000n)
        expect(liquidityRewardPerSecond(1, 10n, shared)).toBeCloseTo(0.01)
    })

    it('shares a staked-only farm between stakers alone', () => {
        const juno = farm({ program: 'juno-v3', stakedLiquidity: 20n })
        expect(liquidityRewardPerSecond(1, 10n, farmSharedLiquidity(juno, 1000n))).toBeCloseTo(0.5)
    })

    it('never exceeds the farm, and pays nothing against an empty pool', () => {
        expect(liquidityRewardPerSecond(1, 10n, 5n)).toBe(1)
        expect(liquidityRewardPerSecond(1, 10n, 0n)).toBe(0)
    })
})

describe('fullRangeAmounts', () => {
    it('holds equal value on both sides at the current price', () => {
        // price 4 token1 per token0: sqrtPrice 2
        const { amount0, amount1 } = fullRangeAmounts(1000n, 2n << 96n)
        expect([amount0, amount1]).toEqual([500n, 2000n])
    })
})

describe('aprPercent', () => {
    it('annualises against the value earning it', () => {
        expect(aprPercent(1, 2, SECONDS_PER_YEAR)).toBeCloseTo(200)
    })

    it('has no answer without a price or a value', () => {
        expect(aprPercent(1, undefined, 100)).toBeUndefined()
        expect(aprPercent(1, 1, 0)).toBeUndefined()
        expect(aprPercent(1, 1, null)).toBeUndefined()
    })
})
