'use client'

import { useMemo } from 'react'
import { useChainId, usePublicClient, useReadContracts } from 'wagmi'
import { useQuery } from '@tanstack/react-query'
import { parseAbiItem, type Address } from 'viem'
import { getAbi } from '@coshi190/juno-moneta-sdk'
import type { V3PoolRow } from '@/types/pools'
import type { Incentive } from '@/types/earn'
import type { Token } from '@/types/token'
import { JUNO_V3_STAKER_ABI } from '@/lib/abis/juno-v3-staker'
import { getJunoStaker } from '@/lib/earn-programs'
import { findTokenByAddress } from '@/lib/tokens'
import {
    continueScan,
    parseScan,
    serializeScan,
    type JunoScan,
} from '@/services/mining/juno-log-scan'
import { computeIncentiveId } from '@/services/mining/staking'
import { isIncentiveActive, isIncentiveEnded } from '@/services/mining/incentives'
import { useV3Pools } from '@/hooks/useV3Pools'
import { useV3Tokens } from '@/hooks/useV3Tokens'

const INCENTIVE_CREATED = parseAbiItem(
    'event IncentiveCreated(address indexed rewardToken, address indexed pool, uint256 startTime, uint256 endTime, address refundee, uint256 reward)'
)

// ponytail: log scan from the deploy block, remembered per browser so only the first visit pays for
// the history. Move the list into the ponder indexer to make the first visit fast too.
const scanKey = (chainId: number, staker: Address) => `juno-incentives-${chainId}-${staker}`

function loadScan(key: string): JunoScan | null {
    try {
        return parseScan(localStorage.getItem(key))
    } catch {
        return null
    }
}

function saveScan(key: string, scan: JunoScan) {
    try {
        localStorage.setItem(key, serializeScan(scan))
    } catch {
        // Storage is full or blocked; the next visit rescans.
    }
}

