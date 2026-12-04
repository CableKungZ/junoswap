'use client'

import { SwapCard } from '@/components/swap/swap-card'
import { DexSelectCard } from '@/components/swap/dex-select-card'
import { SwapChartWrapper } from '@/components/swap/swap-chart-wrapper'
import { useSwapStore } from '@/store/swap-store'
import { Suspense, useState } from 'react'

export default function SwapPage() {
    return (
        <Suspense fallback={<SwapSkeleton />}>
            <SwapContent />
        </Suspense>
    )
}

const PAGE = 'flex min-h-[calc(100dvh-4rem)] items-center justify-center overflow-x-clip px-4 py-8'
const ROW = 'flex w-full flex-col items-center gap-4 lg:flex-row lg:items-start lg:justify-center'
const bar = (w: string, h = 'h-4') => (
    <div className={`${h} ${w} animate-pulse rounded-md bg-muted`} />
)

/** Same footprint as the loaded cards, so nothing jumps when they arrive. */
function SwapSkeleton() {
    const amountRow = (
        <div className="space-y-3">
            <div className="flex justify-between">
                {bar('w-10', 'h-3')}
                {bar('w-24', 'h-3')}
            </div>
            <div className="flex items-center justify-between gap-2">
                {bar('w-32', 'h-8')}
                {bar('w-32', 'h-10')}
            </div>
        </div>
    )
    return (
        <div className={PAGE} aria-busy="true" aria-label="Loading swap">
            <div className={ROW}>
                <div className="w-full max-w-md space-y-6 rounded-xl border bg-card p-6 lg:w-[448px] lg:flex-none">
                    <div className="flex justify-between">
                        {bar('w-14')}
                        {bar('w-16', 'h-6')}
                    </div>
                    {amountRow}
                    {amountRow}
                    {bar('w-full', 'h-10')}
                </div>
                <div className="w-full max-w-md space-y-2 rounded-xl border bg-card p-4 lg:w-80 lg:flex-none">
                    {bar('w-12', 'h-3')}
                    {[0, 1, 2, 3].map((i) => (
                        <div key={i} className="flex justify-between py-1.5">
                            {bar('w-24', 'h-3')}
                            {bar('w-20', 'h-3')}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    )
}

function SwapContent() {
    const [showChart, setShowChart] = useState(false)
    const tokenIn = useSwapStore((state) => state.tokenIn)
    const tokenOut = useSwapStore((state) => state.tokenOut)
    return (
        <div className={PAGE}>
            <div className={ROW}>
                {showChart && (
                    <div className="order-2 w-full max-w-md lg:order-1 lg:max-w-[760px] lg:flex-1">
                        <SwapChartWrapper tokenIn={tokenIn} tokenOut={tokenOut} />
                    </div>
                )}
                <div className="order-1 w-full max-w-md lg:order-2 lg:w-[448px] lg:flex-none">
                    <SwapCard showChart={showChart} onToggleChart={() => setShowChart((v) => !v)} />
                </div>
                <div className="order-3 w-full max-w-md lg:w-80 lg:flex-none">
                    <DexSelectCard />
                </div>
            </div>
        </div>
    )
}
