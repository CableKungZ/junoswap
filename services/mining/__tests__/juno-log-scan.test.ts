import { describe, expect, it } from 'vitest'
import { continueScan, parseScan, serializeScan, type JunoIncentiveRow } from '../juno-log-scan'

const row = (id: number): JunoIncentiveRow => ({
    key: { rewardToken: '0x1', pool: '0x2', startTime: 1, endTime: 2, refundee: '0x3' },
    incentiveId: `0x${id}`,
    reward: 10n ** 24n,
})

describe('continueScan', () => {
    it('covers every block once from the deploy block', async () => {
        const ranges: [bigint, bigint][] = []
        const scan = await continueScan(
            null,
            { deployBlock: 5n, latest: 200_004n },
            async (from, to) => {
                ranges.push([from, to])
                return []
            },
            () => {}
        )
        expect(ranges[0]?.[0]).toBe(5n)
        expect(ranges.at(-1)?.[1]).toBe(200_004n)
        ranges.slice(1).forEach(([from], i) => expect(from).toBe(ranges[i]![1] + 1n))
        expect(scan.scannedTo).toBe(200_004n)
    })

    it('resumes near the end of the last scan without listing a farm twice', async () => {
        const ranges: [bigint, bigint][] = []
        const scan = await continueScan(
            { scannedTo: 50_000n, rows: [row(1)] },
            { deployBlock: 0n, latest: 50_010n },
            async (from, to) => {
                ranges.push([from, to])
                return [row(1), row(2)]
            },
            () => {}
        )
        expect(ranges).toEqual([[49_901n, 50_010n]])
        expect(scan.rows.map((r) => r.incentiveId)).toEqual(['0x1', '0x2'])
    })

    it('keeps the finished batches when a later one fails', async () => {
        let saved: bigint | undefined
        await expect(
            continueScan(
                null,
                { deployBlock: 0n, latest: 200_000n },
                async (from) => {
                    if (from >= 80_000n) throw new Error('rpc')
                    return []
                },
                (scan) => {
                    saved = scan.scannedTo
                }
            )
        ).rejects.toThrow('rpc')
        expect(saved).toBe(79_999n)
    })
})

describe('parseScan', () => {
    it('restores what was saved', () => {
        const scan = { scannedTo: 36_163_317n, rows: [row(1)] }
        expect(parseScan(serializeScan(scan))).toEqual(scan)
    })

    it('drops a damaged cache', () => {
        expect(parseScan('{"scannedTo":')).toBeNull()
        expect(parseScan('{"scannedTo":"1"}')).toBeNull()
    })
})