/** The Juno staker is not indexed, so its incentive list is rebuilt from IncentiveCreated logs. */
export function useJunoIncentives(enabled = true): {
    incentives: Incentive[]
    isLoading: boolean
    refetch: () => void
} {
    const chainId = useChainId()
    const client = usePublicClient({ chainId })
    const deployment = getJunoStaker(chainId)
    const isEnabled = enabled && !!client && !!deployment

    const {
        data: created,
        isLoading: isLoadingLogs,
        refetch: refetchLogs,
    } = useQuery({
        queryKey: ['juno-incentives', chainId, deployment?.address],
        queryFn: async () => {
            if (!client || !deployment) return []
            const key = scanKey(chainId, deployment.address)
            const scan = await continueScan(
                loadScan(key),
                { deployBlock: deployment.deployBlock, latest: await client.getBlockNumber() },
                async (fromBlock, toBlock) => {
                    const logs = await client.getLogs({
                        address: deployment.address,
                        event: INCENTIVE_CREATED,
                        fromBlock,
                        toBlock,
                    })
                    return logs.map((log) => {
                        const key = {
                            rewardToken: log.args.rewardToken as Address,
                            pool: log.args.pool as Address,
                            startTime: Number(log.args.startTime),
                            endTime: Number(log.args.endTime),
                            refundee: log.args.refundee as Address,
                        }
                        return {
                            key,
                            incentiveId: computeIncentiveId(key),
                            reward: log.args.reward ?? 0n,
                        }
                    })
                },
                (progress) => saveScan(key, progress)
            )
            return scan.rows
        },
        enabled: isEnabled,
        staleTime: 60_000,
    })

    const rows = useMemo(() => created ?? [], [created])

    const {
        data: stateData,
        isLoading: isLoadingState,
        refetch: refetchState,
    } = useReadContracts({
        contracts: rows.map((row) => ({
            address: deployment?.address as Address,
            abi: JUNO_V3_STAKER_ABI,
            functionName: 'incentives' as const,
            args: [row.incentiveId] as const,
            chainId,
        })),
        query: { enabled: isEnabled && rows.length > 0, staleTime: 30_000 },
    })

    const { pools, isLoading: isLoadingPools } = useV3Pools(chainId, isEnabled)
    const { tokens: v3Tokens, isLoading: isLoadingTokens } = useV3Tokens(chainId)

    const poolByAddress = useMemo(() => {
        const map = new Map<string, V3PoolRow>()
        for (const pool of pools) map.set(pool.address.toLowerCase(), pool)
        return map
    }, [pools])

    const tokenByAddress = useMemo(() => {
        const map = new Map<string, Token>()
        for (const t of v3Tokens) {
            const address = t.address as Address
            map.set(address.toLowerCase(), {
                address,
                symbol: t.symbol || '???',
                name: t.name || t.symbol || '',
                decimals: t.decimals ?? 18,
                chainId,
                logo: findTokenByAddress(chainId, address)?.logo,
            })
        }
        return map
    }, [v3Tokens, chainId])

    // A reward token with no V3 pool is not in the indexed list; read it from the chain rather
    // than drop the farm, which would hide it even from its creator.
    const unknownTokens = useMemo(() => {
        const set = new Set<Address>()
        for (const row of rows) {
            const pool = poolByAddress.get(row.key.pool.toLowerCase())
            for (const address of [row.key.rewardToken, pool?.token0, pool?.token1]) {
                if (address && !tokenByAddress.has(address.toLowerCase())) {
                    set.add(address.toLowerCase() as Address)
                }
            }
        }
        return [...set]
    }, [rows, poolByAddress, tokenByAddress])

    const { data: unknownMeta, isLoading: isLoadingMeta } = useReadContracts({
        contracts: unknownTokens.flatMap((address) => [
            { address, abi: getAbi('erc20'), functionName: 'symbol' as const, chainId },
            { address, abi: getAbi('erc20'), functionName: 'decimals' as const, chainId },
        ]),
        query: { enabled: unknownTokens.length > 0, staleTime: 5 * 60_000 },
    })

    const tokenOf = useMemo(() => {
        const fromChain = new Map<string, Token>()
        unknownTokens.forEach((address, i) => {
            const listed = findTokenByAddress(chainId, address)
            const symbol = unknownMeta?.[i * 2]?.result as string | undefined
            const decimals = unknownMeta?.[i * 2 + 1]?.result as number | undefined
            if (listed) fromChain.set(address, listed)
            else if (decimals !== undefined) {
                fromChain.set(address, {
                    address,
                    symbol: symbol || '???',
                    name: symbol || '',
                    decimals: Number(decimals),
                    chainId,
                })
            }
        })
        return (address: string) =>
            tokenByAddress.get(address.toLowerCase()) ?? fromChain.get(address.toLowerCase())
    }, [unknownTokens, unknownMeta, tokenByAddress, chainId])

    const incentives = useMemo<Incentive[]>(() => {
        return rows
            .map((row, index): Incentive | null => {
                const pool = poolByAddress.get(row.key.pool.toLowerCase())
                const rewardTokenInfo = tokenOf(row.key.rewardToken)
                const poolToken0 = pool ? tokenOf(pool.token0) : undefined
                const poolToken1 = pool ? tokenOf(pool.token1) : undefined
                if (!pool || !rewardTokenInfo || !poolToken0 || !poolToken1) return null

                // incentives() → (totalReward, totalRewardUnclaimed, rewardPerLiquidityX128,
                // stakedLiquidity, lastUpdateTime, numberOfStakes)
                const state = stateData?.[index]?.result as
                    | readonly [bigint, bigint, bigint, bigint, bigint, bigint]
                    | undefined

                return {
                    ...row.key,
                    incentiveId: row.incentiveId,
                    program: 'juno-v3',
                    totalRewardUnclaimed: state?.[1] ?? row.reward,
                    // The Juno staker splits the drip between staked positions instead of tracking
                    // pool-wide liquidity-seconds, so it has no equivalent accumulator to report.
                    totalSecondsClaimedX128: 0n,
                    totalReward: state?.[0] ?? row.reward,
                    stakedLiquidity: state?.[3] ?? 0n,
                    numberOfStakes: Number(state?.[5] ?? 0n),
                    rewardTokenInfo,
                    poolToken0,
                    poolToken1,
                    poolFee: pool.fee,
                    isActive: isIncentiveActive(row.key),
                    isEnded: isIncentiveEnded(row.key),
                    createdAt: null,
                }
            })
            .filter((i): i is Incentive => i !== null)
    }, [rows, stateData, poolByAddress, tokenOf])

    const refetch = useMemo(
        () => () => {
            void refetchLogs()
            void refetchState()
        },
        [refetchLogs, refetchState]
    )

    return {
        incentives,
        isLoading:
            isLoadingLogs || isLoadingState || isLoadingPools || isLoadingTokens || isLoadingMeta,
        refetch,
    }
}
