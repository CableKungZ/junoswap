'use client'

import { useMemo } from 'react'
import { useChainId, useReadContracts } from 'wagmi'
import { getAbi } from '@coshi190/juno-moneta-sdk'
import { useNowSeconds } from '@/hooks/useNowSeconds'
import { useTokenPriceMap } from '@/hooks/useTokenPriceMap'
import { useStakerDeposits } from '@/hooks/useStakerDeposits'
import { useFarmStakes } from '@/hooks/useFarmStakes'
import {
    aprPercent,
    farmRewardPerSecond,
    farmSharedLiquidity,
    fullRangeAmounts,
    liquidityRewardPerSecond,
    positionValueUsd,
} from '@/services/mining/farm-metrics'
import type { Incentive } from '@/types/earn'

export interface FarmStats {
    stakedTvlUsd: number | undefined
    aprPercent: number | undefined
    /** What in-range stakers earn now, what a full-range position would, or why there is no APR. */
    aprBasis: 'stakers' | 'full-range' | 'no-price' | 'no-liquidity' | 'over'
}

export const APR_HINT =
    'Reward an in-range position earns now, annualised against its value. Rewards are shared by liquidity, so a narrower range earns more and an out-of-range one earns nothing.'

const APR_NOTE: Record<FarmStats['aprBasis'], string | undefined> = {
    stakers: 'in-range stakers',
    'full-range': 'est. full range',
    'no-price': 'no price data',
    'no-liquidity': 'no liquidity yet',
    over: undefined,
}

export function aprNote(stats: FarmStats | undefined): string | undefined {
    return stats && APR_NOTE[stats.aprBasis]
}

export interface StakeRate {
    /** Whole reward tokens; 0 while the position is out of range. */
    perDay: number
    aprPercent: number | undefined
}

const SECONDS_PER_DAY = 86_400
// Any size works for a ratio; this one is large enough to survive low-decimal tokens.
const PROBE_LIQUIDITY = 10n ** 30n

interface PoolState {
    sqrtPriceX96: bigint
    tick: number
    liquidity: bigint
}

/**
 * Staked TVL and APR per farm and per stake, built on the same deposit and stake reads the position
 * views use, so every surface agrees and the queries are shared rather than duplicated.
 */
export function useFarmStats(incentives: readonly Incentive[]): {
    statsByIncentiveId: Record<string, FarmStats>
    /** Keyed `${tokenId}-${incentiveId}`. */
    rateByStake: Map<string, StakeRate>
    isLoading: boolean
} {
    const chainId = useChainId()
    const now = useNowSeconds()

    const { deposits, isLoading: isLoadingDeposits } = useStakerDeposits()
    const { stakes, isLoading: isLoadingStakes } = useFarmStakes(incentives, deposits)
    const { priceMap, isLoading: isLoadingPrices } = useTokenPriceMap(chainId)

    const poolAddresses = useMemo(
        () => [...new Set(incentives.map((i) => i.pool.toLowerCase()))] as `0x${string}`[],
        [incentives]
    )
    const { data: poolData, isLoading: isLoadingPools } = useReadContracts({
        contracts: poolAddresses.flatMap((address) => [
            { address, abi: getAbi('v3Pool'), functionName: 'slot0' as const, chainId },
            { address, abi: getAbi('v3Pool'), functionName: 'liquidity' as const, chainId },
        ]),
        query: { enabled: poolAddresses.length > 0, staleTime: 15_000 },
    })
    const poolStates = useMemo(() => {
        const map = new Map<string, PoolState>()
        poolAddresses.forEach((address, i) => {
            const slot0 = poolData?.[i * 2]?.result as
                | readonly [bigint, number, ...unknown[]]
                | undefined
            const liquidity = poolData?.[i * 2 + 1]?.result as bigint | undefined
            if (!slot0 || liquidity === undefined) return
            map.set(address, { sqrtPriceX96: slot0[0], tick: slot0[1], liquidity })
        })
        return map
    }, [poolAddresses, poolData])

    const { statsByIncentiveId, rateByStake } = useMemo(() => {
        const priceOf = (address: string) => priceMap.get(address.toLowerCase())
        const statsByIncentiveId: Record<string, FarmStats> = {}
        const rateByStake = new Map<string, StakeRate>()

        for (const incentive of incentives) {
            const pool = poolStates.get(incentive.pool.toLowerCase())
            const rewardPrice = priceOf(incentive.rewardTokenInfo.address)
            const farmPerSecond = farmRewardPerSecond(incentive, now)
            const shared = farmSharedLiquidity(incentive, pool?.liquidity ?? 0n)

            let tvl: number | undefined = 0
            let earningPerSecond = 0
            let earningValue = 0
            for (const stake of stakes) {
                if (stake.incentive.incentiveId !== incentive.incentiveId) continue
                const { position } = stake
                const value = positionValueUsd(
                    position.amount0,
                    position.token0Info.decimals,
                    priceOf(position.token0Info.address),
                    position.amount1,
                    position.token1Info.decimals,
                    priceOf(position.token1Info.address)
                )
                // One unpriced position makes the whole total a guess, so the farm reports no TVL
                // instead of a number that is quietly too low.
                if (value === null) tvl = undefined
                else if (tvl !== undefined) tvl += value

                if (!pool) continue
                const inRange = pool.tick >= position.tickLower && pool.tick < position.tickUpper
                const perSecond = inRange
                    ? liquidityRewardPerSecond(farmPerSecond, stake.liquidity, shared)
                    : 0
                rateByStake.set(`${position.tokenId.toString()}-${incentive.incentiveId}`, {
                    perDay: perSecond * SECONDS_PER_DAY,
                    aprPercent:
                        farmPerSecond > 0 ? aprPercent(perSecond, rewardPrice, value) : undefined,
                })
                if (inRange && value !== null) {
                    earningPerSecond += perSecond
                    earningValue += value
                }
            }

            const stakersApr =
                farmPerSecond > 0
                    ? aprPercent(earningPerSecond, rewardPrice, earningValue)
                    : undefined
            let fullRangeApr: number | undefined
            let aprBasis: FarmStats['aprBasis'] = 'stakers'
            if (stakersApr === undefined) {
                const amounts = fullRangeAmounts(PROBE_LIQUIDITY, pool?.sqrtPriceX96 ?? 0n)
                const value = positionValueUsd(
                    amounts.amount0,
                    incentive.poolToken0.decimals,
                    priceOf(incentive.poolToken0.address),
                    amounts.amount1,
                    incentive.poolToken1.decimals,
                    priceOf(incentive.poolToken1.address)
                )
                if (farmPerSecond <= 0) aprBasis = 'over'
                else if (rewardPrice === undefined || value === null) aprBasis = 'no-price'
                else if (shared <= 0n) aprBasis = 'no-liquidity'
                else {
                    aprBasis = 'full-range'
                    fullRangeApr = aprPercent(
                        (farmPerSecond * Number(PROBE_LIQUIDITY)) / Number(shared),
                        rewardPrice,
                        value
                    )
                }
            }
            statsByIncentiveId[incentive.incentiveId] = {
                stakedTvlUsd: tvl,
                aprPercent: stakersApr ?? fullRangeApr,
                aprBasis,
            }
        }
        return { statsByIncentiveId, rateByStake }
    }, [stakes, priceMap, incentives, poolStates, now])

    return {
        statsByIncentiveId,
        rateByStake,
        isLoading: isLoadingDeposits || isLoadingStakes || isLoadingPrices || isLoadingPools,
    }
}
