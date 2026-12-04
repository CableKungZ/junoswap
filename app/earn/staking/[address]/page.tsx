'use client'

import { Suspense } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { useChainId, useSwitchChain } from 'wagmi'
import { Button } from '@/components/ui/button'
import { StakingPoolScreen } from '@/components/earn/staking-pools'
import { ProgramDetailSkeleton } from '@/components/earn/program-list'
import { useWalletReady } from '@/hooks/useWalletReady'
import { getChainMetadata } from '@/lib/wagmi'
import { parseChainId } from '@/lib/swap-params'

function StakingPoolPageContent() {
    const { address } = useParams<{ address: string }>()
    const urlChain = parseChainId(useSearchParams().get('chain') ?? undefined)
    const walletChainId = useChainId()
    const { switchChain, isPending } = useSwitchChain()
    const wrongChain = urlChain !== null && urlChain !== walletChainId

    return (
        <div className="flex min-h-screen items-start justify-center p-4 pt-8">
            <div className="w-full max-w-5xl space-y-4">
                {wrongChain && (
                    <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/30 px-4 py-3 text-sm">
                        <span>
                            This pool is on{' '}
                            {getChainMetadata(urlChain)?.name ?? `chain ${urlChain}`}.
                        </span>
                        <Button
                            size="sm"
                            isLoading={isPending}
                            onClick={() => switchChain({ chainId: urlChain })}
                        >
                            Switch network
                        </Button>
                    </div>
                )}
                <StakingPoolScreen poolAddress={address} />
            </div>
        </div>
    )
}

export default function StakingPoolPage() {
    // Otherwise it is looked up on the wrong chain first and flashes as missing.
    if (!useWalletReady())
        return (
            <div className="mx-auto min-h-screen max-w-5xl p-4 pt-8">
                <ProgramDetailSkeleton />
            </div>
        )
    return (
        <Suspense>
            <StakingPoolPageContent />
        </Suspense>
    )
}
