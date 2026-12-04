'use client'

import { AlertTriangle } from 'lucide-react'
import type { Token } from '@/types/token'
import type { StableSwitch } from '@/store/swap-store'
import { formatDisplayAmount, shortSymbol } from '@/lib/tokens'
import { gainPct, PRICE_IMPACT_WARN, STABLE_PEG_DOUBT_PCT } from '@/lib/swap-ui'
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
    currentImpact,
    source,
    onSwitch,
    onKeep,
    onClose,
}: {
    offer: StableSwitch
    current: Token
    currentOut: bigint | null
    /** Price impact (%) of the current route, to tell a thin pool from a depeg. */
    currentImpact: number | undefined
    /**
     * The DEX the offer is from, with `currentOut` that DEX's own quote in the selected coin;
     * null for the best route overall against the current one (asked before a swap).
     */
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
    // Only a big *gain* needs explaining; a worse offer already says how much less it pays.
    // Under $0.01 the gap is rounding and dust pools, not a depeg.
    const dust = !!currentOut && currentOut < 10n ** BigInt(current.decimals - 2)
    const bigGap = gain !== null && gain > STABLE_PEG_DOUBT_PCT && !dust
    // A big gap with a high-impact current route is the pool being thin at this size, not a depeg.
    const thinPool = bigGap && (currentImpact ?? 0) >= PRICE_IMPACT_WARN
    const pegDoubt = bigGap && !thinPool
    // The quotes can move between listing the offer and opening this, so never assume it still wins.
    const altWins = gain === null || gain >= 0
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
                    {source
                        ? currentOut
                            ? `On ${source}, you get ${altWins ? 'more' : 'less'} in `
                            : `${source} has no ${mine} route for this amount; it pays in `
                        : 'You get more in '}
                    <span className="font-medium text-foreground">{alt}</span>, a different token
                    from the <span className="font-medium text-foreground">{mine}</span> you
                    selected.
                    {!altWins &&
                        ` It pays ${(-gain!).toFixed(2)}% less than ${source ? `${mine} there` : 'your current route'}.`}
                </p>
                <div className="space-y-1.5 text-sm">
                    {row(
                        alt,
                        `${formatDisplayAmount(offer.amountOut, offer.token.decimals)}${gain !== null ? ` (${gain >= 0 ? '+' : ''}${gain.toFixed(2)}%)` : ''}`,
                        altWins
                    )}
                    {row(
                        source ? `${mine} on ${source}` : `${mine} (current)`,
                        currentOut ? formatDisplayAmount(currentOut, current.decimals) : 'No route',
                        !altWins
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
                        : thinPool
                          ? `The ${mine} route loses ${currentImpact!.toFixed(2)}% to price impact at this size: its pool is thin.`
                          : 'Compared at $1 each. Stablecoins are separate tokens: bridged ones carry bridge risk.'}
                </p>
                <DialogFooter className="gap-2 sm:gap-0">
                    <Button
                        variant={altWins ? 'outline' : 'default'}
                        onClick={source ? onClose : onKeep}
                    >
                        {source ? 'Cancel' : `Keep ${mine}`}
                    </Button>
                    <Button variant={altWins ? 'default' : 'outline'} onClick={onSwitch}>
                        Switch to {alt}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
