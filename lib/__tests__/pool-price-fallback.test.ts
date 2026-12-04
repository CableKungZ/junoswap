import { describe, expect, it } from 'vitest'
import { poolFallbackPrices } from '@/lib/pool-price-fallback'

const CMM = '0x9b005000a10ac871947d99001345b01c1cef2790'
const SHK = '0xf27df35ead39e2aed24cc05c52db303ef4c4aa83'
const KUB = '0x67ebd850304c70d983b2d1b93ea79c7cd6c3f6b5'

// CMM/SHK 1% on chain 96 as read on-chain: 58,692.73 SHK per CMM, ~$0.4–0.6 of CMM in range.
const SPOT = 58692.733
const CMM_SHK = {
    token0: CMM,
    token1: SHK,
    sqrtPriceX96: 19194276681438461584385365381638n,
    liquidity: 2449489742783178098197610n,
}
const decimals = () => 18

describe('poolFallbackPrices', () => {
    it('prices token1 from a priced token0', () => {
        const prices = poolFallbackPrices([CMM_SHK], new Map([[CMM, 0.0000556]]), decimals, 0.5)
        expect(prices.get(SHK)! / (0.0000556 / SPOT)).toBeCloseTo(1, 6)
    })

    it('prices token0 from a priced token1', () => {
        const prices = poolFallbackPrices([CMM_SHK], new Map([[SHK, 1e-9]]), decimals, 0.5)
        expect(prices.get(CMM)! / (1e-9 * SPOT)).toBeCloseTo(1, 6)
    })

    it('skips a pool shallower than the floor', () => {
        const prices = poolFallbackPrices([CMM_SHK], new Map([[CMM, 0.0000556]]), decimals, 1)
        expect(prices.size).toBe(0)
    })

    it('skips pools where both or neither side is priced, and empty pools', () => {
        const both = new Map([
            [CMM, 1],
            [SHK, 1],
        ])
        expect(poolFallbackPrices([CMM_SHK], both, decimals, 0).size).toBe(0)
        expect(poolFallbackPrices([CMM_SHK], new Map(), decimals, 0).size).toBe(0)
        const empty = { ...CMM_SHK, liquidity: 0n }
        expect(poolFallbackPrices([empty], new Map([[CMM, 1]]), decimals, 0).size).toBe(0)
    })

    it('takes the deepest pool when several can price the token', () => {
        const shallow = { ...CMM_SHK }
        const deep = { ...CMM_SHK, token0: KUB, liquidity: CMM_SHK.liquidity * 100n }
        const prices = poolFallbackPrices(
            [shallow, deep],
            new Map([
                [CMM, 0.0000556],
                [KUB, 0.44],
            ]),
            decimals,
            0
        )
        expect(prices.get(SHK)! / (0.44 / SPOT)).toBeCloseTo(1, 6)
    })
})
