'use client'

import { usePublicClient } from 'wagmi'
import { useQuery } from '@tanstack/react-query'
import { type Address } from 'viem'
import { getAggregatePlan, getV2Quotes, getV3Quotes } from '@coshi190/juno-moneta-sdk'
import type { Token } from '@/types/token'
import type { RouteQuote } from '@/types/routing'
import {
    getIntermediaryTokens,
    MIN_AGG_IMPROVEMENT_BPS,
    QUOTE_REFRESH_MS,
} from '@/lib/routing-config'

interface UseAggregatePlanParams {
    tokenIn: Token | null
    tokenOut: Token | null
    amountIn: bigint
    allRoutes: RouteQuote[]
    enabled?: boolean
}

export function useAggregatePlan({
    tokenIn,
    tokenOut,
    amountIn,
    allRoutes,
    enabled = true,
}: UseAggregatePlanParams) {
    const chainId = tokenIn?.chainId ?? 0
    const client = usePublicClient({ chainId })

    const isReady = enabled && !!client && !!tokenIn && !!tokenOut && amountIn > 0n

    const query = useQuery({
        queryKey: [
            'aggregate-plan',
            chainId,
            tokenIn?.address,
            tokenOut?.address,
            amountIn.toString(),
            allRoutes.length,
            MIN_AGG_IMPROVEMENT_BPS,
        ],
        queryFn: () =>
            getAggregatePlan(client!, {
                chainId,
                tokenIn: tokenIn!.address as Address,
                tokenOut: tokenOut!.address as Address,
                amountIn,
                routes: allRoutes,
                connectors: getIntermediaryTokens(chainId),
                marginBps: MIN_AGG_IMPROVEMENT_BPS,
            }),
        enabled: isReady,
        staleTime: 0,
        refetchInterval: QUOTE_REFRESH_MS,
    })

    return query.data ?? null
}

type AggregatePlan = NonNullable<ReturnType<typeof useAggregatePlan>>['plan']

/**
 * The plan's own pools quoted at 1/1000 of each leg, hop by hop: the marginal price of exactly
 * the pools the trade uses, to measure its price impact against.
 */
export function useAggregateReferenceOut(plan: AggregatePlan | null, chainId: number) {
    const client = usePublicClient({ chainId })
    const legs = plan?.legs ?? []
    const query = useQuery({
        queryKey: [
            'aggregate-plan',
            'reference',
            chainId,
            legs.map((l) => [
                l.amountIn.toString(),
                l.hops.map((h) => `${h.dexId}:${h.tokenIn}:${h.tokenOut}:${h.fee ?? ''}`),
            ]),
        ],
        queryFn: async () => {
            const outs = await Promise.all(
                legs.map(async (leg) => {
                    let amount = leg.amountIn / 1000n
                    for (const hop of leg.hops) {
                        if (amount === 0n) return null
                        const params = {
                            chainId,
                            tokenIn: hop.tokenIn,
                            tokenOut: hop.tokenOut,
                            amountIn: amount,
                            connectors: [],
                            maxHops: 1,
                        }
                        const match =
                            hop.protocol === 'v3'
                                ? (await getV3Quotes(client!, params)).find(
                                      (o) => o.dexId === hop.dexId && o.fees[0] === hop.fee
                                  )
                                : (await getV2Quotes(client!, params)).find(
                                      (o) => o.dexId === hop.dexId
                                  )
                        if (!match?.quote) return null
                        amount = match.quote.amountOut
                    }
                    return amount
                })
            )
            if (outs.some((o) => o === null)) return null
            return {
                amountIn: legs.reduce((sum, l) => sum + l.amountIn / 1000n, 0n),
                amountOut: outs.reduce<bigint>((sum, o) => sum + o!, 0n),
            }
        },
        enabled: !!client && legs.length > 0,
        staleTime: 0,
        refetchInterval: QUOTE_REFRESH_MS,
    })
    // undefined while loading; null when a hop can't be quoted at that size
    return query.data
}
