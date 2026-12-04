'use client'

import { AlertTriangle } from 'lucide-react'
import type { Token } from '@/types/token'
import type { StableSwitch } from '@/store/swap-store'
import { formatDisplayAmount, shortSymbol } from '@/lib/tokens'
import { gainPct, STABLE_PEG_DOUBT_PCT } from '@/lib/swap-ui'
import { Button } from '@/components/ui/button'
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

/** Confirms paying out in another stablecoin than the one the user picked. */
export function StableSwitchDialog({
    offer,
    current,
    currentOut,
    source,
    onSwitch,
    onKeep,
    onClose,
}: {
    offer: StableSwitch
    current: Token
    currentOut: bigint | null
    /** The DEX the offer is from; null for the best route overall (asked before a swap). */
    source: string | null
    onSwitch: () => void
    onKeep: () => void
    onClose: () => void
}) {
    const alt = shortSymbol(offer.token.symbol)
    const mine = shortSymbol(current.symbol)
    const gain = currentOut
        ? gainPct(currentOut, current.decimals, offer.amountOut, offer.token.decimals)
        : null
    const pegDoubt = gain !== null && gain > STABLE_PEG_DOUBT_PCT
    const row = (symbol: string, amount: string, highlight: boolean) => (
        <div
            className={cn(
                'flex items-center justify-between rounded-lg px-3 py-2',
                highlight ? 'bg-positive/10 ring-1 ring-inset ring-positive/30' : 'bg-muted/50'
            )}
        >
            <span className="font-medium">{symbol}</span>
            <span className="tabular-nums">{amount}</span>
        </div>
    )

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle>Receive {alt} instead?</DialogTitle>
                </DialogHeader>
                <p className="text-sm text-muted-foreground">
                    {source ? `${source} only has a route to ` : 'You get more in '}
                    <span className="font-medium text-foreground">{alt}</span>, a different token
                    from the <span className="font-medium text-foreground">{mine}</span> you
                    selected.
                </p>
                <div className="space-y-1.5 text-sm">
                    {row(
                        alt,
                        `${formatDisplayAmount(offer.amountOut, offer.token.decimals)}${gain !== null ? ` (+${gain.toFixed(2)}%)` : ''}`,
                        true
                    )}
                    {row(
                        mine,
                        currentOut ? formatDisplayAmount(currentOut, current.decimals) : 'No route',
                        false
                    )}
                </div>
                <p
                    className={cn(
                        'flex gap-2 text-xs',
                        pegDoubt ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'
                    )}
                >
                    {pegDoubt && <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                    {pegDoubt
                        ? `A gap this large usually means one of them is off its $1 peg. Check before switching.`
                        : 'Compared at $1 each. Stablecoins are separate tokens: bridged ones carry bridge risk.'}
                </p>
                <DialogFooter className="gap-2 sm:gap-0">
                    <Button variant="outline" onClick={source ? onClose : onKeep}>
                        {source ? 'Cancel' : `Keep ${mine}`}
                    </Button>
                    <Button onClick={onSwitch}>Switch to {alt}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
