'use client'

import { Fragment, useMemo, useEffect, useRef, useState, type ReactNode } from 'react'
import { useAccount, useChainId, useGasPrice, useReadContract } from 'wagmi'
import { useIsFetching, useQueryClient, type Query } from '@tanstack/react-query'
import { formatUnits, parseAbi, parseUnits, zeroAddress, type Address } from 'viem'
import { getDexes } from '@coshi190/juno-moneta-sdk'
import { getAggRouterDeployment } from '@/lib/deployments'
import type { Token } from '@/types/token'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { DEFAULT_SLIPPAGE, useSwapStore } from '@/store/swap-store'
import { useTokenBalance } from '@/hooks/useTokenBalance'
import { useMultiDexQuotes } from '@/hooks/useMultiDexQuotes'
import { useDebounce } from '@/hooks/useDebounce'
import { useSwapExecution } from '@/hooks/useSwapExecution'
import { useAggRouterSwapExecution } from '@/hooks/useAggRouterSwapExecution'
import { useAggregatePlan } from '@/hooks/useAggregatePlan'
import { useStablecoinAlternatives } from '@/hooks/useStablecoinAlternatives'
import { useTokenApproval } from '@/hooks/useTokenApproval'
import { useOnTxSuccess } from '@/hooks/useOnTxSuccess'
import { txPhase } from '@/lib/tx-flow'
import { INTERMEDIARY_TOKENS, QUOTE_REFRESH_MS } from '@/lib/routing-config'
import { TxFlowDialog, approvalStep, actionStep, type TxStep } from '@/components/ui/tx-flow-dialog'
import { TxStageFlow } from '@/components/ui/tx-stage'
import { useSwapUrlSync } from '@/hooks/useSwapUrlSync'
import { useChainTokens } from '@/hooks/useChainTokens'
import { calculateMinOutput } from '@/services/dex/slippage'
import { defaultFeeTier } from '@/lib/liquidity-helpers'
import { useTokenPriceMap } from '@/hooks/useTokenPriceMap'
import { getExplorerTxUrl } from '@/lib/explorer'
import { formatTvl } from '@/lib/format'
import {
    formatRate,
    getSwapButtonState,
    idealOutFromImpact,
    priceImpactAgainst,
    priceImpactLevel,
    routeLpFeePercent,
    spendableAmount,
    pickBetterStable,
    type SwapButtonInput,
} from '@/lib/swap-ui'
import { DEX_REGISTRY } from '@/lib/dex-meta'
import type { RouteQuote as RouteQuoteT } from '@/types/routing'
import {
    formatBalance,
    formatTokenAmount,
    formatDisplayAmount,
    getDefaultPairTokens,
    isSameToken,
    getWrapOperation,
    getSwapAddress,
    shortSymbol,
} from '@/lib/tokens'
import { ConnectModal } from '@/components/web3/connect-modal'
import { toastError } from '@/lib/toast'
import type { RouteQuote } from '@/types/routing'
import { InfoHint, TruncatedText } from '@/components/ui/hint'
import { TokenSelect } from './token-select'
import { SettingsMenu } from './settings-menu'
import { StableSwitchDialog } from './stable-switch-dialog'
import {
    AlertTriangle,
    ArrowDownUp,
    ArrowRightLeft,
    CandlestickChart,
    ChevronDown,
    Fuel,
    RefreshCw,
} from 'lucide-react'
import { toast } from 'sonner'
import { isValidNumberInput, cn } from '@/lib/utils'
import { isNativeToken, shouldSkipUnwrap } from '@/lib/wagmi'
import { useKkubUnwrap } from '@/hooks/useKkubUnwrap'

const FEE_BPS_ABI = parseAbi(['function feeBps() view returns (uint16)'])
const QUOTE_QUERY_KEYS = new Set([
    'v3-quotes',
    'v2-quotes',
    'v3-multihop-quotes',
    'v2-multihop-quotes',
    'aggregate-plan',
    'stable-alt',
])
const isQuoteQuery = (q: Query) => QUOTE_QUERY_KEYS.has(q.queryKey[0] as string)

const HINTS = {
    minReceived:
        'The least you will get after slippage (set in ⚙). If the price moves further, the swap reverts and only gas is spent.',
    priceImpact:
        "How much this trade moves the pool price, set by its size against the pool's liquidity.",
    fees: "LP fee goes to the pool's liquidity providers and is already in the quote. Junoswap adds no fee on top.",
    route: 'The pools this swap passes through. Auto picks the best output across DEXes.',
    gas: 'Estimated network gas for this transaction at the current gas price. A first-time token approval costs extra.',
}

// Stable empty list: the reference plan below must only search cross-dex paths (see there).
const NO_ROUTES: RouteQuoteT[] = []

function formatUsd(usd: number | null): string | null {
    if (usd === null || !Number.isFinite(usd)) return null
    return usd > 0 && usd < 0.01 ? '<$0.01' : formatTvl(usd)
}

interface SwapCardProps {
    tokens?: Token[]
    showChart?: boolean
    onToggleChart?: () => void
}

