import { formatBalance } from './tokens'

/** Price impact (%) at which the card turns amber, and at which the swap needs an explicit ack. */
export const PRICE_IMPACT_WARN = 3
export const PRICE_IMPACT_BLOCK = 15

export type PriceImpactLevel = 'ok' | 'warn' | 'block'

export function priceImpactLevel(impact: number | undefined): PriceImpactLevel {
    if (impact === undefined) return 'ok'
    if (impact >= PRICE_IMPACT_BLOCK) return 'block'
    if (impact >= PRICE_IMPACT_WARN) return 'warn'
    return 'ok'
}

/**
 * What `amountOut` would have been at the route's marginal price, recovered from the SDK's
 * impact figure (it measures impact against a 1/1000-size quote). Bps rounding bounds the error.
 */
export function idealOutFromImpact(amountOut: bigint, impactPct: number): bigint | null {
    const bps = Math.round(impactPct * 100)
    if (bps < 0 || bps >= 10000) return null
    return (amountOut * 10000n) / BigInt(10000 - bps)
}

/**
 * Impact of `amountOut` against the best marginal price among `idealOuts` (each one the full
 * input at some route's marginal price) — how an aggregate route gets a figure at all, since
 * its legs split and cross DEXes and no single pool's price describes it.
 */
export function priceImpactAgainst(
    amountOut: bigint,
    idealOuts: readonly (bigint | null | undefined)[]
): number | undefined {
    let ideal = 0n
    for (const v of idealOuts) if (v && v > ideal) ideal = v
    if (ideal === 0n) return undefined
    if (amountOut >= ideal) return 0
    return Number(((ideal - amountOut) * 10000n) / ideal) / 100
}

/**
 * LP fee (%) of a route, compounded per hop: V3 hops carry their tier (1e-6 units), V2 hops
 * the DEX's flat fee. Undefined when a hop's fee is unknown, rather than guessing one.
 */
export function routeLpFeePercent(
    protocol: 'v2' | 'v3',
    hops: number,
    v3Fees: readonly number[] | undefined,
    v2FeeBps: number | undefined
): number | undefined {
    const perHop =
        protocol === 'v3'
            ? v3Fees
            : v2FeeBps === undefined
              ? undefined
              : Array<number>(hops).fill(v2FeeBps * 100)
    if (!perHop || hops < 1 || perHop.length !== hops) return undefined
    const kept = perHop.reduce((k, f) => k * (1 - f / 1_000_000), 1)
    return (1 - kept) * 100
}

/** Swap + a possible KKUB unwrap tail, padded — what MAX leaves behind for gas on a native input. */
export const NATIVE_GAS_UNITS_RESERVE = 600_000n

/** `percent` of the balance, with the gas reserve taken off a native balance first. */
export function spendableAmount(
    balance: bigint,
    percent: number,
    isNative: boolean,
    gasPrice: bigint | undefined
): bigint {
    const reserve = isNative && gasPrice ? gasPrice * NATIVE_GAS_UNITS_RESERVE : 0n
    const spendable = balance > reserve ? balance - reserve : 0n
    return (spendable * BigInt(percent)) / 100n
}

/** "1 IN = x OUT" from raw amounts; significant digits survive for sub-micro prices. */
export function formatRate(
    amountIn: bigint,
    decimalsIn: number,
    amountOut: bigint,
    decimalsOut: number
): string {
    if (amountIn <= 0n || amountOut <= 0n) return '0'
    const scaled =
        (amountOut * 10n ** BigInt(decimalsIn) * 10n ** 18n) /
        (amountIn * 10n ** BigInt(decimalsOut))
    return formatBalance(scaled, 18)
}

interface UnwrapFlags {
    isApproving: boolean
    isConfirmingApproval: boolean
    isWithdrawing: boolean
    isConfirmingWithdraw: boolean
    isUnwrapping: boolean
}

export interface SwapButtonInput {
    isConnected: boolean
    hasTokens: boolean
    isSameToken: boolean
    amountIn: bigint
    balance: bigint
    /** Quote in flight, or the typed amount hasn't settled through the debounce yet. */
    isQuotePending: boolean
    hasQuote: boolean
    wrapOp: 'wrap' | 'unwrap' | null
    isKubUnwrapDirect: boolean
    unwrap: UnwrapFlags
    needsApproval: boolean
    isApproving: boolean
    isConfirmingApproval: boolean
    isPreparing: boolean
    isExecuting: boolean
    isConfirmingSwap: boolean
    impact: PriceImpactLevel
    impactAcked: boolean
    symbolIn: string
    symbolOut: string
    /** The selected DEX, when it has no route but another DEX does. */
    noRouteDex?: string
}

export interface SwapButtonState {
    label: string
    disabled: boolean
    danger?: boolean
}

