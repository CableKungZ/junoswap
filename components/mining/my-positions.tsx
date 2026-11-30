'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAccount, useChainId } from 'wagmi'
import { Button } from '@/components/ui/button'
import { TokenIconPair } from '@/components/ui/token-icon'
import { DetailsLink, ProgramRow, type ProgramMetric } from '@/components/earn/program-list'
import type { StakeRate } from '@/hooks/useFarmStats'
import { useIncentives } from '@/hooks/useIncentives'
import { useStakerDeposits } from '@/hooks/useStakerDeposits'
import { useFarmStakes, toStakedPosition } from '@/hooks/useFarmStakes'
import { usePendingRewardsMultiple } from '@/hooks/useRewards'
import { useWithdrawPosition } from '@/hooks/useStaking'
import { getFarmStatusAt } from '@/services/mining/farm-list'
import { formatRelativeTimeShort } from '@/lib/duration'
import { formatAprPercent, formatRateAmount, formatRewardAmount } from '@/lib/format'
import { formatFeeTier } from '@/lib/liquidity-helpers'
import { formatBalance, getDisplayToken } from '@/lib/tokens'
import { getChainMetadata } from '@/lib/wagmi'
import { markUnstaked } from '@/lib/optimistic-deposits'
import { toastError, toastSuccess } from '@/lib/toast'
import { EARN_PROGRAM_BADGE, getStakerAddress } from '@/lib/earn-programs'
import { TxFlowDialog, actionStep } from '@/components/ui/tx-flow-dialog'
import { TxStageFlow } from '@/components/ui/tx-stage'
import type { PositionWithTokens, StakedPosition } from '@/types/earn'
import type { EarnProgram } from '@/lib/earn-programs'

function PositionIdentity({
    position,
    subtitle,
}: {
    position: PositionWithTokens
    subtitle: string
}) {
    const token0 = getDisplayToken(position.token0Info)
    const token1 = getDisplayToken(position.token1Info)
    return (
        <div className="flex min-w-0 items-center gap-3">
            <TokenIconPair
                src0={token0.logo}
                symbol0={token0.symbol}
                src1={token1.logo}
                symbol1={token1.symbol}
                size="sm"
                className="shrink-0"
            />
            <div className="min-w-0">
                <div className="truncate font-semibold">
                    Farm {token0.symbol} / {token1.symbol}
                </div>
                <div className="truncate text-xs text-muted-foreground">{subtitle}</div>
                <div className="truncate text-xs text-muted-foreground">
                    #{position.tokenId.toString()}, {formatFeeTier(position.fee)} fee,{' '}
                    <span className={position.inRange ? 'text-positive' : undefined}>
                        {position.inRange ? 'in range' : 'out of range'}
                    </span>
                </div>
            </div>
        </div>
    )
}

function amountsMetric(position: PositionWithTokens): ProgramMetric {
    return {
        label: 'Staked',
        value: `${formatBalance(position.amount0, position.token0Info.decimals)} ${getDisplayToken(position.token0Info).symbol}`,
        sub: `${formatBalance(position.amount1, position.token1Info.decimals)} ${getDisplayToken(position.token1Info).symbol}`,
    }
}

export function StakedPositionRow({
    staked,
    pendingReward,
    rate,
    isLoadingRate,
    now,
    onUnstake,
}: {
    staked: StakedPosition
    pendingReward: bigint
    rate: StakeRate | undefined
    isLoadingRate: boolean
    now: number
    onUnstake: (staked: StakedPosition) => void
}) {
    const { incentive, position } = staked
    const chainId = useChainId()
    const rewardToken = getDisplayToken(incentive.rewardTokenInfo)
    const status = getFarmStatusAt(incentive, now)

    return (
        <ProgramRow
            identity={
                <PositionIdentity position={position} subtitle={`Earn ${rewardToken.symbol}`} />
            }
            metrics={[
                amountsMetric(position),
                {
                    label: 'Unclaimed',
                    value: `${formatRewardAmount(pendingReward, incentive.rewardTokenInfo.decimals)} ${rewardToken.symbol}`,
                    sub: rate?.perDay ? `≈ ${formatRateAmount(rate.perDay)} per day` : undefined,
                    accent: pendingReward > 0n,
                    hint: EARN_PROGRAM_BADGE[incentive.program].hint,
                },
                {
                    label: 'APR',
                    value: formatAprPercent(rate?.aprPercent),
                    sub:
                        status === 'active' && !position.inRange
                            ? 'out of range, not earning'
                            : undefined,
                    accent: !!rate?.aprPercent,
                    isLoading: isLoadingRate,
                },
                {
                    label: status === 'ended' ? 'Ended' : 'Ends',
                    value: formatRelativeTimeShort(incentive.endTime, now),
                },
            ]}
            actions={
                <>
                    <Button size="sm" variant="outline" onClick={() => onUnstake(staked)}>
                        Unstake &amp; claim
                    </Button>
                    <DetailsLink href={`/earn/farm/${incentive.incentiveId}?chain=${chainId}`} />
                </>
            }
        />
    )
}

