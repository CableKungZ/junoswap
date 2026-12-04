import { describe, expect, it } from 'vitest'
import { concat } from 'viem'
import { readTrackingTag } from '@coshi190/juno-moneta-sdk'
import { trackingSuffix } from '@/lib/tracking'

const CALLDATA = '0x12345678abcd'
const USER = '0x1111111111111111111111111111111111111111'
const REF = '0x2222222222222222222222222222222222222222'

describe('trackingSuffix', () => {
    it('round-trips through the SDK reader with a referrer', () => {
        const tag = readTrackingTag(concat([CALLDATA, trackingSuffix(REF)]), USER)
        expect(tag).toEqual({ referrer: REF, binding: { referee: USER, referrer: REF } })
    })

    it('still tags the tx when there is no referrer', () => {
        const tag = readTrackingTag(concat([CALLDATA, trackingSuffix(null)]), USER)
        expect(tag).toEqual({ referrer: null, binding: null })
    })
})
