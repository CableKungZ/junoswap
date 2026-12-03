'use client'

import { useState } from 'react'
import type { Token } from '@/types/token'
import { useChainId } from 'wagmi'
import { useTokenBalances } from '@/hooks/useTokenBalance'
import { useTokenMetadata } from '@/hooks/useTokenMetadata'
import { useCustomTokensStore } from '@/store/custom-tokens-store'
import { Button } from '@/components/ui/button'
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Input } from '@/components/ui/input'
import { TokenIcon, TokenIconSkeleton } from '@/components/ui/token-icon'
import { EmptyState } from '@/components/ui/empty-state'
import { ChevronDown, Search, Copy, Loader2, Trash2, Plus, ArrowLeft } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatBalance, isValidTokenAddress } from '@/lib/tokens'
import { INTERMEDIARY_TOKENS } from '@/lib/routing-config'
import { isNativeToken } from '@/lib/wagmi'
import { toastSuccess } from '@/lib/toast'

function truncateAddress(address: string): string {
    if (!address || address.length < 10) return address
    return `${address.slice(0, 6)}...${address.slice(-4)}`
}

interface ImportTokenRowProps {
    address: string
    chainId: number
    onImport: (token: Token) => void
}

function ImportTokenRow({ address, chainId, onImport }: ImportTokenRowProps) {
    const { token, isLoading, isError } = useTokenMetadata(address, chainId)
    const addCustomToken = useCustomTokensStore((s) => s.addCustomToken)

    if (isLoading) {
        return (
            <div className="flex items-center gap-3 p-2">
                <TokenIconSkeleton size="sm" />
                <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-20 animate-pulse rounded bg-muted" />
                    <div className="h-2.5 w-32 animate-pulse rounded bg-muted" />
                </div>
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
        )
    }

    if (isError || !token) {
        return (
            <EmptyState
                title="Couldn't load token"
                description="No ERC-20 found at this address on the current network."
            />
        )
    }

    const handleImport = () => {
        addCustomToken(token)
        onImport(token)
    }

    return (
        <div
            role="button"
            tabIndex={0}
            onClick={handleImport}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') handleImport()
            }}
            className="flex items-center gap-3 w-full p-2 rounded-xl border border-transparent transition-all duration-150 hover:bg-muted/50"
        >
            <TokenIcon src={token.logo} symbol={token.symbol} size="sm" />
            <div className="min-w-0 flex-1 text-left">
                <div className="truncate text-sm font-medium" title={token.symbol}>
                    {token.symbol}
                </div>
                <div className="truncate text-xs text-muted-foreground">
                    {token.name || truncateAddress(token.address)}
                </div>
            </div>
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Plus className="h-3.5 w-3.5" />
                Import
            </span>
        </div>
    )
}

function ImportWarning() {
    return (
        <p className="mt-2 rounded-md bg-amber-500/10 p-2.5 text-xs text-amber-600 dark:text-amber-400">
            This token isn&apos;t on the Junoswap list. Anyone can create a token with any name,
            including fake copies of real ones. Check the contract address before trading.
        </p>
    )
}

interface TokenListProps {
    tokens: Token[]
    selectedToken?: Token | null
    disabledToken?: Token | null
    onSelect: (token: Token) => void
}

