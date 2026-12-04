'use client'

import { useMemo } from 'react'
import { usePublicClient } from 'wagmi'
import { useQueries } from '@tanstack/react-query'
import type { Address } from 'viem'
import { getV2Quotes, getV3Quotes } from '@coshi190/juno-moneta-sdk'
import type { Token } from '@/types/token'
import {
    INTERMEDIARY_TOKENS,
    MAX_HOPS,
    QUOTE_REFRESH_MS,
    getIntermediaryTokens,
} from '@/lib/routing-config'
import { findTokenByAddress, getSwapAddress } from '@/lib/tokens'

export interface StablecoinQuote {
    token: Token
    /** Best output over every DEX. */
    amountOut: bigint
    /** Best output per DEX, direct or multihop, for listing it next to that DEX. */
    byDex: Record<string, bigint>
}

/**
 * When the output is a stablecoin, what the same input buys in each of the chain's other
 * stablecoins, per DEX (direct or multihop). Nothing is queried for other outputs.
 */
export function useStablecoinAlternatives({
    tokenIn,
    tokenOut,
    amountIn,
    enabled,
}: {
    tokenIn: Token | null
    tokenOut: Token | null
    amountIn: bigint
    enabled: boolean
}): StablecoinQuote[] {
    const chainId = tokenIn?.chainId ?? 0
    const client = usePublicClient({ chainId })

    const others = useMemo(() => {
        const stables = INTERMEDIARY_TOKENS[chainId]?.stables ?? []
        const out = tokenOut?.address.toLowerCase()
        if (!out || !stables.some((s) => s.toLowerCase() === out)) return []
        return stables
            .filter(
                (s) => s.toLowerCase() !== out && s.toLowerCase() !== tokenIn?.address.toLowerCase()
            )
            .map((s) => findTokenByAddress(chainId, s))
            .filter((t): t is Token => !!t)
    }, [chainId, tokenIn?.address, tokenOut?.address])

    const results = useQueries({
        queries: others.map((alt) => ({
            queryKey: ['stable-alt', chainId, tokenIn?.address, alt.address, amountIn.toString()],
            queryFn: async () => {
                // Same address forms the V3 / V2 quote hooks pass.
                const connectors = getIntermediaryTokens(chainId)
                const [v3, v2] = await Promise.all([
                    getV3Quotes(client!, {
                        chainId,
                        tokenIn: getSwapAddress(tokenIn!.address as Address, chainId),
                        tokenOut: getSwapAddress(alt.address as Address, chainId),
                        amountIn,
                        connectors,
                        maxHops: MAX_HOPS,
                    }).catch(() => []),
                    getV2Quotes(client!, {
                        chainId,
                        tokenIn: tokenIn!.address as Address,
                        tokenOut: alt.address as Address,
                        amountIn,
                        connectors,
                        maxHops: MAX_HOPS,
                    }).catch(() => []),
                ])
                const byDex: Record<string, bigint> = {}
                for (const o of [...v3, ...v2]) {
                    if (o.quote && o.quote.amountOut > (byDex[o.dexId] ?? 0n)) {
                        byDex[o.dexId] = o.quote.amountOut
                    }
                }
                return byDex
            },
            enabled: enabled && !!client && !!tokenIn && amountIn > 0n,
            staleTime: 0,
            refetchInterval: QUOTE_REFRESH_MS,
        })),
    })

    return others.flatMap((token, i) => {
        const byDex = results[i]?.data
        if (!byDex) return []
        const amountOut = Object.values(byDex).reduce((a, b) => (b > a ? b : a), 0n)
        return amountOut > 0n ? [{ token, amountOut, byDex }] : []
    })
}
