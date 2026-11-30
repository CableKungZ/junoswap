'use client'

import * as React from 'react'
import { WagmiProvider } from 'wagmi'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider } from 'next-themes'
import { wagmiConfig } from '@/lib/wagmi'
import '@/lib/lifi' // activates LI.FI SDK config (integrator + fee + EVM provider)
import '@/hooks/useWalletReady' // starts watching before wagmi reconnects

if (process.env.NODE_ENV === 'development' && typeof window !== 'undefined') {
    import('@locator/runtime').then((m) => m.default())
}

const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            refetchOnWindowFocus: false,
            retry: 1,
            staleTime: 30_000,
        },
    },
})

export function Providers({ children }: { children: React.ReactNode }) {
    return (
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
            <WagmiProvider config={wagmiConfig}>
                <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
            </WagmiProvider>
        </ThemeProvider>
    )
}
