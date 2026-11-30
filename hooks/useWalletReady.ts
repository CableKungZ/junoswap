'use client'

import { useSyncExternalStore } from 'react'
import { wagmiConfig } from '@/lib/wagmi'

// A connector that hangs must not keep the page on a skeleton.
const RECONNECT_WAIT_MS = 3_000

let isReady = wagmiConfig.state.status === 'connected'
const listeners = new Set<() => void>()

function markReady() {
    if (isReady) return
    isReady = true
    listeners.forEach((listener) => listener())
}

// On every page load wagmi starts as disconnected on the first chain, then goes through connecting
// or reconnecting before it knows the real wallet and chain.
if (typeof window !== 'undefined') {
    const stop = wagmiConfig.subscribe(
        (state) => state.status,
        async (status) => {
            if (status === 'connected' || status === 'disconnected') {
                stop()
                markReady()
                return
            }
            setTimeout(markReady, RECONNECT_WAIT_MS)
            // Nobody to reconnect: do not wait for every connector to be probed.
            if (!(await wagmiConfig.storage?.getItem('recentConnectorId'))) markReady()
        }
    )
}

function subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
}

/** Whether the connected wallet and chain are known. Always false while hydrating. */
export function useWalletReady(): boolean {
    return useSyncExternalStore(
        subscribe,
        () => isReady,
        () => false
    )
}