export function IdlePositionRow({
    position,
    program,
    onWithdrawn,
}: {
    position: PositionWithTokens
    program: EarnProgram
    onWithdrawn: () => void
}) {
    const { address } = useAccount()
    const chainId = useChainId()
    const [processedTxHash, setProcessedTxHash] = useState<`0x${string}` | null>(null)
    const [txOpen, setTxOpen] = useState(false)
    const { withdraw, isPreparing, isExecuting, isConfirming, isSuccess, error, hash } =
        useWithdrawPosition(position.tokenId, address, program)

    useEffect(() => {
        if (!isSuccess || !hash || hash === processedTxHash) return
        setProcessedTxHash(hash)
        if (address) markUnstaked(chainId, address, position.tokenId)
        const explorer = getChainMetadata(chainId).explorer
        toastSuccess('Position returned to your wallet', {
            action: {
                label: 'View Transaction',
                onClick: () => window.open(`${explorer}/tx/${hash}`, '_blank'),
            },
        })
        onWithdrawn()
    }, [isSuccess, hash, processedTxHash, address, chainId, position.tokenId, onWithdrawn])

    const handleWithdraw = () => {
        setTxOpen(true)
        withdraw()
    }
    // withdrawToken pulls a deposit that is staked in nothing back out of the staker.
    const txSteps = [
        actionStep({
            label: `Withdraw position #${position.tokenId.toString()}`,
            flags: {
                isPending: isPreparing || isExecuting,
                isConfirming,
                isSuccess,
                isError: !!error,
                error,
                hash,
            },
            run: withdraw,
            renderStage: (phase) => (
                <TxStageFlow
                    phase={phase}
                    chainId={chainId}
                    hash={hash}
                    from={{
                        kind: 'contract',
                        label: 'Farm staker',
                        address: getStakerAddress(chainId, program),
                        amount: 'Deposited',
                    }}
                    to={{
                        kind: 'position',
                        tokenId: position.tokenId,
                        feeTier: position.fee,
                        inRange: position.inRange,
                        token0: position.token0Info,
                        token1: position.token1Info,
                    }}
                />
            ),
        }),
    ]

    useEffect(() => {
        if (error) toastError(error)
    }, [error])

    const isBusy = isPreparing || isExecuting || isConfirming
    const label = isExecuting
        ? 'Confirm in wallet...'
        : isConfirming
          ? 'Withdrawing...'
          : 'Withdraw NFT'

    return (
        <>
            <ProgramRow
                identity={
                    <PositionIdentity
                        position={position}
                        subtitle="Not in a farm, earning nothing"
                    />
                }
                metrics={[{ ...amountsMetric(position), label: 'Deposited' }]}
                actions={
                    <Button
                        size="sm"
                        variant="outline"
                        title="Held by the staker but not staked in any farm. Stake it in a farm or withdraw it back to your wallet."
                        onClick={handleWithdraw}
                        disabled={isBusy}
                        isLoading={isBusy}
                        loadingText={label}
                    >
                        {label}
                    </Button>
                }
            />

            <TxFlowDialog
                open={txOpen}
                onOpenChange={setTxOpen}
                title="Withdraw position"
                steps={txSteps}
                chainId={chainId}
            />
        </>
    )
}

export interface IdlePosition {
    position: PositionWithTokens
    program: EarnProgram
}

/**
 * The other half of staking: everything the wallet has sitting inside the stakers. Without it a
 * deposited NFT has no route back out, since the staker — not the wallet — owns it after a stake.
 */
export function useMyFarmPositions(): {
    staked: StakedPosition[]
    idle: IdlePosition[]
    rewards: Map<string, bigint>
    isLoading: boolean
    refetch: () => void
} {
    const { address } = useAccount()
    const { incentives, isLoading: isLoadingIncentives } = useIncentives()
    const { deposits, isLoading: isLoadingDeposits, refetch } = useStakerDeposits()
    const { stakes, isLoading: isLoadingStakes } = useFarmStakes(incentives, deposits)

    const owner = address?.toLowerCase()
    const staked = useMemo(
        () =>
            owner
                ? stakes.filter((s) => s.depositor.toLowerCase() === owner).map(toStakedPosition)
                : [],
        [stakes, owner]
    )
    const { rewards } = usePendingRewardsMultiple(staked)

    const idle = useMemo(() => {
        if (!owner) return []
        // numberOfStakes is authoritative; inferring "idle" from resolved farms mislabels a staked
        // NFT whenever its farm hasn't loaded (or can't be resolved), and withdrawToken then reverts.
        return deposits
            .filter((d) => d.depositor.toLowerCase() === owner)
            .filter((d) => d.numberOfStakes === 0)
    }, [deposits, owner])

    return {
        staked,
        idle,
        rewards,
        isLoading: isLoadingIncentives || isLoadingDeposits || isLoadingStakes,
        refetch,
    }
}
