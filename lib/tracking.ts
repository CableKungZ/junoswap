import { concat, zeroAddress, type Address, type Hex } from 'viem'

// Same suffix the SDK's planSwap appends via appendTrackingTag (not exported): marker + referrer.
// The indexer reads it back with the SDK's readTrackingTag to mark the tx as frontend-originated.
const JUNOSWAP_CALLDATA_MARKER = '0x6a756e6f'

// Kill switch: set to 'off' and redeploy to send Durianfun swaps untagged. Untagged swaps can never be
// attributed to Junoswap afterwards.
export const DURIANFUN_TRACKING = process.env.NEXT_PUBLIC_DURIANFUN_TRACKING !== 'off'

export function trackingSuffix(referrer: Address | null): Hex {
    return concat([JUNOSWAP_CALLDATA_MARKER, referrer ?? zeroAddress])
}
