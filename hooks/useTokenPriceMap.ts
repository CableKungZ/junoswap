'use client'

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useReadContracts } from 'wagmi'
import { fetchV3Tokens, fetchNativeUsdPrice, getAbi } from '@coshi190/juno-moneta-sdk'
import { useV3Pools } from '@/hooks/useV3Pools'
import { poolFallbackPrices, type FallbackPool } from '@/lib/pool-price-fallback'
import { INTERMEDIARY_TOKENS } from '@/lib/routing-config'
import { v3TokenUsdPrice } from '@/lib/tokens'
import { ponderClient, isPonderError } from '@/lib/ponder-client'

export function useTokenPriceMap(chainId: number) {
    const config = INTERMEDIARY_TOKENS[chainId]

    const { data: snapshots, isLoading: isLoadingSnapshots } = useQuery({
        queryKey: ['v3-token-snapshots', chainId],
        queryFn: async () => {
            try {
                return await fetchV3Tokens(ponderClient, { chainId, prices: true })
            } catch (e) {
                if (isPonderError(e)) return []
                throw e
            }
        },
        staleTime: 30_000,
    })

    const { data: nativeUsdPrice, isLoading: isLoadingNative } = useQuery({
        queryKey: ['native-usd-price', chainId],
        queryFn: async () => {
            try {
                return await fetchNativeUsdPrice(ponderClient, { chainId })
            } catch (e) {
                if (isPonderError(e)) return null
                throw e
            }
        },
        staleTime: 30_000,
    })

    const indexedPrices = useMemo(() => {
        const map = new Map<string, number>()

        const wrappedNative = config?.wrappedNative?.toLowerCase()
        if (wrappedNative && nativeUsdPrice != null && nativeUsdPrice > 0) {
            map.set(wrappedNative, nativeUsdPrice)
        }

        for (const s of snapshots ?? []) {
            const price = v3TokenUsdPrice(s.lastPriceNative, s.lastPriceUsd, nativeUsdPrice)
            if (price) map.set(s.address.toLowerCase(), price)
        }

        for (const stable of config?.stables ?? []) {
            map.set(stable.toLowerCase(), 1.0)
        }

        return map
    }, [snapshots, nativeUsdPrice, config])

    // The indexer leaves a token unpriced until its pool sees a swap; read those off-chain instead.
    const { pools, isLoading: isLoadingPoolList } = useV3Pools(chainId)
    const candidates = useMemo(
        () =>
            pools.filter(
                (p) =>
                    indexedPrices.has(p.token0.toLowerCase()) !==
                    indexedPrices.has(p.token1.toLowerCase())
            ),
        [pools, indexedPrices]
    )
    const { data: poolReads, isLoading: isLoadingPoolReads } = useReadContracts({
        contracts: candidates.flatMap((p) => [
            {
                address: p.address as `0x${string}`,
                abi: getAbi('v3Pool'),
                functionName: 'slot0' as const,
                chainId,
            },
            {
                address: p.address as `0x${string}`,
                abi: getAbi('v3Pool'),
                functionName: 'liquidity' as const,
                chainId,
            },
        ]),
        query: { enabled: candidates.length > 0, staleTime: 30_000 },
    })

    const priceMap = useMemo(() => {
        if (!poolReads) return indexedPrices
        const states = candidates.flatMap((p, i): FallbackPool[] => {
            const slot0 = poolReads[i * 2]?.result as readonly [bigint, ...unknown[]] | undefined
            const liquidity = poolReads[i * 2 + 1]?.result as bigint | undefined
            if (!slot0 || liquidity === undefined) return []
            return [{ token0: p.token0, token1: p.token1, sqrtPriceX96: slot0[0], liquidity }]
        })
        const decimals = new Map(
            (snapshots ?? []).map((s) => [s.address.toLowerCase(), s.decimals])
        )
        const fallback = poolFallbackPrices(
            states,
            indexedPrices,
            (a) => decimals.get(a) ?? undefined
        )
        return fallback.size === 0 ? indexedPrices : new Map([...indexedPrices, ...fallback])
    }, [indexedPrices, candidates, poolReads, snapshots])

    return {
        priceMap,
        isLoading:
            isLoadingSnapshots ||
            isLoadingNative ||
            isLoadingPoolList ||
            (candidates.length > 0 && isLoadingPoolReads),
    }
}
