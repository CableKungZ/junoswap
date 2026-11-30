'use client'

import { Card } from '@/components/ui/card'
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table'
import { FarmIdentity, FarmStatusBadge } from './farm-status-badge'
import { EndFarmButton } from './end-farm-button'
import { getFarmStatusAt } from '@/services/mining/farm-list'
import { formatRelativeTimeShort } from '@/lib/duration'
import { formatRewardAmount, formatTvl } from '@/lib/format'
import { getDisplayToken } from '@/lib/tokens'
import type { Incentive } from '@/types/earn'

interface SharedTableProps {
    incentives: readonly Incentive[]
    rewardValueUsd: Record<string, number | undefined>
    now: number
}

function RewardCell({ incentive }: { incentive: Incentive }) {
    return (
        <span className="whitespace-nowrap font-mono tabular-nums">
            {formatRewardAmount(incentive.totalRewardUnclaimed, incentive.rewardTokenInfo.decimals)}{' '}
            <span className="text-muted-foreground">
                {getDisplayToken(incentive.rewardTokenInfo).symbol}
            </span>
        </span>
    )
}

function ValueCell({ value }: { value: number | undefined }) {
    return (
        <span className="whitespace-nowrap tabular-nums">
            {value === undefined ? (
                <span className="text-muted-foreground">—</span>
            ) : (
                formatTvl(value)
            )}
        </span>
    )
}

function ScheduleCell({ incentive, now }: { incentive: Incentive; now: number }) {
    const status = getFarmStatusAt(incentive, now)
    const target = status === 'pending' ? incentive.startTime : incentive.endTime
    return (
        <span className="whitespace-nowrap text-muted-foreground">
            {status === 'pending' ? 'Opens ' : status === 'active' ? 'Ends ' : 'Ended '}
            {formatRelativeTimeShort(target, now)}
        </span>
    )
}

export function MyFarmTable({
    incentives,
    rewardValueUsd,
    now,
    onSettled,
}: SharedTableProps & { onSettled: () => void }) {
    return (
        <Card className="overflow-hidden">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead className="py-3 px-4">Farm</TableHead>
                        <TableHead className="py-3 px-4">Undistributed</TableHead>
                        <TableHead className="py-3 px-4">Value</TableHead>
                        <TableHead className="py-3 px-4">Status</TableHead>
                        <TableHead className="py-3 px-4 text-right">Staked</TableHead>
                        <TableHead className="py-3 px-4 text-right">Action</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {incentives.map((incentive) => (
                        <TableRow key={incentive.incentiveId} className="border-0">
                            <TableCell className="p-3 px-4">
                                <FarmIdentity
                                    incentive={incentive}
                                    size="sm"
                                    withProgram
                                    schedule={<ScheduleCell incentive={incentive} now={now} />}
                                />
                            </TableCell>
                            <TableCell className="p-3 px-4">
                                <RewardCell incentive={incentive} />
                            </TableCell>
                            <TableCell className="p-3 px-4">
                                <ValueCell value={rewardValueUsd[incentive.incentiveId]} />
                            </TableCell>
                            <TableCell className="p-3 px-4">
                                <FarmStatusBadge status={getFarmStatusAt(incentive, now)} />
                            </TableCell>
                            <TableCell className="p-3 px-4 text-right tabular-nums">
                                {incentive.numberOfStakes}
                            </TableCell>
                            <TableCell className="p-3 px-4 text-right">
                                <EndFarmButton
                                    incentive={incentive}
                                    onSettled={onSettled}
                                    size="sm"
                                />
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </Card>
    )
}
