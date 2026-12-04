'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { isAtHref } from '@/lib/changelog'
import { useSwapStore } from '@/store/swap-store'
import { useTourStore } from '@/store/tour-store'

const FIND_TIMEOUT_MS = 8_000
const PAD = 6
const CARD_WIDTH = 320
const CARD_HEIGHT_GUESS = 220
const GAP = PAD + 12
const MARGIN = 16

/**
 * Walks through the changelog one step at a time: opens each step's page, dims everything but the
 * feature, and explains it. Clicks still reach the page, so the visitor can try the feature mid-tour.
 */
export function GuideTour() {
    const { steps, index, go, end } = useTourStore()
    const step = steps[index]
    const pathname = usePathname()
    const params = useSearchParams()
    const router = useRouter()
    const atPage = !step?.href || isAtHref(step.href, pathname, params)
    const [rect, setRect] = useState<DOMRect | null>(null)
    const [notFound, setNotFound] = useState(false)
    const cardRef = useRef<HTMLDivElement>(null)
    const [cardHeight, setCardHeight] = useState(CARD_HEIGHT_GUESS)

    // Each step opens its page once. Leaving that page afterwards is the visitor's own choice,
    // so it ends the tour instead of dragging them back.
    const navigatedFor = useRef<string | null>(null)
    const arrivedAt = useRef<string | null>(null)
    useEffect(() => {
        if (!step) {
            navigatedFor.current = arrivedAt.current = null
            return
        }
        if (atPage) {
            arrivedAt.current = step.id
            return
        }
        if (arrivedAt.current === step.id) return end()
        if (step.href && navigatedFor.current !== step.id) {
            navigatedFor.current = step.id
            router.push(step.href, { scroll: false })
        }
    }, [step, atPage, router, end])

    useEffect(() => {
        setRect(null)
        setNotFound(false)
        if (!step || !atPage) return
        if (!step.guide) {
            setNotFound(true)
            return
        }
        const selector = `[data-guide="${CSS.escape(step.guide)}"]`
        const started = Date.now()
        let target: Element | null = null
        let frame = 0
        // ponytail: follows the element every frame while the tour runs; fine for one overlay.
        const track = () => {
            if (!target) {
                target = document.querySelector(selector)
                if (target) target.scrollIntoView({ block: 'center', behavior: 'smooth' })
                else if (Date.now() - started > FIND_TIMEOUT_MS) return setNotFound(true)
            }
            if (target) setRect(target.getBoundingClientRect())
            if (cardRef.current) setCardHeight(cardRef.current.offsetHeight)
            frame = requestAnimationFrame(track)
        }
        frame = requestAnimationFrame(track)
        return () => cancelAnimationFrame(frame)
    }, [step, atPage])

    // A step's demo sets up something to show, never over what the visitor set themselves, and
    // puts back only what it changed and the visitor hasn't touched since.
    useEffect(() => {
        const demo = step?.demo
        if (!demo || !atPage) return
        const swap = useSwapStore.getState()
        const undo: (() => void)[] = []

        const amount = demo.swapAmount
        if (amount && !swap.amountIn) {
            swap.setAmountIn(amount)
            undo.push(() => {
                const s = useSwapStore.getState()
                if (s.amountIn === amount) s.setAmountIn('')
            })
        }

        // The control may render after the page does, so look for it a few times.
        let tries = 0
        const opener = demo.open
            ? setInterval(() => {
                  const el = document.querySelector<HTMLElement>(
                      `[data-guide="${CSS.escape(demo.open!)}"]`
                  )
                  if (el || ++tries > 20) clearInterval(opener)
                  if (el && el.getAttribute('aria-expanded') !== 'true') el.click()
              }, 150)
            : undefined

        return () => {
            clearInterval(opener)
            undo.forEach((fn) => fn())
        }
    }, [step, atPage])

    useEffect(() => {
        if (!step) return
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && end()
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [step, end])

    if (!step || (!rect && !notFound)) return null

    const isLast = index === steps.length - 1
    // A hidden element (a tab bar the page collapsed, say) measures 0×0 at the corner.
    const shown = rect && (rect.width > 0 || rect.height > 0) ? rect : null
    // Below the element if the card fits, else above, else pinned to the bottom edge.
    const cardTop = !shown
        ? 0
        : shown.bottom + GAP + cardHeight + MARGIN <= window.innerHeight
          ? shown.bottom + GAP
          : shown.top - GAP - cardHeight >= MARGIN
            ? shown.top - GAP - cardHeight
            : window.innerHeight - cardHeight - MARGIN
    const cardStyle: React.CSSProperties = shown
        ? {
              top: cardTop,
              // Centred on the element, kept inside the viewport.
              left: Math.max(
                  MARGIN,
                  Math.min(
                      shown.left + shown.width / 2 - CARD_WIDTH / 2,
                      window.innerWidth - MARGIN - CARD_WIDTH
                  )
              ),
          }
        : {
              left: '50%',
              bottom: 'calc(min(18vw,71px) + env(safe-area-inset-bottom) + 24px)',
              transform: 'translateX(-50%)',
          }

    return (
        <>
            {/* Below popovers (z-50), so a menu opened mid-tour shows undimmed. */}
            <div className="pointer-events-none fixed inset-0 z-40">
                {shown ? (
                    <div
                        className="absolute rounded-xl ring-2 ring-primary transition-all duration-200"
                        style={{
                            top: shown.top - PAD,
                            left: shown.left - PAD,
                            width: shown.width + PAD * 2,
                            height: shown.height + PAD * 2,
                            boxShadow:
                                '0 0 0 6px rgb(255 49 49 / 0.25), 0 0 0 9999px rgb(0 0 0 / 0.65)',
                        }}
                    />
                ) : (
                    <div className="absolute inset-0 bg-black/50" />
                )}
            </div>
            <div
                ref={cardRef}
                role="dialog"
                aria-label={step.title}
                className="fixed z-[60] rounded-2xl border border-border/60 bg-popover p-4 shadow-2xl"
                style={{ ...cardStyle, width: `min(${CARD_WIDTH}px, calc(100vw - 2rem))` }}
            >
                <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-primary">
                        What&apos;s new · {index + 1} / {steps.length}
                    </span>
                    <button
                        type="button"
                        onClick={end}
                        aria-label="End tour"
                        className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
                <div className="mt-1 font-semibold">{step.title}</div>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.hint}</p>
                <div className="mt-4 flex items-center justify-between gap-2">
                    <div className="flex gap-1">
                        {steps.map((s, i) => (
                            <span
                                key={s.id}
                                className={`h-1.5 rounded-full transition-all ${
                                    i === index ? 'w-4 bg-primary' : 'w-1.5 bg-muted-foreground/30'
                                }`}
                            />
                        ))}
                    </div>
                    <div className="flex gap-2">
                        {index > 0 && (
                            <Button size="sm" variant="ghost" onClick={() => go(index - 1)}>
                                Back
                            </Button>
                        )}
                        <Button size="sm" onClick={() => (isLast ? end() : go(index + 1))}>
                            {isLast ? 'Done' : 'Next'}
                        </Button>
                    </div>
                </div>
            </div>
        </>
    )
}