function unwrapLabel(u: UnwrapFlags): string {
    if (u.isApproving) return 'Approving KKUB...'
    if (u.isConfirmingApproval) return 'Confirming Approval...'
    if (u.isWithdrawing) return 'Withdrawing KKUB...'
    if (u.isConfirmingWithdraw) return 'Confirming...'
    return 'Unwrapping...'
}

export function getSwapButtonState(s: SwapButtonInput): SwapButtonState {
    const off = (label: string): SwapButtonState => ({ label, disabled: true })
    if (!s.isConnected) return { label: 'Connect Wallet', disabled: false }
    if (!s.hasTokens) return off('Select Tokens')
    if (s.isSameToken) return off('Select Different Tokens')

    // In-flight transactions outrank everything that depends on the inputs.
    if (s.unwrap.isUnwrapping) return off(unwrapLabel(s.unwrap))
    if (s.isApproving) return off('Approving...')
    if (s.isConfirmingApproval) return off('Confirming Approval...')
    if (s.isExecuting) {
        return off(
            s.wrapOp === 'wrap'
                ? 'Wrapping...'
                : s.wrapOp === 'unwrap'
                  ? 'Unwrapping...'
                  : 'Swapping...'
        )
    }
    if (s.isConfirmingSwap) return off('Confirming...')

    if (s.amountIn <= 0n) return off('Enter an Amount')
    if (s.amountIn > s.balance) return off(`Insufficient ${s.symbolIn} Balance`)
    if (s.isQuotePending) return off('Fetching Quote...')

    if (s.isKubUnwrapDirect) return { label: 'Unwrap KKUB', disabled: false }
    if (s.wrapOp) {
        if (s.isPreparing) return off('Simulating...')
        return {
            label: s.wrapOp === 'wrap' ? `Wrap ${s.symbolOut}` : `Unwrap ${s.symbolIn}`,
            disabled: false,
        }
    }
    if (!s.hasQuote) return off(s.noRouteDex ? `No Route on ${s.noRouteDex}` : 'No Route Found')
    if (s.impact === 'block' && !s.impactAcked) return off('Price Impact Too High')
    const danger = s.impact === 'block'
    if (s.needsApproval) return { label: `Approve ${s.symbolIn}`, disabled: false, danger }
    if (s.isPreparing) return off('Simulating...')
    return { label: danger ? 'Swap Anyway' : 'Swap', disabled: false, danger }
}

/** Smallest gain worth suggesting a different stablecoin (a different token, so a higher bar). */
export const MIN_STABLE_SUGGEST_PCT = 0.3
/** Past this, "more stablecoin" more likely means one is off its peg than a better price. */
export const STABLE_PEG_DOUBT_PCT = 3

/** How much more (%) `candidate` pays than `current`, compared after decimals are normalised. */
export function gainPct(
    current: bigint,
    currentDecimals: number,
    candidate: bigint,
    candidateDecimals: number
): number {
    const scale = (v: bigint, d: number) =>
        d <= 18 ? v * 10n ** BigInt(18 - d) : v / 10n ** BigInt(d - 18)
    const a = scale(current, currentDecimals)
    if (a === 0n) return Infinity
    return Number(((scale(candidate, candidateDecimals) - a) * 1_000_000n) / a) / 10_000
}

/**
 * The stablecoin worth suggesting instead of the current one, if any: the highest output that
 * beats it by MIN_STABLE_SUGGEST_PCT, valuing every stable at $1. pegDoubt flags a gain big
 * enough that the $1 assumption is the likelier explanation.
 */
export function pickBetterStable<T extends { amountOut: bigint; decimals: number }>(
    current: bigint,
    currentDecimals: number,
    alternatives: readonly T[]
): { alt: T; gain: number; pegDoubt: boolean } | null {
    let best: { alt: T; gain: number } | null = null
    for (const alt of alternatives) {
        const gain = gainPct(current, currentDecimals, alt.amountOut, alt.decimals)
        if (gain >= MIN_STABLE_SUGGEST_PCT && (!best || gain > best.gain)) best = { alt, gain }
    }
    return best && { ...best, pegDoubt: best.gain > STABLE_PEG_DOUBT_PCT }
}

/**
 * Another stablecoin to show for one DEX: its best output among `alts`, unless that pays less
 * than `current` (what the selected stablecoin already gets), since then it is never worth it.
 */
export function bestAltForDex<T extends { decimals: number }>(
    alts: readonly { token: T; byDex: Record<string, bigint> }[],
    dexId: string,
    current: { amountOut: bigint; decimals: number } | null
): { token: T; amountOut: bigint } | null {
    let best: { token: T; amountOut: bigint } | null = null
    for (const a of alts) {
        const out = a.byDex[dexId]
        if (!out) continue
        if (!best || gainPct(best.amountOut, best.token.decimals, out, a.token.decimals) > 0) {
            best = { token: a.token, amountOut: out }
        }
    }
    if (
        best &&
        current &&
        gainPct(current.amountOut, current.decimals, best.amountOut, best.token.decimals) < 0
    ) {
        return null
    }
    return best
}
