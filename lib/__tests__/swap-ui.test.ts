import { describe, it, expect } from 'vitest'
import {
    formatRate,
    getSwapButtonState,
    priceImpactLevel,
    spendableAmount,
    NATIVE_GAS_UNITS_RESERVE,
    type SwapButtonInput,
} from '@/lib/swap-ui'

const E18 = 10n ** 18n

describe('spendableAmount', () => {
    it('leaves a gas reserve on a native balance only', () => {
        const gasPrice = 10n ** 9n
        const reserve = gasPrice * NATIVE_GAS_UNITS_RESERVE
        expect(spendableAmount(E18, 100, true, gasPrice)).toBe(E18 - reserve)
        expect(spendableAmount(E18, 100, false, gasPrice)).toBe(E18)
    })

    it('takes the percentage after the reserve, and never goes negative', () => {
        expect(spendableAmount(1000n, 50, false, undefined)).toBe(500n)
        expect(spendableAmount(10n, 100, true, 1n)).toBe(0n)
    })
})

describe('formatRate', () => {
    it('keeps significant digits for sub-micro prices instead of rounding to 0', () => {
        // 1,000,000,000 IN (18 dp) -> 0.5 OUT (6 dp) = 5e-10 per IN
        const rate = formatRate(10n ** 9n * E18, 18, 500_000n, 6)
        expect(rate).not.toBe('0')
        expect(rate).toMatch(/^0\.0+5/)
    })

    it('normalises across decimals', () => {
        expect(formatRate(2n * E18, 18, 6_000_000n, 6)).toBe('3')
    })

    it('returns 0 for an empty side', () => {
        expect(formatRate(0n, 18, 1n, 18)).toBe('0')
    })
})

describe('priceImpactLevel', () => {
    it('grades by threshold', () => {
        expect(priceImpactLevel(undefined)).toBe('ok')
        expect(priceImpactLevel(2.99)).toBe('ok')
        expect(priceImpactLevel(3)).toBe('warn')
        expect(priceImpactLevel(15)).toBe('block')
    })
})

const base: SwapButtonInput = {
    isConnected: true,
    hasTokens: true,
    isSameToken: false,
    amountIn: E18,
    balance: 2n * E18,
    isQuotePending: false,
    hasQuote: true,
    wrapOp: null,
    isKubUnwrapDirect: false,
    unwrap: {
        isApproving: false,
        isConfirmingApproval: false,
        isWithdrawing: false,
        isConfirmingWithdraw: false,
        isUnwrapping: false,
    },
    needsApproval: false,
    isApproving: false,
    isConfirmingApproval: false,
    isPreparing: false,
    isExecuting: false,
    isConfirmingSwap: false,
    impact: 'ok',
    impactAcked: false,
    symbolIn: 'KUB',
    symbolOut: 'KUSDT',
}
const state = (o: Partial<SwapButtonInput>) => getSwapButtonState({ ...base, ...o })

describe('getSwapButtonState', () => {
    it('lets a disconnected user connect even with an amount above their (zero) balance', () => {
        expect(state({ isConnected: false, balance: 0n })).toEqual({
            label: 'Connect Wallet',
            disabled: false,
        })
    })

    it('says why it is disabled', () => {
        expect(state({ amountIn: 0n })).toMatchObject({ label: 'Enter an Amount', disabled: true })
        expect(state({ amountIn: 3n * E18 })).toMatchObject({
            label: 'Insufficient KUB Balance',
            disabled: true,
        })
        expect(state({ hasQuote: false })).toMatchObject({
            label: 'No Route Found',
            disabled: true,
        })
        expect(state({ isQuotePending: true }).disabled).toBe(true)
    })

    it('blocks a second click while the swap is confirming', () => {
        expect(state({ isConfirmingSwap: true })).toMatchObject({ disabled: true })
    })

    it('shows the in-flight step over a balance that dropped mid-flow', () => {
        expect(state({ isExecuting: true, balance: 0n }).label).toBe('Swapping...')
    })

    it('requires an ack for a blocking price impact, then marks the swap as dangerous', () => {
        expect(state({ impact: 'block' })).toMatchObject({ disabled: true })
        expect(state({ impact: 'block', impactAcked: true })).toEqual({
            label: 'Swap Anyway',
            disabled: false,
            danger: true,
        })
    })

    it('asks for approval before swapping', () => {
        expect(state({ needsApproval: true }).label).toBe('Approve KUB')
    })

    it('labels wrap and unwrap without needing a DEX quote', () => {
        expect(state({ wrapOp: 'wrap', hasQuote: false }).label).toBe('Wrap KUSDT')
        expect(state({ isKubUnwrapDirect: true, hasQuote: false }).label).toBe('Unwrap KKUB')
    })
})

describe('aggregate price impact', () => {
    it('recovers the marginal-price output from a route impact', async () => {
        const { idealOutFromImpact } = await import('@/lib/swap-ui')
        expect(idealOutFromImpact(9000n, 10)).toBe(10000n)
        expect(idealOutFromImpact(9000n, 100)).toBeNull()
    })

    it('measures against the best reference and never goes negative', async () => {
        const { priceImpactAgainst } = await import('@/lib/swap-ui')
        expect(priceImpactAgainst(9000n, [9500n, 10000n, null])).toBe(10)
        expect(priceImpactAgainst(11000n, [10000n])).toBe(0)
        expect(priceImpactAgainst(9000n, [null, undefined])).toBeUndefined()
    })
})

