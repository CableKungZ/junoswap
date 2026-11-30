'use client'

import { useMemo, useState } from 'react'
import { useAccount } from 'wagmi'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState } from '@/components/ui/empty-state'
import { ConnectModal } from '@/components/web3/connect-modal'
import { ProgramRowsSkeleton } from '@/components/earn/program-list'
import {
    StakingProgramRow,
    useStakingAprOf,
    useStakingDialogs,
} from '@/components/earn/staking-pools'
import {
    IdlePositionRow,
    StakedPositionRow,
    useMyFarmPositions,
} from '@/components/mining/my-positions'
import { useFarmStats } from '@/hooks/useFarmStats'
import { useNowSeconds } from '@/hooks/useNowSeconds'
import { useStakingPools } from '@/hooks/useStakingPools'
import { hasPosition } from '@/services/staking/metrics'
import type { StakedPosition } from '@/types/earn'

/** Everything the wallet has staked, token pools and farms in one list. */
export function MyPrograms({
    onUnstake,
    onBrowse,
}: {
    onUnstake: (staked: StakedPosition) => void
    onBrowse: () => void
}) {
    const { isConnected } = useAccount()
    const now = useNowSeconds()
    const [isConnectOpen, setIsConnectOpen] = useState(false)

    const { pools, isLoading: isLoadingPools } = useStakingPools()
    const aprOf = useStakingAprOf()
    const { actions, dialogs } = useStakingDialogs(pools)
    const myPools = useMemo(() => pools.filter(hasPosition), [pools])
    const claimable = useMemo(() => pools.filter((p) => p.user.earned > 0n), [pools])

    const farms = useMyFarmPositions()
    const myIncentives = useMemo(
        () => [...new Map(farms.staked.map((s) => [s.incentiveId, s.incentive])).values()],
        [farms.staked]
    )
    const { rateByStake, isLoading: isLoadingRates } = useFarmStats(myIncentives)

    const count = myPools.length + farms.staked.length + farms.idle.length
    // Each source lands on its own: what is in shows at once, with a skeleton under it for the rest.
    const isLoading = isLoadingPools || farms.isLoading

    return (
        <div className="space-y-4">
            <div className="flex min-h-9 items-center justify-between gap-3">
                <h2 className="text-lg font-semibold sm:text-xl">
                    My programs
                    {isConnected && count > 0 && (
                        <span className="ml-2 font-normal text-muted-foreground">{count}</span>
                    )}
                </h2>
                {isConnected && claimable.length > 1 && (
                    <Button
                        variant="outline"
                        isLoading={actions.isClaiming}
                        loadingText="Claiming..."
                        title="Claims every token staking reward in one transaction. Farm rewards are paid when you unstake."
                        onClick={() => actions.claim(claimable)}
                    >
                        Claim all staking ({claimable.length})
                    </Button>
                )}
            </div>

            {!isConnected ? (
                <EmptyState
                    title="Connect to see your programs"
                    description="Everything you have staked, in token pools and in farms, is listed here."
                    action={<Button onClick={() => setIsConnectOpen(true)}>Connect Wallet</Button>}
                />
            ) : count === 0 && !isLoading ? (
                <EmptyState
                    title="Nothing staked yet"
                    description="Pick a token or a pair, choose a program, and it will show up here."
                    action={
                        <Button variant="outline" onClick={onBrowse}>
                            Browse programs
                        </Button>
                    }
                />
            ) : (
                <Card className="divide-y divide-border overflow-hidden">
                    {myPools.map((pool) => (
                        <StakingProgramRow
                            key={pool.address}
                            pool={pool}
                            aprPercent={aprOf(pool, now)}
                            now={now}
                            actions={actions}
                            mine
                        />
                    ))}
                    {farms.staked.map((staked) => {
                        const key = `${staked.tokenId.toString()}-${staked.incentiveId}`
                        return (
                            <StakedPositionRow
                                key={key}
                                staked={staked}
                                pendingReward={farms.rewards.get(key) ?? 0n}
                                rate={rateByStake.get(key)}
                                isLoadingRate={isLoadingRates}
                                now={now}
                                onUnstake={onUnstake}
                            />
                        )
                    })}
                    {farms.idle.map(({ position, program }) => (
                        <IdlePositionRow
                            key={`idle-${program}-${position.tokenId.toString()}`}
                            position={position}
                            program={program}
                            onWithdrawn={farms.refetch}
                        />
                    ))}
                    {isLoading && <ProgramRowsSkeleton count={count === 0 ? 3 : 1} />}
                </Card>
            )}
            {dialogs}
            <ConnectModal open={isConnectOpen} onOpenChange={setIsConnectOpen} />
        </div>
    )
}