export function SwapCard({ tokens: tokensOverride, showChart, onToggleChart }: SwapCardProps) {
    const { address, isConnected } = useAccount()
    const chainId = useChainId()
    const [isConnectModalOpen, setIsConnectModalOpen] = useState(false)
    const [txOpen, setTxOpen] = useState(false)
    // Frozen when the flow opens: the allowance lands mid-flow and rebuilding from
    // needsApproval would delete the step being watched.
    const [flowNeedsApproval, setFlowNeedsApproval] = useState(false)
    const [isRateFlipped, setIsRateFlipped] = useState(false)
    const [showMore, setShowMore] = useState(false)
    const { tokens: chainTokens, isLoading: isLoadingTokens } = useChainTokens(chainId)
    const tokens = tokensOverride || chainTokens
    const { urlTokensPending } = useSwapUrlSync(tokens, isLoadingTokens)
    const {
        tokenIn,
        tokenOut,
        amountIn,
        setTokenIn,
        setTokenOut,
        setAmountIn,
        settings,
        swapTokens,
        setQuote,
        setIsLoading,
        setSlippage,
        setDeadlineMinutes,
        selectedDex,
        setSelectedDex,
        setAggRouteKind,
        setAggPredictedOut,
        setKeepAmountAfterSwap,
        setAnyStablecoin,
        stableSwitch,
        setStableSwitch,
        setAutoSelectBestDex,
    } = useSwapStore()
    const dexes = useMemo(() => getDexes(chainId), [chainId])
    const dexConfig = dexes.find((dex) => dex.dexId === selectedDex)
    const isV2Protocol = dexConfig?.protocol === 'v2'
    const hasInitializedTokensRef = useRef(false)
    const supportedDexs = useMemo(() => dexes.map((dex) => dex.dexId), [dexes])
    useEffect(() => {
        const fallback = supportedDexs[0]
        if (fallback && !supportedDexs.includes(selectedDex)) {
            setSelectedDex(fallback)
        }
    }, [supportedDexs, selectedDex, setSelectedDex])
    const {
        balance: balanceInValue,
        isLoading: isLoadingBalanceIn,
        refetch: refetchBalanceIn,
    } = useTokenBalance({
        token: tokenIn,
        address,
    })
    const {
        balance: balanceOutValue,
        isLoading: isLoadingBalanceOut,
        refetch: refetchBalanceOut,
    } = useTokenBalance({
        token: tokenOut,
        address,
    })
    const debouncedAmountIn = useDebounce(amountIn, 500)
    const amountInBigInt = useMemo(() => {
        if (!debouncedAmountIn || !tokenIn) return 0n
        try {
            return parseUnits(debouncedAmountIn, tokenIn.decimals)
        } catch {
            return 0n
        }
    }, [debouncedAmountIn, tokenIn])
    const { dexQuotes, allRoutes, bestQuoteDex } = useMultiDexQuotes({
        tokenIn,
        tokenOut,
        amountIn: amountInBigInt,
        enabled: !!tokenIn && !!tokenOut && amountInBigInt > 0n,
    })
    const selectedDexQuote = useMemo(() => {
        const quoteData = dexQuotes[selectedDex]
        return {
            quote: quoteData?.quote ?? null,
            isLoading: quoteData?.isLoading ?? false,
            isError: quoteData?.isError ?? false,
            error: quoteData?.error ?? null,
            fee: quoteData?.fee,
            priceImpact: quoteData?.priceImpact,
        }
    }, [dexQuotes, selectedDex])
    const selectedDexRoute = useMemo(() => {
        const routesForDex = allRoutes.filter((r) => r.dexId === selectedDex)
        return routesForDex[0] ?? null
    }, [allRoutes, selectedDex])
    const displayRoute = useMemo<RouteQuote | null>(() => {
        if (selectedDexRoute) return selectedDexRoute
        if (!selectedDexQuote.quote || !tokenIn || !tokenOut) return null
        return {
            route: {
                path: [tokenIn.address as Address, tokenOut.address as Address],
                fees: selectedDexQuote.fee ? [selectedDexQuote.fee] : undefined,
                isMultiHop: false,
                intermediaryTokens: [],
            },
            quote: selectedDexQuote.quote,
            dexId: selectedDex,
            protocolType: isV2Protocol ? 'v2' : 'v3',
        }
    }, [
        selectedDexRoute,
        selectedDexQuote.quote,
        selectedDexQuote.fee,
        tokenIn,
        tokenOut,
        selectedDex,
        isV2Protocol,
    ])
    const wrapOp = useMemo(() => {
        return getWrapOperation(tokenIn, tokenOut)
    }, [tokenIn, tokenOut])
    const {
        quote,
        isLoading: isQuoteLoading,
        isError,
        fee: quoteFee,
        priceImpact,
    } = selectedDexQuote
    const effectiveQuote = quote
    const shouldShowError = useMemo(() => {
        return isError && !effectiveQuote
    }, [isError, effectiveQuote])
    const isWrapUnwrap = !!wrapOp
    const wrapOperation = wrapOp
    const fee = quoteFee ?? defaultFeeTier(chainId)
    const prevQuoteAmountOutRef = useRef<bigint | null>(null)
    const prevIsLoadingRef = useRef<boolean>(false)

    useEffect(() => {
        if (
            effectiveQuote &&
            tokenOut &&
            effectiveQuote.amountOut !== prevQuoteAmountOutRef.current
        ) {
            prevQuoteAmountOutRef.current = effectiveQuote.amountOut
            setQuote(effectiveQuote)
        } else if (!effectiveQuote) {
            prevQuoteAmountOutRef.current = null
        }

        if (isQuoteLoading !== prevIsLoadingRef.current) {
            prevIsLoadingRef.current = isQuoteLoading
            setIsLoading(isQuoteLoading)
        }
    }, [effectiveQuote, isQuoteLoading, tokenOut, setQuote, setIsLoading])
    const isSameTokenSwap = isSameToken(tokenIn, tokenOut)
    const aggEligible =
        getAggRouterDeployment(chainId) !== undefined && !isWrapUnwrap && settings.autoSelectBestDex
    const agg = useAggregatePlan({
        tokenIn,
        tokenOut,
        amountIn: amountInBigInt,
        allRoutes,
        enabled: aggEligible,
    })
    const symbolOf = useMemo(() => {
        const byAddr = new Map(tokens.map((t) => [t.address.toLowerCase(), t.symbol]))
        return (addr: Address) => byAddr.get(addr.toLowerCase()) ?? `${addr.slice(0, 6)}…`
    }, [tokens])
    const aggPlan = agg?.plan ?? null
    const liveUseAgg = aggEligible && !!agg?.beatsSingle
    const [pinnedUseAgg, setPinnedUseAgg] = useState<boolean | null>(null)
    const useAggPath = (pinnedUseAgg ?? liveUseAgg) && !!aggPlan
    const [impactAcked, setImpactAcked] = useState(false)
    useEffect(() => {
        setPinnedUseAgg(null)
        setImpactAcked(false)
    }, [amountInBigInt, tokenIn?.address, tokenOut?.address, chainId])
    const amountOutMinimum = useMemo(() => {
        if (useAggPath && aggPlan && tokenOut) {
            return calculateMinOutput(aggPlan.predictedNetOut, Math.floor(settings.slippage * 100))
        }
        if (!effectiveQuote || !tokenOut) return 0n
        return calculateMinOutput(effectiveQuote.amountOut, Math.floor(settings.slippage * 100))
    }, [useAggPath, aggPlan, effectiveQuote, tokenOut, settings.slippage])
    const displayAmountOut = useMemo(() => {
        if (isQuoteLoading) return '...'
        if (useAggPath && aggPlan && tokenOut) {
            return formatDisplayAmount(aggPlan.predictedNetOut, tokenOut.decimals)
        }
        if (shouldShowError) return '0'
        if (effectiveQuote && tokenOut) {
            return formatDisplayAmount(effectiveQuote.amountOut, tokenOut.decimals)
        }
        return '0'
    }, [useAggPath, aggPlan, effectiveQuote, isQuoteLoading, shouldShowError, tokenOut])
    const planLegs = useAggPath && agg ? agg.legs : null
    useEffect(() => {
        const nextKind = useAggPath && aggPlan ? aggPlan.kind : null
        const nextOut = useAggPath && aggPlan ? aggPlan.predictedNetOut : null
        const s = useSwapStore.getState()
        if (s.aggRouteKind !== nextKind) setAggRouteKind(nextKind)
        if (s.aggPredictedOut !== nextOut) setAggPredictedOut(nextOut)
    }, [useAggPath, aggPlan, setAggRouteKind, setAggPredictedOut])
    const {
        needsApproval,
        isApproving,
        isConfirming: isConfirmingApprovalRaw,
        isSuccess: isApprovalSuccess,
        isError: isApprovalError,
        error: approvalError,
        approve,
        hash: approvalHash,
        reset: resetApproval,
    } = useTokenApproval({
        token: tokenIn ?? tokens[0]!,
        owner: address,
        amountToApprove: amountInBigInt,
        spender: useAggPath ? getAggRouterDeployment(chainId)?.address : undefined,
    })
    const needsApprovalCheck = useMemo(() => {
        if (wrapOp === 'wrap') return false
        if (wrapOp === 'unwrap') return false
        return needsApproval
    }, [needsApproval, wrapOp])
    const isKubUnwrapDirect = !!wrapOp && wrapOp === 'unwrap' && shouldSkipUnwrap(chainId)
    const skipSwapSimulation = needsApprovalCheck || isKubUnwrapDirect
    const dexSwap = useSwapExecution({
        protocol: isV2Protocol ? 'v2' : 'v3',
        tokenIn: tokenIn ?? tokens[0]!,
        tokenOut: tokenOut ?? tokens[1] ?? tokens[0]!,
        amountIn: amountInBigInt,
        amountOutMinimum,
        recipient: address ?? zeroAddress,
        deadlineMinutes: settings.deadlineMinutes,
        fee,
        route: selectedDexRoute?.route,
        skipSimulation: skipSwapSimulation,
    })
    const aggSwap = useAggRouterSwapExecution({
        tokenIn: tokenIn ?? tokens[0]!,
        tokenOut: tokenOut ?? tokens[1] ?? tokens[0]!,
        amountIn: amountInBigInt,
        amountOutMinimum,
        recipient: address ?? zeroAddress,
        deadlineMinutes: settings.deadlineMinutes,
        plan: useAggPath ? aggPlan : null,
        skipSimulation: skipSwapSimulation,
    })
    const {
        swap,
        canSwap,
        isPreparing,
        isExecuting,
        isConfirming: isConfirmingSwapRaw,
        isSuccess,
        isError: swapIsError,
        error: swapError,
        hash: swapHash,
        gasEstimate: txGasEstimate,
    } = useAggPath ? aggSwap : dexSwap
    const isNativeOutput = !!tokenOut && isNativeToken(tokenOut.address as Address)
    const skipUnwrap = (!!isNativeOutput || isKubUnwrapDirect) && shouldSkipUnwrap(chainId)
    const {
        startUnwrap,
        reset: resetUnwrap,
        isApproving: isApprovingUnwrap,
        isConfirmingApproval: isConfirmingUnwrapApproval,
        isWithdrawing,
        isConfirmingWithdraw,
        isUnwrapping,
        isSuccess: isUnwrapSuccess,
        isError: isUnwrapError,
        unwrapHash,
    } = useKkubUnwrap({
        chainId,
        amount: isKubUnwrapDirect ? amountInBigInt : amountOutMinimum,
        owner: address,
    })
    // Keyed on the swap hash: a finished swap stays isSuccess, so a plain effect would unwrap
    // again or re-toast whenever a dep (token pick, refetch identity) changes during a quote.
    useOnTxSuccess(skipUnwrap, isSuccess, swapHash, () => {
        if (!isUnwrapping && !isUnwrapSuccess && !isUnwrapError) startUnwrap()
    })
    useOnTxSuccess(
        true,
        skipUnwrap ? isUnwrapSuccess : isSuccess,
        skipUnwrap ? unwrapHash : swapHash,
        (finalHash) => {
            const explorerUrl = getExplorerTxUrl(chainId, finalHash)
            toast.success(isKubUnwrapDirect ? 'Unwrap successful!' : 'Swap successful!', {
                action: {
                    label: 'View Transaction',
                    onClick: () => window.open(explorerUrl, '_blank', 'noopener,noreferrer'),
                },
            })
            refetchBalanceIn?.()
            refetchBalanceOut?.()
        }
    )
    useEffect(() => {
        if (isUnwrapError) {
            toastError('KKUB unwrap failed. You received KKUB instead of KUB.')
        }
    }, [isUnwrapError])
    useEffect(() => {
        if (swapIsError && swapError) {
            toastError(swapError, 'Swap failed')
        }
    }, [swapIsError, swapError])
    const isUpdatingFromUrl = useSwapStore((state) => state.isUpdatingFromUrl)
    const prevChainIdRef = useRef(chainId)
    useEffect(() => {
        if (prevChainIdRef.current !== chainId && prevChainIdRef.current !== 0) {
            if (!isUpdatingFromUrl) {
                setTokenIn(null)
                setTokenOut(null)
                hasInitializedTokensRef.current = false
            }
        }
        prevChainIdRef.current = chainId
    }, [chainId, setTokenIn, setTokenOut, isUpdatingFromUrl])
    useEffect(() => {
        if (isUpdatingFromUrl || urlTokensPending) return
        const { tokenIn: liveTokenIn, tokenOut: liveTokenOut } = useSwapStore.getState()
        if (!hasInitializedTokensRef.current && !liveTokenIn && tokens.length > 0 && tokens[0]) {
            const { stablecoin, nativeTokens } = getDefaultPairTokens(chainId)
            const defaultIn = nativeTokens[0] ?? tokens[0]
            setTokenIn(defaultIn)
            if (
                !liveTokenOut &&
                stablecoin &&
                stablecoin.address.toLowerCase() !== defaultIn.address.toLowerCase()
            ) {
                setTokenOut(stablecoin)
            }
            hasInitializedTokensRef.current = true
        }
    }, [
        tokenIn,
        tokenOut,
        tokens,
        chainId,
        setTokenIn,
        setTokenOut,
        isUpdatingFromUrl,
        urlTokensPending,
    ])
    const isConfirmingApproval = approvalHash && isConfirmingApprovalRaw
    const isConfirmingSwap = swapHash && isConfirmingSwapRaw

    /**
     * Approve then swap, plus the KKUB unwrap tail on the chains that need it — that last
     * leg is its own signature, so it is its own step rather than a spinner after success.
     */
    const swapSteps: TxStep[] = []
    if (tokenIn && tokenOut) {
        if (flowNeedsApproval) {
            swapSteps.push(
                approvalStep({
                    token: tokenIn,
                    spenderLabel: 'Juno Router',
                    chainId,
                    run: approve,
                    flags: {
                        isPending: isApproving,
                        isConfirming: !!isConfirmingApproval,
                        isSuccess: isApprovalSuccess,
                        isError: isApprovalError,
                        error: approvalError,
                        hash: approvalHash,
                    },
                })
            )
        }
        const swapStage = (phase: ReturnType<typeof txPhase>) => (
            <TxStageFlow
                phase={phase}
                chainId={chainId}
                hash={swapHash}
                from={{ kind: 'token', token: tokenIn, amount: amountIn || '0' }}
                to={{
                    kind: 'token',
                    token: tokenOut,
                    amount: displayAmountOut,
                }}
            />
        )
        swapSteps.push(
            actionStep({
                label: isKubUnwrapDirect
                    ? `Unwrap ${shortSymbol(tokenIn.symbol)}`
                    : `Swap ${shortSymbol(tokenIn.symbol)} for ${shortSymbol(tokenOut.symbol)}`,
                flags: {
                    isPending: isPreparing || isExecuting,
                    isConfirming: !!isConfirmingSwap,
                    isSuccess,
                    isError: swapIsError,
                    error: swapError,
                    hash: swapHash,
                },
                run: () => {
                    if (skipUnwrap) resetUnwrap()
                    swap()
                },
                renderStage: swapStage,
                // Follows the approval once the swap has re-simulated against the new allowance.
                autoRun: canSwap && !isPreparing,
            })
        )
        if (skipUnwrap && !isKubUnwrapDirect) {
            swapSteps.push(
                actionStep({
                    label: `Unwrap to ${shortSymbol(tokenOut.symbol)}`,
                    flags: {
                        isPending: isApprovingUnwrap || isWithdrawing,
                        isConfirming: isConfirmingUnwrapApproval || isConfirmingWithdraw,
                        isSuccess: isUnwrapSuccess,
                        isError: isUnwrapError,
                        hash: unwrapHash,
                    },
                    run: startUnwrap,
                    renderStage: (phase) => (
                        <TxStageFlow
                            phase={phase}
                            chainId={chainId}
                            hash={unwrapHash}
                            from={{
                                kind: 'token',
                                token: tokens.find(
                                    (t) =>
                                        t.address.toLowerCase() ===
                                        INTERMEDIARY_TOKENS[chainId]?.wrappedNative.toLowerCase()
                                ) ?? { symbol: `W${tokenOut.symbol}`, logo: tokenOut.logo },
                                amount: displayAmountOut,
                            }}
                            to={{ kind: 'token', token: tokenOut, amount: displayAmountOut }}
                        />
                    ),
                })
            )
        }
    }
    const { data: gasPrice } = useGasPrice({ chainId })
    const handlePercent = (percent: number) => {
        if (!tokenIn) return
        const isNativeIn = isNativeToken(tokenIn.address as Address)
        const amount = spendableAmount(balanceInValue, percent, isNativeIn, gasPrice)
        setAmountIn(amount > 0n ? formatTokenAmount(amount, tokenIn.decimals) : '')
    }
    // Picking the token already on the other side flips the pair instead of being refused.
    const selectSide = (side: 'in' | 'out') => (picked: Token) => {
        const other = side === 'in' ? tokenOut : tokenIn
        if (other && other.address.toLowerCase() === picked.address.toLowerCase()) {
            swapTokens()
            return
        }
        if (side === 'in') setTokenIn(picked)
        else setTokenOut(picked)
    }

    const isTyping = amountIn !== debouncedAmountIn
    const isQuotePending = isQuoteLoading || (isTyping && amountIn !== '')
    const amountOutRaw =
        useAggPath && aggPlan ? aggPlan.predictedNetOut : (effectiveQuote?.amountOut ?? null)

    const dexLabel = (id: string) => DEX_REGISTRY[id]?.displayName ?? id
    // Shared with the DEX card (same query keys); empty unless the output is a stablecoin.
    const stableAlts = useStablecoinAlternatives({
        tokenIn,
        tokenOut,
        amountIn: amountInBigInt,
        enabled: !isWrapUnwrap,
    })
    const betterStable =
        amountOutRaw !== null && tokenOut
            ? pickBetterStable(
                  amountOutRaw,
                  tokenOut.decimals,
                  stableAlts.map((a) => ({ ...a, decimals: a.token.decimals }))
              )
            : null
    // Asked once per pair: "Keep" means keep, until the pair changes.
    const [keptStablePair, setKeptStablePair] = useState<string | null>(null)
    const stablePair = `${tokenIn?.address}-${tokenOut?.address}`

    const { priceMap } = useTokenPriceMap(chainId)
    const usdValue = (token: Token | null, amount: bigint | null): number | null => {
        if (!token || amount === null || amount <= 0n) return null
        const price = priceMap.get(getSwapAddress(token.address as Address, chainId).toLowerCase())
        return price ? Number(formatUnits(amount, token.decimals)) * price : null
    }
    const usdIn = formatUsd(usdValue(tokenIn, amountInBigInt))
    const usdOut = formatUsd(usdValue(tokenOut, amountOutRaw))

    // Aggregate routes split and cross DEXes, so no pool reports their impact. Measure it like
    // the SDK does for single routes: against the best marginal price available. Single routes'
    // marginal prices come back out of their own impact figures; cross-dex paths need a 1/1000
    // reference plan. That plan gets no routes on purpose — the split search ranks against the
    // routes' full-size quotes, which would make every 1/1000 split lose — and a split can't
    // beat its own two routes' marginal prices anyway.
    const refAmountIn = amountInBigInt / 1000n
    const aggRef = useAggregatePlan({
        tokenIn,
        tokenOut,
        amountIn: refAmountIn,
        allRoutes: NO_ROUTES,
        enabled: useAggPath && refAmountIn > 0n,
    })
    const aggImpact = useMemo(() => {
        if (!useAggPath || !aggPlan) return undefined
        const fromRoutes = [...allRoutes, ...Object.values(dexQuotes)].map((r) =>
            r.quote && r.priceImpact !== undefined
                ? idealOutFromImpact(r.quote.amountOut, r.priceImpact)
                : null
        )
        const fromCrossDex =
            aggRef && refAmountIn > 0n
                ? (aggRef.plan.predictedNetOut * amountInBigInt) / refAmountIn
                : null
        return priceImpactAgainst(aggPlan.predictedNetOut, [...fromRoutes, fromCrossDex])
    }, [useAggPath, aggPlan, allRoutes, dexQuotes, aggRef, refAmountIn, amountInBigInt])
    const shownImpact = useAggPath ? aggImpact : priceImpact
    const lpFeePct =
        displayRoute && !useAggPath
            ? routeLpFeePercent(
                  displayRoute.protocolType,
                  displayRoute.route.path.length - 1,
                  displayRoute.route.fees,
                  DEX_REGISTRY[displayRoute.dexId]?.v2FeeBps
              )
            : undefined
    const impact = priceImpactLevel(shownImpact)

    // Real transaction estimate when it can be simulated; before an approval it can't, so fall
    // back to the quoter's figure for the swap itself.
    const gasUnits = txGasEstimate ?? effectiveQuote?.gasEstimate
    const nativeToken = tokens.find((t) => isNativeToken(t.address as Address)) ?? null
    const gasCost = gasUnits && gasPrice ? gasUnits * gasPrice : null
    const gasNative =
        gasCost !== null && nativeToken
            ? `${formatBalance(gasCost, nativeToken.decimals)} ${nativeToken.symbol}`
            : null
    const gasUsd = formatUsd(usdValue(nativeToken, gasCost))
    const gasShort = gasUsd ?? gasNative

    const aggRouterAddress = getAggRouterDeployment(chainId)?.address
    const { data: aggFeeBps } = useReadContract({
        address: aggRouterAddress,
        abi: FEE_BPS_ABI,
        functionName: 'feeBps',
        chainId,
        query: { enabled: !!aggRouterAddress && useAggPath, staleTime: 5 * 60_000 },
    })
    // Direct DEX swaps go straight to the DEX router; only the aggregator could take a cut.
    const frontendFeeBps = useAggPath ? aggFeeBps : 0

    const queryClient = useQueryClient()
    const isRefreshingQuote = useIsFetching({ predicate: isQuoteQuery }) > 0
    const refreshQuote = () => queryClient.invalidateQueries({ predicate: isQuoteQuery })

    const buttonInput: SwapButtonInput = {
        isConnected,
        hasTokens: !!tokenIn && !!tokenOut,
        isSameToken: isSameTokenSwap,
        amountIn: amountInBigInt,
        balance: balanceInValue,
        isQuotePending,
        hasQuote: !!effectiveQuote || useAggPath,
        wrapOp: wrapOp ?? null,
        isKubUnwrapDirect,
        unwrap: {
            isApproving: isApprovingUnwrap,
            isConfirmingApproval: isConfirmingUnwrapApproval,
            isWithdrawing,
            isConfirmingWithdraw,
            isUnwrapping,
        },
        needsApproval: needsApprovalCheck,
        isApproving,
        isConfirmingApproval: !!isConfirmingApproval,
        isPreparing,
        isExecuting,
        isConfirmingSwap: !!isConfirmingSwap,
        impact,
        impactAcked,
        symbolIn: tokenIn?.symbol ?? 'Token',
        symbolOut: tokenOut?.symbol ?? 'Token',
        noRouteDex:
            !effectiveQuote && !useAggPath && bestQuoteDex && bestQuoteDex !== selectedDex
                ? dexLabel(selectedDex)
                : undefined,
    }
    const button = getSwapButtonState({
        ...buttonInput,
        symbolIn: shortSymbol(buttonInput.symbolIn),
        symbolOut: shortSymbol(buttonInput.symbolOut),
    })
    const buttonFullLabel = getSwapButtonState(buttonInput).label
    // The same text twice: full symbols for the tooltip, shortened ones on screen.
    const both = (build: (sym: (symbol: string) => string) => string) => ({
        text: build((x) => x),
        display: build(shortSymbol),
    })
    const showDetails = !!tokenIn && !!tokenOut && amountInBigInt > 0n && !isSameTokenSwap
    const impactClass = cn(
        impact === 'warn' && 'text-amber-600 dark:text-amber-400',
        impact === 'block' && 'text-negative'
    )
    const feesNode = (
        <>
            {lpFeePct !== undefined && `LP ${lpFeePct.toFixed(2)}% · `}
            {frontendFeeBps === undefined ? (
                '...'
            ) : frontendFeeBps === 0 ? (
                <span className="text-positive">No frontend fee</span>
            ) : (
                `Frontend ${(frontendFeeBps / 100).toFixed(2)}%`
            )}
        </>
    )
    const dexName = (id: string) => DEX_REGISTRY[id]?.displayName ?? id
    // One line per leg: share of the input (splits only), the DEXes it uses, its token path.
    const routeLines = planLegs
        ? planLegs.map((leg) => ({
              percent: planLegs.length > 1 ? leg.percent : null,
              dexes: [...new Set(leg.hops.map((h) => dexName(h.dexId)))].join(', '),
              path: [symbolOf(leg.hops[0]!.tokenIn), ...leg.hops.map((h) => symbolOf(h.tokenOut))],
          }))
        : displayRoute && tokenIn && tokenOut
          ? [
                {
                    percent: null,
                    dexes: dexName(displayRoute.dexId),
                    path: [
                        tokenIn.symbol,
                        ...displayRoute.route.intermediaryTokens.map((t) => t.symbol),
                        tokenOut.symbol,
                    ],
                },
            ]
          : []
    const detailRow = (
        label: string,
        value: ReactNode | { text: string; display: string },
        className?: string,
        hint?: ReactNode
    ) => (
        <div className="flex items-center justify-between gap-2">
            <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
                {label}
                {hint && <InfoHint content={hint} />}
            </span>
            {typeof value === 'string' ||
            (typeof value === 'object' && value !== null && 'display' in value) ? (
                <TruncatedText
                    {...(typeof value === 'string' ? { text: value } : value)}
                    className={cn('min-w-0 text-right font-medium', className)}
                />
            ) : (
                <span className={cn('min-w-0 truncate text-right font-medium', className)}>
                    {value}
                </span>
            )}
        </div>
    )
    const sym = (symbol: string) => (
        <TruncatedText text={symbol} display={shortSymbol(symbol)} className="max-w-[6rem]" />
    )
    const startSwap = () => {
        resetApproval()
        setFlowNeedsApproval(needsApprovalCheck)
        setTxOpen(true)
        if (needsApprovalCheck) {
            if (pinnedUseAgg === null) setPinnedUseAgg(liveUseAgg)
            approve()
        } else if (isKubUnwrapDirect) {
            if (!isUnwrapping && !isUnwrapSuccess) startUnwrap()
        } else if (!isPreparing) {
            if (pinnedUseAgg === null) setPinnedUseAgg(liveUseAgg)
            if (skipUnwrap) resetUnwrap()
            swap()
        }
    }
    const detailsSection =
        showDetails && !isQuotePending ? (
            <>
                {isWrapUnwrap && (
                    <Card className="bg-muted/50 p-1">
                        <CardContent className="space-y-1 p-3 text-xs">
                            {detailRow(
                                'Operation',
                                both((sym) =>
                                    wrapOperation === 'wrap'
                                        ? `Wrap ${sym(tokenOut!.symbol)}`
                                        : `Unwrap ${sym(tokenIn!.symbol)}`
                                )
                            )}
                            {detailRow('Rate', '1:1')}
                            {detailRow('Network fee', gasShort ?? '...', undefined, HINTS.gas)}
                        </CardContent>
                    </Card>
                )}
                {!isWrapUnwrap && amountOutRaw !== null && (
                    <Card className="bg-muted/50 p-1">
                        <CardContent className="p-3 text-xs">
                            <div className="flex items-center justify-between gap-2">
                                <button
                                    type="button"
                                    className="flex min-w-0 items-center gap-1 font-medium hover:underline"
                                    onClick={() => setIsRateFlipped(!isRateFlipped)}
                                    aria-label="Flip rate"
                                >
                                    <TruncatedText
                                        {...both((sym) =>
                                            !isRateFlipped
                                                ? `1 ${sym(tokenIn!.symbol)} = ${formatRate(amountInBigInt, tokenIn!.decimals, amountOutRaw, tokenOut!.decimals)} ${sym(tokenOut!.symbol)}`
                                                : `1 ${sym(tokenOut!.symbol)} = ${formatRate(amountOutRaw, tokenOut!.decimals, amountInBigInt, tokenIn!.decimals)} ${sym(tokenIn!.symbol)}`
                                        )}
                                    />
                                    <ArrowRightLeft className="h-3 w-3 shrink-0 text-muted-foreground" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowMore((v) => !v)}
                                    aria-expanded={showMore}
                                    aria-label={showMore ? 'Hide details' : 'Show details'}
                                    className="flex shrink-0 items-center gap-2 text-muted-foreground hover:text-foreground"
                                >
                                    {/* Never hidden by collapsing once it matters. */}
                                    {impact !== 'ok' && shownImpact !== undefined && (
                                        <span className={cn('font-medium', impactClass)}>
                                            PI {shownImpact.toFixed(2)}%
                                        </span>
                                    )}
                                    {gasShort && (
                                        <span className="flex items-center gap-1">
                                            <Fuel className="h-3 w-3" />
                                            {gasShort}
                                        </span>
                                    )}
                                    <ChevronDown
                                        className={cn(
                                            'h-3.5 w-3.5 transition-transform',
                                            showMore && 'rotate-180'
                                        )}
                                    />
                                </button>
                            </div>
                            {showMore && (
                                <div className="mt-2 space-y-1 border-t border-border/60 pt-2">
                                    {detailRow(
                                        `Min. received (${settings.slippage}% slippage)`,
                                        both(
                                            (sym) =>
                                                `${formatDisplayAmount(amountOutMinimum, tokenOut!.decimals)} ${sym(tokenOut!.symbol)}`
                                        ),
                                        undefined,
                                        HINTS.minReceived
                                    )}
                                    {detailRow(
                                        'Price impact',
                                        shownImpact === undefined
                                            ? useAggPath && !aggRef
                                                ? '...'
                                                : '—'
                                            : `${shownImpact < 0.01 ? '<0.01' : shownImpact.toFixed(2)}%`,
                                        impactClass,
                                        HINTS.priceImpact
                                    )}
                                    {detailRow('Fees', feesNode, undefined, HINTS.fees)}
                                    {detailRow(
                                        'Network fee',
                                        gasNative
                                            ? `${gasNative}${gasUsd ? ` (${gasUsd})` : ''}`
                                            : '...',
                                        undefined,
                                        HINTS.gas
                                    )}
                                    <div className="flex items-start justify-between gap-2">
                                        <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
                                            Route
                                            <InfoHint content={HINTS.route} />
                                        </span>
                                        <div className="flex min-w-0 flex-col items-end gap-0.5 font-medium">
                                            {routeLines.map((line, i) => (
                                                <span
                                                    key={i}
                                                    className="flex min-w-0 flex-wrap items-center justify-end gap-1"
                                                >
                                                    {line.percent !== null && (
                                                        <span className="text-muted-foreground">
                                                            {line.percent}%
                                                        </span>
                                                    )}
                                                    <span className="text-muted-foreground">
                                                        {line.dexes}
                                                    </span>
                                                    <span className="text-muted-foreground">·</span>
                                                    {line.path.map((symbol, j) => (
                                                        <Fragment key={j}>
                                                            {j > 0 && (
                                                                <span className="text-muted-foreground">
                                                                    →
                                                                </span>
                                                            )}
                                                            {sym(symbol)}
                                                        </Fragment>
                                                    ))}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                )}
                {impact === 'block' && shownImpact !== undefined && (
                    <div className="space-y-2 rounded-lg border border-negative/40 bg-negative/10 p-3 text-xs">
                        <div className="flex items-start gap-2 text-negative">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>
                                Price impact is {shownImpact.toFixed(2)}%. This trade moves the pool
                                price a lot and you may lose a large part of its value. Try a
                                smaller amount.
                            </span>
                        </div>
                        <label className="flex cursor-pointer items-center gap-2 text-foreground">
                            <input
                                type="checkbox"
                                checked={impactAcked}
                                onChange={(e) => setImpactAcked(e.target.checked)}
                                className="h-3.5 w-3.5 accent-[hsl(var(--negative))]"
                            />
                            I understand and want to swap anyway
                        </label>
                    </div>
                )}
                {!isWrapUnwrap && !useAggPath && !effectiveQuote && (
                    <Card className="bg-muted/50 p-1">
                        <CardContent className="p-3 text-center text-xs text-muted-foreground [overflow-wrap:anywhere]">
                            No route found for {sym(tokenIn!.symbol)} → {sym(tokenOut!.symbol)}. Try
                            a different amount or token pair.
                        </CardContent>
                    </Card>
                )}
            </>
        ) : null
    // While the next quote loads, the last settled one for this pair stays on screen (dimmed)
    // instead of a skeleton: swapping between the two on every keystroke made the card jump.
    // Written after commit, so a discarded render never becomes the snapshot.
    const pairKey = `${chainId}:${tokenIn?.address}:${tokenOut?.address}`
    const staleRef = useRef<{
        key: string
        details: ReactNode
        out: string
        usdOut: string | null
    } | null>(null)
    useEffect(() => {
        if (detailsSection) {
            staleRef.current = {
                key: pairKey,
                details: detailsSection,
                out: displayAmountOut,
                usdOut,
            }
        }
    })
    const stale = showDetails && staleRef.current?.key === pairKey ? staleRef.current : null
    return (
        <Card>
            <CardContent className="p-0">
                <div className="flex items-center justify-between px-6 pt-4">
                    <h2 className="text-base font-semibold">Swap</h2>
                    <div className="flex items-center gap-1">
                        {showDetails && !isWrapUnwrap && (
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label="Refresh quote"
                                title={`Refresh quote (auto every ${QUOTE_REFRESH_MS / 60_000} min)`}
                                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                onClick={refreshQuote}
                                disabled={isRefreshingQuote}
                            >
                                <RefreshCw
                                    className={cn('h-4 w-4', isRefreshingQuote && 'animate-spin')}
                                />
                            </Button>
                        )}
                        {onToggleChart && (
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label="Toggle price chart"
                                title="Toggle price chart"
                                className={cn(
                                    'h-8 w-8',
                                    showChart
                                        ? 'bg-accent text-accent-foreground'
                                        : 'text-muted-foreground hover:text-foreground'
                                )}
                                onClick={onToggleChart}
                            >
                                <CandlestickChart className="h-4 w-4" />
                            </Button>
                        )}
                        <SettingsMenu
                            slippage={settings.slippage}
                            defaultSlippage={DEFAULT_SLIPPAGE}
                            deadlineMinutes={settings.deadlineMinutes}
                            onSlippageChange={setSlippage}
                            onDeadlineChange={setDeadlineMinutes}
                            keepAmountAfterSwap={settings.keepAmountAfterSwap}
                            onKeepAmountAfterSwapChange={setKeepAmountAfterSwap}
                            anyStablecoin={settings.anyStablecoin}
                            onAnyStablecoinChange={setAnyStablecoin}
                        />
                    </div>
                </div>
                <div className="space-y-2 px-6 pb-6 pt-3">
                    <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="amount-in">From</Label>
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span>
                                Balance:{' '}
                                {tokenIn
                                    ? isLoadingBalanceIn
                                        ? '...'
                                        : formatBalance(balanceInValue, tokenIn.decimals)
                                    : '0'}
                            </span>
                            {isConnected &&
                                tokenIn &&
                                balanceInValue > 0n &&
                                ([25, 50, 100] as const).map((p) => (
                                    <button
                                        key={p}
                                        type="button"
                                        onClick={() => handlePercent(p)}
                                        className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground/80 transition-colors hover:bg-accent hover:text-foreground"
                                    >
                                        {p === 100 ? 'MAX' : `${p}%`}
                                    </button>
                                ))}
                        </div>
                    </div>
                    <div className="flex gap-2">
                        <Input
                            id="amount-in"
                            type="text"
                            placeholder="0"
                            className="flex-1 h-10 text-2xl font-medium md:text-2xl p-0"
                            autoComplete="off"
                            inputMode="decimal"
                            pattern="^[0-9]*\.?[0-9]*$"
                            value={amountIn}
                            onChange={(e) => {
                                const value = e.target.value
                                if (isValidNumberInput(value)) {
                                    setAmountIn(value)
                                }
                            }}
                        />
                        <TokenSelect token={tokenIn} tokens={tokens} onSelect={selectSide('in')} />
                    </div>
                    <div className="h-4 text-xs text-muted-foreground">{usdIn}</div>
                </div>
                <div className="relative flex items-center justify-center py-1">
                    <div className="absolute inset-x-0 top-1/2 h-px bg-border" />
                    <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Switch tokens"
                        className="relative z-10 h-8 w-8 rounded-full border bg-background transition-transform hover:rotate-180"
                        onClick={swapTokens}
                        disabled={!tokenIn || !tokenOut}
                    >
                        <ArrowDownUp className="h-4 w-4" />
                    </Button>
                </div>
                <div className="space-y-2 p-6">
                    <div className="flex items-center justify-between">
                        <Label htmlFor="amount-out">To</Label>
                        <span className="text-xs text-muted-foreground">
                            Balance:{' '}
                            {tokenOut
                                ? isLoadingBalanceOut
                                    ? '...'
                                    : formatBalance(balanceOutValue, tokenOut.decimals)
                                : '0'}
                        </span>
                    </div>
                    <div className="flex gap-2">
                        {isQuotePending && stale ? (
                            <Input
                                id="amount-out"
                                type="text"
                                className="flex-1 h-10 animate-pulse p-0 text-2xl font-medium text-muted-foreground md:text-2xl"
                                readOnly
                                aria-busy="true"
                                value={stale.out}
                            />
                        ) : isQuotePending && showDetails ? (
                            <div className="flex h-10 flex-1 items-center" aria-busy="true">
                                <div className="h-7 w-36 animate-pulse rounded-md bg-muted" />
                            </div>
                        ) : (
                            <Input
                                id="amount-out"
                                type="text"
                                placeholder="0"
                                className="flex-1 h-10 text-2xl font-medium md:text-2xl p-0"
                                readOnly
                                autoComplete="off"
                                value={displayAmountOut}
                            />
                        )}
                        <TokenSelect
                            token={tokenOut}
                            tokens={tokens}
                            onSelect={selectSide('out')}
                        />
                    </div>
                    <div className="h-4 text-xs text-muted-foreground">
                        {isQuotePending ? (
                            <span className="opacity-50">{stale?.usdOut}</span>
                        ) : (
                            usdOut
                        )}
                    </div>
                </div>
                <div className="space-y-4 p-6 pt-0">
                    {isQuotePending && stale ? (
                        <div
                            aria-busy="true"
                            className="pointer-events-none select-none space-y-4 opacity-50 transition-opacity"
                        >
                            {stale.details}
                        </div>
                    ) : isQuotePending && showDetails && !isWrapUnwrap ? (
                        // Same shape as the details card: summary line, plus the rows when expanded.
                        <Card className="bg-muted/50 p-1" aria-busy="true">
                            <CardContent className="p-3">
                                <div className="flex h-4 items-center justify-between">
                                    <div className="h-3 w-36 animate-pulse rounded bg-muted" />
                                    <div className="flex items-center gap-2">
                                        <div className="h-3 w-12 animate-pulse rounded bg-muted" />
                                        <ChevronDown
                                            className={cn(
                                                'h-3.5 w-3.5 text-muted-foreground/50',
                                                showMore && 'rotate-180'
                                            )}
                                        />
                                    </div>
                                </div>
                                {showMore && (
                                    <div className="mt-2 space-y-1 border-t border-border/60 pt-2">
                                        {['w-32', 'w-16', 'w-36', 'w-28', 'w-32'].map((w, i) => (
                                            <div
                                                key={i}
                                                className="flex h-4 items-center justify-between"
                                            >
                                                <div className="h-3 w-20 animate-pulse rounded bg-muted" />
                                                <div
                                                    className={cn(
                                                        'h-3 animate-pulse rounded bg-muted',
                                                        w
                                                    )}
                                                />
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    ) : (
                        detailsSection
                    )}
                    <Button
                        className="w-full"
                        size="lg"
                        variant={button.danger ? 'destructive' : 'default'}
                        disabled={button.disabled}
                        onClick={() => {
                            if (!isConnected) {
                                setIsConnectModalOpen(true)
                                return
                            }
                            if (betterStable && keptStablePair !== stablePair) {
                                setStableSwitch({
                                    token: betterStable.alt.token,
                                    amountOut: betterStable.alt.amountOut,
                                    dexId: null,
                                })
                                return
                            }
                            startSwap()
                        }}
                    >
                        <TruncatedText
                            text={buttonFullLabel}
                            display={button.label}
                            className="min-w-0"
                        />
                    </Button>
                </div>
                <ConnectModal open={isConnectModalOpen} onOpenChange={setIsConnectModalOpen} />
                {stableSwitch && tokenOut && (
                    <StableSwitchDialog
                        offer={stableSwitch}
                        current={tokenOut}
                        currentOut={
                            stableSwitch.dexId
                                ? (dexQuotes[stableSwitch.dexId]?.quote?.amountOut ?? null)
                                : amountOutRaw
                        }
                        currentImpact={
                            stableSwitch.dexId
                                ? dexQuotes[stableSwitch.dexId]?.priceImpact
                                : shownImpact
                        }
                        source={stableSwitch.dexId ? dexLabel(stableSwitch.dexId) : null}
                        onClose={() => setStableSwitch(null)}
                        onSwitch={() => {
                            setTokenOut(stableSwitch.token)
                            if (stableSwitch.dexId) {
                                setAutoSelectBestDex(false)
                                setSelectedDex(stableSwitch.dexId)
                            }
                            setStableSwitch(null)
                        }}
                        onKeep={() => {
                            setKeptStablePair(stablePair)
                            setStableSwitch(null)
                            if (!stableSwitch.dexId) startSwap()
                        }}
                    />
                )}

                <TxFlowDialog
                    open={txOpen}
                    onOpenChange={setTxOpen}
                    title={isKubUnwrapDirect ? 'Unwrap' : 'Swap'}
                    steps={swapSteps}
                    chainId={chainId}
                    onDone={() => {
                        resetApproval()
                        if (!settings.keepAmountAfterSwap) setAmountIn('')
                    }}
                />
            </CardContent>
        </Card>
    )
}
