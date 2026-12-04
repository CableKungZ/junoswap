import { describe, expect, it } from 'vitest'
import { farmGroupKey, formatAprRange, groupPrograms } from '@/services/earn/program-groups'
import type { Incentive } from '@/types/earn'

describe('groupPrograms', () => {
    it('keeps the order programs arrive in, across and within groups', () => {
        const groups = groupPrograms(['b1', 'a1', 'b2'], (p) => p[0]!)
        expect(groups).toEqual([
            { key: 'b', items: ['b1', 'b2'] },
            { key: 'a', items: ['a1'] },
        ])
    })
})

describe('farmGroupKey', () => {
    it('ignores token order, address case and fee tier', () => {
        const farm = (a: string, b: string, poolFee: number) =>
            ({ poolToken0: { address: a }, poolToken1: { address: b }, poolFee }) as Incentive
        expect(farmGroupKey(farm('0xAA', '0xbb', 500))).toBe(
            farmGroupKey(farm('0xBB', '0xaa', 3000))
        )
    })
})

describe('formatAprRange', () => {
    it('spans the lowest and highest known APR', () => {
        expect(formatAprRange([88, null, 12.4, undefined])).toBe('12.4% – 88.0%')
    })

    it('collapses to one figure when both ends read the same', () => {
        expect(formatAprRange([12.41, 12.44])).toBe('12.4%')
    })

    it('shows a dash when no program has an APR', () => {
        expect(formatAprRange([null, undefined])).toBe('—')
    })
})
