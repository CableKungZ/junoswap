'use client'

import {
    ArrowUpDown,
    ChevronDown,
    CirclePlay,
    Clock,
    Flag,
    LayoutGrid,
    LayoutList,
    List,
    type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Bone } from '@/components/earn/program-list'
import { cn } from '@/lib/utils'
import { FARM_SORT_OPTIONS } from '@/services/mining/farm-list'
import type { FarmSortKey, FarmStatusFilter, FarmView } from '@/types/earn'

interface MenuOption<T extends string> {
    key: T
    label: string
}

export function FarmSelectMenu<T extends string>({
    value,
    options,
    onChange,
    icon,
    ariaLabel,
}: {
    value: T
    options: readonly MenuOption<T>[]
    onChange: (value: T) => void
    icon?: React.ReactNode
    ariaLabel: string
}) {
    const current = options.find((option) => option.key === value)
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-9 gap-1.5" aria-label={ariaLabel}>
                    {icon}
                    <span>{current?.label ?? ariaLabel}</span>
                    <ChevronDown className="h-3.5 w-3.5 opacity-50" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup value={value} onValueChange={(next) => onChange(next as T)}>
                    {options.map((option) => (
                        <DropdownMenuRadioItem key={option.key} value={option.key}>
                            {option.label}
                        </DropdownMenuRadioItem>
                    ))}
                </DropdownMenuRadioGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}

/** Checkbox menu: nothing ticked reads as "all", so clearing the ticks removes the filter. */
export function FarmMultiSelectMenu<T extends string>({
    value,
    options,
    onChange,
    allLabel,
    icon,
    ariaLabel,
}: {
    value: readonly T[]
    options: readonly MenuOption<T>[]
    onChange: (value: T[]) => void
    allLabel: string
    icon?: React.ReactNode
    ariaLabel: string
}) {
    const picked = options.filter((option) => value.includes(option.key))
    const label =
        picked.length === 0
            ? allLabel
            : picked.length <= 2
              ? picked.map((option) => option.label).join(', ')
              : `${picked.length} selected`
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-9 gap-1.5" aria-label={ariaLabel}>
                    {icon}
                    <span>{label}</span>
                    <ChevronDown className="h-3.5 w-3.5 opacity-50" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                {options.map((option) => (
                    <DropdownMenuCheckboxItem
                        key={option.key}
                        checked={value.includes(option.key)}
                        // Keep the menu open so several can be ticked in one visit.
                        onSelect={(event) => event.preventDefault()}
                        onCheckedChange={(checked) =>
                            onChange(
                                options
                                    .map((o) => o.key)
                                    .filter((key) =>
                                        key === option.key ? checked : value.includes(key)
                                    )
                            )
                        }
                    >
                        {option.label}
                    </DropdownMenuCheckboxItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}

export const FARM_STATUS_ICON: Record<FarmStatusFilter, LucideIcon> = {
    all: LayoutList,
    active: CirclePlay,
    upcoming: Clock,
    ended: Flag,
}

/** Status toggle with how many farms are behind each, so nothing hides inside a menu. */
export function FarmStatusToggle<T extends string>({
    value,
    options,
    icons,
    counts,
    onChange,
    ariaLabel,
}: {
    value: T
    options: readonly MenuOption<T>[]
    icons: Record<T, LucideIcon>
    /** Undefined while they load. */
    counts: Record<T, number> | undefined
    onChange: (value: T) => void
    ariaLabel: string
}) {
    return (
        <div
            role="group"
            aria-label={ariaLabel}
            className="inline-flex max-w-full items-center gap-1 self-start overflow-x-auto rounded-xl bg-muted/50 p-1"
        >
            {options.map(({ key, label }) => {
                const Icon: LucideIcon = icons[key]
                return (
                    <button
                        key={key}
                        type="button"
                        aria-pressed={value === key}
                        onClick={() => onChange(key)}
                        className={cn(
                            'inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-1.5 py-2 text-xs font-medium tabular-nums sm:px-2 sm:py-1.5 sm:text-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            value === key
                                ? 'bg-background text-foreground shadow-sm'
                                : 'text-muted-foreground hover:text-foreground'
                        )}
                    >
                        <Icon className="hidden h-4 w-4 sm:block" aria-hidden />
                        {label}
                        {counts ? ` (${counts[key]})` : <Bone className="h-4 w-5" />}
                    </button>
                )
            })}
        </div>
    )
}

function ViewToggle({ value, onChange }: { value: FarmView; onChange: (view: FarmView) => void }) {
    const options: { key: FarmView; label: string; icon: React.ReactNode }[] = [
        { key: 'card', label: 'Card view', icon: <LayoutGrid className="h-4 w-4" /> },
        { key: 'table', label: 'Table view', icon: <List className="h-4 w-4" /> },
    ]
    return (
        <div className="inline-flex items-center gap-1 rounded-xl bg-muted/50 p-1">
            {options.map((option) => (
                <button
                    key={option.key}
                    type="button"
                    aria-label={option.label}
                    aria-pressed={value === option.key}
                    onClick={() => onChange(option.key)}
                    className={cn(
                        'rounded-lg p-1.5 transition-all',
                        value === option.key
                            ? 'bg-background text-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                    )}
                >
                    {option.icon}
                </button>
            ))}
        </div>
    )
}

interface FarmListToolbarProps {
    sort: FarmSortKey
    onSortChange: (sort: FarmSortKey) => void
    view: FarmView
    onViewChange: (view: FarmView) => void
    /** Section-specific filter menus, rendered ahead of the sort control. */
    filters?: React.ReactNode
    children?: React.ReactNode
}

export function FarmListToolbar({
    sort,
    onSortChange,
    view,
    onViewChange,
    filters,
    children,
}: FarmListToolbarProps) {
    return (
        <div className="flex flex-wrap items-center gap-2">
            {filters}
            <FarmSelectMenu
                value={sort}
                options={FARM_SORT_OPTIONS}
                onChange={onSortChange}
                icon={<ArrowUpDown className="h-3.5 w-3.5 opacity-70" />}
                ariaLabel="Sort by"
            />
            <ViewToggle value={view} onChange={onViewChange} />
            {children}
        </div>
    )
}
