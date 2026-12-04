import { create } from 'zustand'
import type { Token } from '@/types/token'
import { devtools, persist } from 'zustand/middleware'
import type { DEXType } from '@/lib/dex-meta'
import type { SwapSettings, SwapState, QuoteResult, DexQuote } from '@/types/swap'

export interface StableSwitch {
    token: Token
    amountOut: bigint
    /** The DEX the offer came from, when picked in the DEX list; null for the best overall. */
    dexId: string | null
}
interface SwapStore extends SwapState {
    settings: SwapSettings
    selectedDex: DEXType
    dexQuotes: Record<DEXType, DexQuote>
    bestQuoteDex: DEXType | null
    aggRouteKind: 'split' | 'cross-dex' | null
    aggPredictedOut: bigint | null
    isUpdatingFromUrl: boolean

    setTokenIn: (token: Token | null) => void
    setTokenOut: (token: Token | null) => void
    setSelectedDex: (dex: DEXType) => void
    setAmountIn: (amount: string) => void
    setAmountOut: (amount: string) => void
    setQuote: (quote: QuoteResult | null) => void
    setIsLoading: (loading: boolean) => void
    setError: (error: string | null) => void
    setSlippage: (slippage: number) => void
    setSlippagePreset: (preset: '0.1' | '0.5' | '1' | 'custom') => void
    setDeadlineMinutes: (minutes: number) => void
    setExpertMode: (enabled: boolean) => void
    setAutoSelectBestDex: (enabled: boolean) => void
    setKeepAmountAfterSwap: (enabled: boolean) => void
    setAnyStablecoin: (enabled: boolean) => void
    /** A route paying out in another stablecoin, waiting for the user to accept or keep theirs. */
    stableSwitch: StableSwitch | null
    setStableSwitch: (offer: StableSwitch | null) => void
    setIsUpdatingFromUrl: (updating: boolean) => void
    setDexQuotes: (quotes: Record<DEXType, DexQuote>) => void
    setBestQuoteDex: (dexId: DEXType | null) => void
    setAggRouteKind: (kind: 'split' | 'cross-dex' | null) => void
    setAggPredictedOut: (amount: bigint | null) => void
    clearDexQuotes: () => void
    swapTokens: () => void
    reset: () => void
}

export const DEFAULT_SLIPPAGE = 0.5

const defaultSettings: SwapSettings = {
    slippage: DEFAULT_SLIPPAGE,
    slippagePreset: '0.5',
    deadlineMinutes: 20,
    expertMode: false,
    autoSelectBestDex: true,
    keepAmountAfterSwap: true,
    anyStablecoin: true,
}

const initialState: SwapState = {
    tokenIn: null,
    tokenOut: null,
    amountIn: '',
    amountOut: '',
    quote: null,
    isLoading: false,
    error: null,
    isUpdatingFromUrl: false,
}

export const useSwapStore = create<SwapStore>()(
    devtools(
        persist(
            (set, _get) => ({
                ...initialState,
                settings: defaultSettings,
                selectedDex: 'junoswap',
                dexQuotes: {},
                bestQuoteDex: null,
                aggRouteKind: null,
                aggPredictedOut: null,

                setTokenIn: (token) => set({ tokenIn: token }),

                setTokenOut: (token) => set({ tokenOut: token }),

                setSelectedDex: (dex) => set({ selectedDex: dex }),

                setAmountIn: (amount) => set({ amountIn: amount }),

                setAmountOut: (amount) => set({ amountOut: amount }),

                setQuote: (quote) => set({ quote }),

                setIsLoading: (loading) => set({ isLoading: loading }),

                setError: (error) => set({ error }),

                setSlippage: (slippage) =>
                    set((state) => ({
                        settings: {
                            ...state.settings,
                            slippage,
                            slippagePreset: ['0.1', '0.5', '1'].includes(slippage.toString())
                                ? (slippage.toString() as '0.1' | '0.5' | '1')
                                : 'custom',
                        },
                    })),

                setSlippagePreset: (preset) =>
                    set((state) => ({
                        settings: {
                            ...state.settings,
                            slippagePreset: preset,
                            slippage:
                                preset === 'custom' ? state.settings.slippage : parseFloat(preset),
                        },
                    })),

                setDeadlineMinutes: (minutes) =>
                    set((state) => ({
                        settings: {
                            ...state.settings,
                            deadlineMinutes: minutes,
                        },
                    })),

                setExpertMode: (enabled) =>
                    set((state) => ({
                        settings: {
                            ...state.settings,
                            expertMode: enabled,
                        },
                    })),

                setAutoSelectBestDex: (enabled) =>
                    set((state) => ({
                        settings: {
                            ...state.settings,
                            autoSelectBestDex: enabled,
                        },
                    })),

                setKeepAmountAfterSwap: (enabled) =>
                    set((state) => ({
                        settings: {
                            ...state.settings,
                            keepAmountAfterSwap: enabled,
                        },
                    })),

                setAnyStablecoin: (enabled) =>
                    set((state) => ({
                        settings: {
                            ...state.settings,
                            anyStablecoin: enabled,
                        },
                    })),

                stableSwitch: null,
                setStableSwitch: (offer) => set({ stableSwitch: offer }),

                // The typed amount stays put: amountOut is never written, so trading the two
                // used to blank the input on every flip.
                swapTokens: () =>
                    set((state) => ({
                        tokenIn: state.tokenOut,
                        tokenOut: state.tokenIn,
                        quote: null,
                    })),

                setIsUpdatingFromUrl: (updating) => set({ isUpdatingFromUrl: updating }),

                setDexQuotes: (quotes) => set({ dexQuotes: quotes }),
                setBestQuoteDex: (dexId) => set({ bestQuoteDex: dexId }),

                setAggRouteKind: (kind) => set({ aggRouteKind: kind }),
                setAggPredictedOut: (amount) => set({ aggPredictedOut: amount }),
                clearDexQuotes: () => set({ dexQuotes: {}, bestQuoteDex: null }),

                reset: () => set(initialState),
            }),
            {
                name: 'junoswap-swap-store',
                // v1: keep-amount and any-stablecoin became on by default; switch them on for
                // visitors who stored the old defaults.
                version: 1,
                migrate: (persisted, version) => {
                    const state = persisted as Partial<SwapStore>
                    if (version < 1 && state.settings) {
                        state.settings = {
                            ...state.settings,
                            keepAmountAfterSwap: true,
                            anyStablecoin: true,
                        }
                    }
                    return state as SwapStore
                },
                partialize: (state) => ({
                    settings: state.settings,
                }),
                merge: (persistedState, currentState) => {
                    const persisted = persistedState as Partial<SwapStore>
                    return {
                        ...currentState,
                        settings: {
                            ...defaultSettings,
                            ...persisted.settings,
                        },
                    }
                },
            }
        ),
        { name: 'junoswap-swap' }
    )
)
