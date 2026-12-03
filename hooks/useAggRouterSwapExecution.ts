'use client'

import { useMemo } from 'react'
import { keepPreviousData } from '@tanstack/react-query'
import {
    useWaitForTransactionReceipt,
    useSimulateContract,
    useEstimateGas,
    useSendTransaction,
    type UseSimulateContractParameters,
} from 'wagmi'
import { zeroAddress, type Address } from 'viem'
import { getAggregatePlan, planSwap } from '@coshi190/juno-moneta-sdk'
import type { Token } from '@/types/token'
import type { SwapResult } from '@/types/swap'
import { toastError } from '@/lib/toast'
import { useReferrer } from '@/hooks/useReferrer'
import { useDeadlineBase } from '@/hooks/useSwapExecution'

type AggregatePlan = NonNullable<Awaited<ReturnType<typeof getAggregatePlan>>>['plan']

interface UseAggRouterSwapExecutionParams {
    tokenIn: Token
    tokenOut: Token
    amountIn: bigint
    amountOutMinimum: bigint
    recipient: Address
    deadlineMinutes: number
    plan: AggregatePlan | null
    skipSimulation?: boolean
}

interface UseAggRouterSwapExecutionResult {
    swap: () => void
    canSwap: boolean
    result: SwapResult | null
    isPreparing: boolean
    isExecuting: boolean
    isConfirming: boolean
    isSuccess: boolean
    isError: boolean
    error: Error | null
    hash: Address | undefined
    simulationError: Error | null
    isWrapUnwrap: boolean
    /** Gas units for the real transaction; undefined until it can be estimated (e.g. pre-approval). */
    gasEstimate: bigint | undefined
}

export function useAggRouterSwapExecution({
    tokenIn,
    tokenOut,
    amountIn,
    amountOutMinimum,
    recipient,
    deadlineMinutes,
    plan,
    skipSimulation = false,
}: UseAggRouterSwapExecutionParams): UseAggRouterSwapExecutionResult {
    const referrer = useReferrer()
    const chainId = tokenIn.chainId
    const deadlineBase = useDeadlineBase()

    const swapPlan = useMemo<ReturnType<typeof planSwap> | null>(() => {
        if (!plan || amountIn <= 0n) return null
        try {
            return planSwap({
                chainId,
                tokenIn: tokenIn.address as Address,
                tokenOut: tokenOut.address as Address,
                amountIn,
                amountOutMin: amountOutMinimum,
                recipient,
                deadline: deadlineBase + deadlineMinutes * 60,
                referrer,
                aggregate: plan,
            })
        } catch {
            // Unroutable legs or no router on this chain — surfaced as a toast on submit.
            return null
        }
    }, [
        plan,
        chainId,
        tokenIn.address,
        tokenOut.address,
        amountIn,
        amountOutMinimum,
        recipient,
        deadlineMinutes,
        deadlineBase,
        referrer,
    ])

    const simulateConfig: UseSimulateContractParameters = {
        address: swapPlan?.call.address,
        abi: swapPlan?.call.abi,
        functionName: swapPlan?.call.functionName,
        args: swapPlan?.call.args,
        value: swapPlan?.call.value,
        chainId,
        query: {
            enabled: amountIn > 0n && !!swapPlan && !skipSimulation,
            placeholderData: keepPreviousData,
        },
    }
    const {
        data: simulationData,
        isLoading: isPreparing,
        isPlaceholderData,
        error: simulationError,
    } = useSimulateContract(simulateConfig)
    const { data: gasEstimate } = useEstimateGas({
        to: swapPlan?.call.address,
        data: swapPlan?.data,
        value: swapPlan?.call.value,
        account: recipient,
        chainId,
        query: {
            enabled: !!swapPlan && !skipSimulation && recipient !== zeroAddress,
            placeholderData: keepPreviousData,
        },
    })

    const {
        data: sendHash,
        sendTransaction,
        isPending: isExecuting,
        isError,
        error,
    } = useSendTransaction()
    const { isSuccess, isPending: isReceiptPending } = useWaitForTransactionReceipt({
        hash: sendHash,
    })

    const executeSwap = () => {
        if (!swapPlan) {
            toastError('Aggregation router not available for this route')
            return
        }
        if (isPlaceholderData) return
        if (!simulationData?.request) {
            toastError(
                (simulationError as Error) ??
                    new Error('Swap simulation failed. Please try again.'),
                'Swap simulation failed'
            )
            return
        }
        sendTransaction({
            to: swapPlan.call.address,
            data: swapPlan.data,
            value: swapPlan.call.value,
            chainId,
        })
    }

    return {
        swap: executeSwap,
        canSwap: !!simulationData?.request && !isPlaceholderData,
        result: null,
        isPreparing,
        isExecuting,
        isConfirming: !!sendHash && isReceiptPending,
        isSuccess,
        isError,
        error: error as Error | null,
        hash: sendHash,
        simulationError: simulationError as Error | null,
        gasEstimate,
        isWrapUnwrap: false,
    }
}
