'use client'

import { useMemo } from 'react'
import { usePublicClient } from 'wagmi'
import { useQuery } from '@tanstack/react-query'
import { zeroAddress, type Address } from 'viem'
import { getV2Quotes, getDexes } from '@coshi190/juno-moneta-sdk'
import type { Token } from '@/types/token'
import type { DEXType } from '@/lib/dex-meta'
import type { QuoteResult } from '@/types/swap'
import { isSameToken, getWrapOperation, wrapQuoteResult } from '@/lib/tokens'
import { QUOTE_REFRESH_MS } from '@/lib/routing-config'

interface UseUniV2QuoteParams {
    tokenIn: Token | null
    tokenOut: Token | null
    amountIn: bigint
    enabled?: boolean
    dexId?: DEXType | DEXType[]
}

interface DexQuoteResult {
    quote: QuoteResult | null
    isLoading: boolean
    isError: boolean
    error: Error | null
    priceImpact?: number
}

interface UseUniV2QuoteResult {
    quotes: Record<DEXType, DexQuoteResult>
    isLoading: boolean
    primaryDexId: DEXType | null
}

export function useUniV2Quote({
    tokenIn,
    tokenOut,
    amountIn,
    enabled = true,
    dexId,
}: UseUniV2QuoteParams): UseUniV2QuoteResult {
    const chainId = tokenIn?.chainId ?? tokenOut?.chainId ?? 1
    const client = usePublicClient({ chainId })

    const requestedDexIds = useMemo(() => {
        if (!tokenIn) return []
        const enabled = getDexes(chainId, 'v2').map((dex) => dex.dexId)
        if (dexId === undefined) return enabled
        return [dexId].flat().filter((id) => enabled.includes(id))
    }, [dexId, tokenIn, chainId])

    const wrapOperation = useMemo(() => getWrapOperation(tokenIn, tokenOut), [tokenIn, tokenOut])

    const tokenInAddress = tokenIn ? (tokenIn.address as Address) : zeroAddress
    const tokenOutAddress = tokenOut ? (tokenOut.address as Address) : zeroAddress

    const isReadyForQuote =
        enabled &&
        !!client &&
        !!tokenIn &&
        !!tokenOut &&
        amountIn > 0n &&
        requestedDexIds.length > 0 &&
        tokenIn.chainId === tokenOut.chainId &&
        !isSameToken(tokenIn, tokenOut) &&
        !wrapOperation

    const quoteQuery = useQuery({
        // Always all DEXes: requestedDexIds filters client-side, so callers share one request.
        queryKey: ['v2-quotes', chainId, tokenInAddress, tokenOutAddress, amountIn.toString()],
        queryFn: () =>
            getV2Quotes(client!, {
                chainId,
                tokenIn: tokenInAddress,
                tokenOut: tokenOutAddress,
                amountIn,
                connectors: [],
                maxHops: 1,
                withPriceImpact: true,
            }),
        enabled: isReadyForQuote,
        staleTime: 0,
        refetchInterval: QUOTE_REFRESH_MS,
    })

    const quotes: Record<DEXType, DexQuoteResult> = useMemo(() => {
        const results: Record<DEXType, DexQuoteResult> = {}

        if (wrapOperation && amountIn > 0n) {
            const wrapQuote = wrapQuoteResult(amountIn, wrapOperation)
            for (const id of requestedDexIds) {
                results[id] = { quote: wrapQuote, isLoading: false, isError: false, error: null }
            }
            return results
        }

        const data = quoteQuery.data

        for (const id of requestedDexIds) {
            const outcome = data?.find((o) => o.dexId === id)

            if (!outcome) {
                results[id] = {
                    quote: null,
                    isLoading: quoteQuery.isLoading,
                    isError: quoteQuery.isSuccess,
                    error: quoteQuery.isSuccess
                        ? new Error(`No pair found for ${tokenIn?.symbol}/${tokenOut?.symbol}`)
                        : (quoteQuery.error as Error | null),
                }
                continue
            }

            if (outcome.error) {
                results[id] = { quote: null, isLoading: false, isError: true, error: outcome.error }
            } else {
                results[id] = {
                    quote: outcome.quote,
                    isLoading: false,
                    isError: false,
                    error: null,
                    priceImpact: outcome.priceImpact,
                }
            }
        }
        return results
    }, [
        wrapOperation,
        amountIn,
        requestedDexIds,
        quoteQuery.data,
        quoteQuery.isLoading,
        quoteQuery.isSuccess,
        quoteQuery.error,
        tokenIn?.symbol,
        tokenOut?.symbol,
    ])

    const isLoading = wrapOperation ? false : isReadyForQuote && quoteQuery.isLoading

    // The DEX with the best output among the ones that resolved, not just the first one
    // requested — a plain "requestedDexIds[0]" here would pick registry order over price,
    // silently excluding the actual best V2 DEX from every downstream routing decision.
    const primaryDexId = useMemo(() => {
        let best: DEXType | null = null
        let bestAmountOut: bigint | null = null
        for (const id of requestedDexIds) {
            const out = quotes[id]?.quote?.amountOut
            if (out === undefined) continue
            if (bestAmountOut === null || out > bestAmountOut) {
                best = id
                bestAmountOut = out
            }
        }
        return best ?? requestedDexIds[0] ?? null
    }, [quotes, requestedDexIds])

    return {
        quotes,
        isLoading,
        primaryDexId,
    }
}