describe('routeLpFeePercent', () => {
    it('uses the V3 tier per hop and compounds across hops', async () => {
        const { routeLpFeePercent } = await import('@/lib/swap-ui')
        expect(routeLpFeePercent('v3', 1, [3000], undefined)).toBeCloseTo(0.3)
        expect(routeLpFeePercent('v3', 2, [3000, 500], undefined)).toBeCloseTo(0.34985, 4)
    })

    it("uses the V2 DEX's flat fee on every hop", async () => {
        const { routeLpFeePercent } = await import('@/lib/swap-ui')
        expect(routeLpFeePercent('v2', 1, undefined, 25)).toBeCloseTo(0.25)
        expect(routeLpFeePercent('v2', 2, undefined, 30)).toBeCloseTo(0.5991, 4)
    })

    it('reports nothing rather than guessing an unknown fee', async () => {
        const { routeLpFeePercent } = await import('@/lib/swap-ui')
        expect(routeLpFeePercent('v2', 1, undefined, undefined)).toBeUndefined()
        expect(routeLpFeePercent('v3', 2, [3000], undefined)).toBeUndefined()
    })
})

describe('suggestions', () => {
    it('names the selected DEX when it has no route but another does', () => {
        expect(state({ hasQuote: false, noRouteDex: 'Kublerx' }).label).toBe('No Route on Kublerx')
    })

    it('compares outputs across different decimals', async () => {
        const { gainPct } = await import('@/lib/swap-ui')
        // 1.000000 (6 dp) vs 1.005 (18 dp) = +0.5%
        expect(gainPct(1_000_000n, 6, 1_005_000_000_000_000_000n, 18)).toBeCloseTo(0.5, 6)
    })

    it('suggests the best stable only past the threshold, and doubts a large gain', async () => {
        const { pickBetterStable } = await import('@/lib/swap-ui')
        const alts = [
            { id: 'usdt', amountOut: 1_002_000n, decimals: 6 }, // +0.2%: below the bar
            { id: 'usdce', amountOut: 1_007_000n, decimals: 6 }, // +0.7%
        ]
        expect(pickBetterStable(1_000_000n, 6, alts)).toMatchObject({
            alt: { id: 'usdce' },
            pegDoubt: false,
        })
        expect(pickBetterStable(1_000_000n, 6, [alts[0]!])).toBeNull()
        expect(
            pickBetterStable(1_000_000n, 6, [{ id: 'x', amountOut: 1_050_000n, decimals: 6 }])
        ).toMatchObject({ pegDoubt: true })
    })
})

describe('bestAltForDex', () => {
    const KUSDT = { symbol: 'KUSDT', decimals: 18 }
    const USDT = { symbol: 'USDT', decimals: 6 }
    const USDCE = { symbol: 'USDC.e', decimals: 6 }
    const e18 = (n: number) => BigInt(Math.round(n * 1e6)) * 10n ** 12n
    const e6 = (n: number) => BigInt(Math.round(n * 1e6))

    it('hides an alt that pays less than the current route (the 100k KUB case)', async () => {
        const { bestAltForDex } = await import('@/lib/swap-ui')
        const alts = [{ token: KUSDT, byDex: { junoswap: e18(18320.94) } }]
        expect(bestAltForDex(alts, 'junoswap', { amountOut: e6(40573.62), decimals: 6 })).toBeNull()
    })

    it('shows the alt that beats current, comparing across 6 and 18 decimals', async () => {
        const { bestAltForDex } = await import('@/lib/swap-ui')
        const alts = [{ token: USDT, byDex: { kublerx: e6(0.467998) } }]
        expect(bestAltForDex(alts, 'kublerx', { amountOut: e18(0.467897), decimals: 18 })).toEqual({
            token: USDT,
            amountOut: e6(0.467998),
        })
    })

    it('picks the highest of several stables on that DEX, ignoring other DEXes', async () => {
        const { bestAltForDex } = await import('@/lib/swap-ui')
        const alts: { token: typeof USDT; byDex: Record<string, bigint> }[] = [
            { token: USDT, byDex: { kublerx: e6(1.01), udonswap: e6(9) } },
            { token: USDCE, byDex: { kublerx: e6(1.02) } },
            { token: KUSDT, byDex: { kublerx: e18(1.015) } },
        ]
        expect(bestAltForDex(alts, 'kublerx', null)?.token).toBe(USDCE)
        expect(bestAltForDex(alts, 'ponder', null)).toBeNull()
    })

    it('shows any alt when the selected stable has no route anywhere', async () => {
        const { bestAltForDex } = await import('@/lib/swap-ui')
        const alts = [{ token: KUSDT, byDex: { diamon: e18(0.1) } }]
        expect(bestAltForDex(alts, 'diamon', null)?.amountOut).toBe(e18(0.1))
    })
})
