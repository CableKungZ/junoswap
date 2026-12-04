'use client'

import { useMemo } from 'react'
import { useChainId } from 'wagmi'
import { getDexes } from '@coshi190/juno-moneta-sdk'
import type { Token } from '@/types/token'
import type { DEXType } from '@/lib/dex-meta'
import type { DexQuote } from '@/types/swap'
import type { RouteQuote } from '@/types/routing'
import { percentDiff } from '@/lib/routing-config'
import { useUniV3Quote } from './useUniV3Quote'
import { useUniV2Quote } from './useUniV2Quote'
import { useSwapRouting } from './useSwapRouting'

interface UseMultiDexQuotesParams {
    tokenIn: Token | null
    tokenOut: Token | null
    amountIn: bigint
    enabled?: boolean
}

interface UseMultiDexQuotesResult {
    dexQuotes: Record<DEXType, DexQuote>
    bestQuoteDex: DEXType | null
    isAnyLoading: boolean
    hasAnyQuote: boolean
    priceDifferences: Record<DEXType, number | null>
    bestRoute: RouteQuote | null
    isMultiHop: boolean
    allRoutes: RouteQuote[]
}

export function useMultiDexQuotes({
    tokenIn,
    tokenOut,
    amountIn,
    enabled = true,
}: UseMultiDexQuotesParams): UseMultiDexQuotesResult {
    const chainId = useChainId()
    const routing = useSwapRouting({
        tokenIn,
        tokenOut,
        amountIn,
        enabled,
        preferMultiHop: true,
    })
    const v3Dexs = useMemo(() => getDexes(chainId, 'v3').map((dex) => dex.dexId), [chainId])
    const v2Dexs = useMemo(() => getDexes(chainId, 'v2').map((dex) => dex.dexId), [chainId])
    // Same query keys as the direct quotes inside useSwapRouting, so these are cache hits.
    const v3Result = useUniV3Quote({ tokenIn, tokenOut, amountIn, enabled })
    const v2Result = useUniV2Quote({ tokenIn, tokenOut, amountIn, enabled })
    const quotes: Record<DEXType, DexQuote> = useMemo(() => {
        const results: Record<DEXType, DexQuote> = {}
        const isWrap = !!v3Result.quote && Object.keys(v3Result.quotesByDex).length === 0
        for (const dexId of v3Dexs) {
            const q = v3Result.quotesByDex[dexId]
            const settled = !v3Result.isLoading && (!!v3Result.quote || v3Result.isError)
            results[dexId] = {
                dexId,
                quote: isWrap ? v3Result.quote : (q?.quote ?? null),
                isLoading: v3Result.isLoading,
                isError: !isWrap && settled && !q?.quote,
                error: q?.error ?? (settled && !q?.quote ? v3Result.error : null),
                protocolType: 'v3',
                fee: q?.fee ?? undefined,
                priceImpact: q?.priceImpact,
            }
        }
        for (const dexId of v2Dexs) {
            const q = v2Result.quotes[dexId]
            results[dexId] = {
                dexId,
                quote: q?.quote ?? null,
                isLoading: q?.isLoading ?? false,
                isError: q?.isError ?? false,
                error: q?.error ?? null,
                protocolType: 'v2',
                priceImpact: q?.priceImpact,
            }
        }
        return results
    }, [
        v3Dexs,
        v2Dexs,
        v3Result.quotesByDex,
        v3Result.quote,
        v3Result.isLoading,
        v3Result.isError,
        v3Result.error,
        v2Result.quotes,
    ])
    const quotesWithMultiHop = useMemo(() => {
        const results = { ...quotes }
        if (routing.bestRoute?.route.isMultiHop && routing.bestRoute.quote) {
            const multiHopDexId = routing.bestRoute.dexId
            if (results[multiHopDexId]) {
                const existingQuote = results[multiHopDexId].quote
                if (!existingQuote || routing.bestRoute.quote.amountOut > existingQuote.amountOut) {
                    results[multiHopDexId] = {
                        dexId: multiHopDexId,
                        quote: routing.bestRoute.quote,
                        isLoading: false,
                        isError: false,
                        error: null,
                        protocolType: routing.bestRoute.protocolType as 'v2' | 'v3',
                        priceImpact: routing.bestRoute.priceImpact,
                    }
                }
            }
        }
        return results
    }, [quotes, routing.bestRoute])
    const bestQuoteDex = useMemo(() => {
        const validQuotes = Object.values(quotesWithMultiHop).filter(
            (q) => q.quote && !q.isLoading && !q.isError
        )
        if (validQuotes.length === 0) return null

        const best = validQuotes.sort((a, b) => {
            if (!a.quote || !b.quote) return 0
            return Number(b.quote.amountOut - a.quote.amountOut)
        })[0]
        return best?.dexId ?? null
    }, [quotesWithMultiHop])
    const priceDifferences = useMemo(() => {
        const differences: Record<DEXType, number | null> = {}
        if (!bestQuoteDex) {
            Object.keys(quotesWithMultiHop).forEach((dexId) => {
                differences[dexId] = null
            })
            return differences
        }
        const bestQuote = quotesWithMultiHop[bestQuoteDex]?.quote
        if (!bestQuote) {
            Object.keys(quotesWithMultiHop).forEach((dexId) => {
                differences[dexId] = null
            })
            return differences
        }
        const bestAmountOut = bestQuote.amountOut
        Object.entries(quotesWithMultiHop).forEach(([dexId, dexQuote]) => {
            if (dexQuote.quote && !dexQuote.isLoading && !dexQuote.isError) {
                differences[dexId] = percentDiff(dexQuote.quote.amountOut, bestAmountOut)
            } else {
                differences[dexId] = null
            }
        })
        return differences
    }, [quotesWithMultiHop, bestQuoteDex])
    const isAnyLoading = Object.values(quotesWithMultiHop).some((q) => q.isLoading)
    const hasAnyQuote = Object.values(quotesWithMultiHop).some((q) => q.quote !== null)
    return {
        dexQuotes: quotesWithMultiHop,
        bestQuoteDex,
        isAnyLoading: isAnyLoading || routing.isLoading,
        hasAnyQuote,
        priceDifferences,
        bestRoute: routing.bestRoute,
        isMultiHop: routing.bestRoute?.route.isMultiHop ?? false,
        allRoutes: routing.allRoutes,
    }
}