function TokenList({ tokens, selectedToken, disabledToken, onSelect }: TokenListProps) {
    const chainId = useChainId()
    const customTokens = useCustomTokensStore((s) => s.customTokens)
    const removeCustomToken = useCustomTokensStore((s) => s.removeCustomToken)
    const [searchQuery, setSearchQuery] = useState('')
    const [isImporting, setIsImporting] = useState(false)
    const [importAddress, setImportAddress] = useState('')
    // A pasted address arrives with whitespace often enough that trimming is the difference
    // between offering the import row and showing "No tokens found".
    const query = searchQuery.trim().toLowerCase()
    const matchingTokens = tokens.filter(
        (token) =>
            token.symbol.toLowerCase().includes(query) ||
            token.name?.toLowerCase().includes(query) ||
            token.address.toLowerCase().includes(query)
    )
    const canImport =
        isValidTokenAddress(query) && !tokens.some((t) => t.address.toLowerCase() === query)
    const {
        balances: _balances,
        rawBalances,
        isLoading: isLoadingBalances,
    } = useTokenBalances({
        tokens: matchingTokens,
        // One multicall either way; a cap here showed real holdings as 0 past the cutoff.
        limit: 500,
    })
    // Held tokens first, biggest raw-normalised holding on top; list order breaks ties.
    const heldAmount = (t: Token) => {
        const raw = rawBalances?.[t.address.toLowerCase()]
        return raw ? Number(raw) / 10 ** t.decimals : 0
    }
    const filteredTokens = [...matchingTokens].sort((a, b) => heldAmount(b) - heldAmount(a))
    const commonTokens = (() => {
        const cfg = INTERMEDIARY_TOKENS[chainId]
        const wanted = new Set(
            [cfg?.wrappedNative, ...(cfg?.stables ?? [])]
                .filter(Boolean)
                .map((a) => a!.toLowerCase())
        )
        return tokens.filter((t) => isNativeToken(t.address) || wanted.has(t.address.toLowerCase()))
    })()
    const handleCopyAddress = (e: React.MouseEvent, address: string) => {
        e.stopPropagation()
        navigator.clipboard.writeText(address)
        toastSuccess('Address copied to clipboard')
    }
    const getBalance = (tokenAddress: string) => {
        if (isLoadingBalances) return '...'
        const token = tokens.find((t) => t.address === tokenAddress)
        const rawBalance = rawBalances?.[tokenAddress.toLowerCase()]
        if (token && rawBalance !== undefined) {
            return formatBalance(rawBalance, token.decimals)
        }
        return '0'
    }
    const closeImport = () => {
        setIsImporting(false)
        setImportAddress('')
    }

    if (isImporting) {
        const address = importAddress.trim()
        const listed = tokens.some((t) => t.address.toLowerCase() === address.toLowerCase())
        return (
            <div className="flex flex-col">
                <div className="flex items-center gap-2 py-2">
                    <Button variant="ghost" size="icon" onClick={closeImport} aria-label="Back">
                        <ArrowLeft className="h-4 w-4" />
                    </Button>
                    <Input
                        autoFocus
                        placeholder="Paste token address (0x...)"
                        value={importAddress}
                        onChange={(e) => setImportAddress(e.target.value)}
                        spellCheck={false}
                    />
                </div>
                <div className="min-h-24 py-2">
                    {!address ? (
                        <EmptyState
                            title="Import a token"
                            description="Paste the contract address of the token on this network."
                        />
                    ) : !isValidTokenAddress(address) ? (
                        <EmptyState
                            title="Not a token address"
                            description="An address is 0x followed by 40 characters."
                        />
                    ) : listed ? (
                        <EmptyState
                            title="Already listed"
                            description="This token is already in the list."
                        />
                    ) : (
                        <>
                            <ImportTokenRow
                                address={address}
                                chainId={chainId}
                                onImport={(token) => {
                                    onSelect(token)
                                    closeImport()
                                }}
                            />
                            <ImportWarning />
                        </>
                    )}
                </div>
            </div>
        )
    }

    return (
        <div className="flex flex-col">
            <div className="py-2">
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        placeholder="Search name or paste address..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-9"
                    />
                </div>
            </div>
            {!query && commonTokens.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pb-2">
                    {commonTokens.map((token) => {
                        const isSelected = selectedToken?.address === token.address
                        return (
                            <button
                                key={token.address}
                                type="button"
                                disabled={isSelected}
                                onClick={() => onSelect(token)}
                                className={cn(
                                    'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                                    isSelected ? 'opacity-40' : 'hover:bg-muted/50'
                                )}
                            >
                                <TokenIcon src={token.logo} symbol={token.symbol} size="xs" />
                                <span className="max-w-[5rem] truncate" title={token.symbol}>
                                    {token.symbol}
                                </span>
                            </button>
                        )
                    })}
                </div>
            )}
            <ScrollArea className="h-96">
                <div className="py-2 pr-4">
                    {canImport ? (
                        <>
                            <ImportTokenRow
                                address={query}
                                chainId={chainId}
                                onImport={(token) => {
                                    onSelect(token)
                                    setSearchQuery('')
                                }}
                            />
                            <ImportWarning />
                        </>
                    ) : filteredTokens.length === 0 ? (
                        <EmptyState
                            title="No tokens found"
                            description="Import it by address if it isn't listed yet."
                        />
                    ) : (
                        <div className="space-y-1">
                            {filteredTokens.map((token) => {
                                const isSelected = selectedToken?.address === token.address
                                const isOpposite =
                                    disabledToken?.address.toLowerCase() ===
                                    token.address.toLowerCase()
                                const isDisabled = isSelected || isOpposite
                                const isCustom = customTokens.some(
                                    (t) =>
                                        t.chainId === token.chainId &&
                                        t.address.toLowerCase() === token.address.toLowerCase()
                                )
                                return (
                                    <div
                                        key={token.address}
                                        role="button"
                                        tabIndex={isDisabled ? -1 : 0}
                                        onClick={() => {
                                            if (!isDisabled) onSelect(token)
                                        }}
                                        aria-disabled={isDisabled}
                                        onKeyDown={(e) => {
                                            if (isDisabled) return
                                            if (e.key === 'Enter' || e.key === ' ') onSelect(token)
                                        }}
                                        className={cn(
                                            'flex items-center gap-3 w-full p-2 rounded-xl transition-all duration-150',
                                            isSelected && 'bg-muted/40 border border-border',
                                            isOpposite &&
                                                'border border-transparent opacity-40 cursor-not-allowed',
                                            !isDisabled &&
                                                'border border-transparent hover:bg-muted/50'
                                        )}
                                    >
                                        <div
                                            className={cn(
                                                'relative flex-shrink-0',
                                                isSelected && 'ring-2 ring-border rounded-full'
                                            )}
                                        >
                                            <TokenIcon
                                                src={token.logo}
                                                symbol={token.symbol}
                                                size="sm"
                                            />
                                        </div>
                                        <div className="min-w-0 flex-1 text-left">
                                            <div
                                                className={cn(
                                                    'flex min-w-0 items-baseline text-sm',
                                                    isSelected
                                                        ? 'font-semibold text-foreground'
                                                        : 'font-medium'
                                                )}
                                            >
                                                <span
                                                    title={token.symbol}
                                                    className="max-w-[10rem] shrink-0 truncate"
                                                >
                                                    {token.symbol}
                                                </span>
                                                {token.name && token.name !== token.symbol && (
                                                    <span
                                                        title={token.name}
                                                        className="ml-1.5 truncate text-xs font-normal text-muted-foreground"
                                                    >
                                                        {token.name}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                                <span className="font-mono">
                                                    {truncateAddress(token.address)}
                                                </span>
                                                <button
                                                    onClick={(e) =>
                                                        handleCopyAddress(e, token.address)
                                                    }
                                                    className="hover:text-foreground"
                                                >
                                                    <Copy className="h-3 w-3" />
                                                </button>
                                            </div>
                                        </div>
                                        <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                                            {getBalance(token.address)}
                                        </span>
                                        {isCustom && (
                                            <button
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    removeCustomToken(token)
                                                    toastSuccess('Token removed')
                                                }}
                                                aria-label={`Remove ${token.symbol}`}
                                                className="text-muted-foreground hover:text-destructive"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </div>
            </ScrollArea>
            <button
                type="button"
                onClick={() => setIsImporting(true)}
                className="flex w-full items-center justify-center gap-1.5 border-t border-border/50 py-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
                <Plus className="h-4 w-4" />
                Import new token address
            </button>
        </div>
    )
}

interface TokenSelectProps {
    token: Token | null
    tokens: Token[]
    disabledToken?: Token | null
    onSelect: (token: Token) => void
    className?: string
}

export function TokenSelect({
    token,
    tokens,
    disabledToken,
    onSelect,
    className,
}: TokenSelectProps) {
    const [open, setOpen] = useState(false)
    const handleSelect = (selectedToken: Token) => {
        onSelect(selectedToken)
        setOpen(false)
    }
    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button
                    variant="outline"
                    className={cn(
                        'min-w-32 h-10 justify-start px-3 rounded-xl',
                        !token && 'text-muted-foreground',
                        className
                    )}
                >
                    {token ? (
                        <div className="flex items-center gap-2">
                            <TokenIcon src={token.logo} symbol={token.symbol} size="xs" />
                            <span
                                className="max-w-[6rem] truncate font-medium"
                                title={token.symbol}
                            >
                                {token.symbol}
                            </span>
                        </div>
                    ) : (
                        'Select'
                    )}
                    <ChevronDown className="ml-auto h-5 w-5 opacity-50" />
                </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>Select a token</DialogTitle>
                </DialogHeader>
                <TokenList
                    tokens={tokens}
                    selectedToken={token}
                    disabledToken={disabledToken}
                    onSelect={handleSelect}
                />
            </DialogContent>
        </Dialog>
    )
}
