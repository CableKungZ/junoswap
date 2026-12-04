import { computePoolPrice } from '@/lib/tick-math'

export interface FallbackPool {
    token0: string
    token1: string
    sqrtPriceX96: bigint
    /** Active (in-range) liquidity. */
    liquidity: bigint
}

/**
 * Least USD on the priced side of a pool's active liquidity before its spot price is trusted.
 * Blocks empty and dust pools, not deliberate manipulation.
 * ponytail: flat floor; raise it, or weigh by depth, if fallback prices start getting gamed.
 */
export const MIN_FALLBACK_DEPTH_USD = 1

/**
 * USD prices for tokens the indexer has no price for, read from the spot price of a V3 pool that
 * pairs them with an already-priced token. One hop only, and the deepest qualifying pool wins.
 */
export function poolFallbackPrices(
    pools: readonly FallbackPool[],
    prices: ReadonlyMap<string, number>,
    decimalsOf: (address: string) => number | undefined,
    minDepthUsd = MIN_FALLBACK_DEPTH_USD
): Map<string, number> {
    const best = new Map<string, { price: number; depth: number }>()

    for (const pool of pools) {
        if (pool.sqrtPriceX96 === 0n || pool.liquidity === 0n) continue
        const t0 = pool.token0.toLowerCase()
        const t1 = pool.token1.toLowerCase()
        const p0 = prices.get(t0)
        const p1 = prices.get(t1)
        if ((p0 === undefined) === (p1 === undefined)) continue

        const d0 = decimalsOf(t0)
        const d1 = decimalsOf(t1)
        if (d0 === undefined || d1 === undefined) continue
        // token1 per token0, in whole units.
        const spot = computePoolPrice({
            sqrtPriceX96: pool.sqrtPriceX96,
            decimals0: d0,
            decimals1: d1,
        })
        if (!(spot > 0) || !Number.isFinite(spot)) continue

        // Virtual reserves of the active liquidity: L / sqrtP of token0, L * sqrtP of token1.
        const known = p0 !== undefined ? t0 : t1
        const knownPrice = (p0 ?? p1)!
        const knownRaw =
            known === t0
                ? (pool.liquidity << 96n) / pool.sqrtPriceX96
                : (pool.liquidity * pool.sqrtPriceX96) >> 96n
        const depth = (Number(knownRaw) / 10 ** (known === t0 ? d0 : d1)) * knownPrice
        if (!(depth >= minDepthUsd)) continue

        const target = known === t0 ? t1 : t0
        const price = known === t0 ? knownPrice / spot : knownPrice * spot
        const current = best.get(target)
        if (!current || depth > current.depth) best.set(target, { price, depth })
    }

    return new Map([...best].map(([address, { price }]) => [address, price]))
}
