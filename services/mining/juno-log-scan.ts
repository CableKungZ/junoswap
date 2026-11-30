import type { IncentiveKey } from '@/types/earn'

export interface JunoIncentiveRow {
    key: IncentiveKey
    incentiveId: `0x${string}`
    reward: bigint
}

/** How far the log scan got, and what it found on the way. */
export interface JunoScan {
    scannedTo: bigint
    rows: JunoIncentiveRow[]
}

// The kub testnet RPC rejects getLogs ranges of 50k blocks ("exceeded max allowed range"); 10k works.
const LOG_CHUNK = 10_000n
const LOG_PARALLEL = 8
// Re-read the newest blocks on the next scan, in case the RPC had not settled on them yet.
const REORG_DEPTH = 100n

/** Continues a scan up to `latest`, handing back progress so an interrupted one can be resumed. */
export async function continueScan(
    previous: JunoScan | null,
    { deployBlock, latest }: { deployBlock: bigint; latest: bigint },
    fetchRange: (from: bigint, to: bigint) => Promise<JunoIncentiveRow[]>,
    onProgress: (scan: JunoScan) => void
): Promise<JunoScan> {
    const rows = new Map(previous?.rows.map((row) => [row.incentiveId, row]))
    const resumeAt = previous ? previous.scannedTo + 1n - REORG_DEPTH : deployBlock
    let from = resumeAt > deployBlock ? resumeAt : deployBlock
    let scan: JunoScan = previous ?? { scannedTo: deployBlock - 1n, rows: [] }

    while (from <= latest) {
        const ranges: [bigint, bigint][] = []
        while (ranges.length < LOG_PARALLEL && from <= latest) {
            const end = from + LOG_CHUNK - 1n
            const to = end < latest ? end : latest
            ranges.push([from, to])
            from = to + 1n
        }
        const found = await Promise.all(ranges.map(([a, b]) => fetchRange(a, b)))
        for (const row of found.flat()) rows.set(row.incentiveId, row)
        scan = { scannedTo: from - 1n, rows: [...rows.values()] }
        onProgress(scan)
    }
    return scan
}

export function serializeScan(scan: JunoScan): string {
    return JSON.stringify(scan, (_, value) =>
        typeof value === 'bigint' ? value.toString() : value
    )
}

/** Null for anything unreadable: a lost cache only costs a rescan. */
export function parseScan(text: string | null): JunoScan | null {
    if (!text) return null
    try {
        const raw = JSON.parse(text)
        return {
            scannedTo: BigInt(raw.scannedTo),
            rows: raw.rows.map((row: JunoIncentiveRow) => ({ ...row, reward: BigInt(row.reward) })),
        }
    } catch {
        return null
    }
}
