'use client'

import { useState, type ReactNode } from 'react'
import { Info } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

interface HintProps {
    content: ReactNode
    children: ReactNode
    side?: 'top' | 'right' | 'bottom' | 'left'
    className?: string
}

/**
 * The app's hover tooltip. Unlike the bare Radix one it also opens on tap: Radix only
 * listens for hover/focus, so on touch screens its tooltips never show.
 */
export function Hint({ content, children, side = 'top', className }: HintProps) {
    const [open, setOpen] = useState(false)
    return (
        <Tooltip open={open} onOpenChange={setOpen}>
            <TooltipTrigger asChild onClick={() => setOpen((o) => !o)}>
                {children}
            </TooltipTrigger>
            <TooltipContent
                side={side}
                className={cn('max-w-64 text-left font-normal leading-relaxed', className)}
            >
                {content}
            </TooltipContent>
        </Tooltip>
    )
}

/** A small ⓘ that explains the label next to it. */
export function InfoHint({ content, side, className }: Omit<HintProps, 'children'>) {
    return (
        <Hint content={content} side={side}>
            <button
                type="button"
                aria-label="More info"
                className={cn(
                    'inline-flex text-muted-foreground/70 transition-colors hover:text-foreground',
                    className
                )}
            >
                <Info className="h-3 w-3" />
            </button>
        </Hint>
    )
}
