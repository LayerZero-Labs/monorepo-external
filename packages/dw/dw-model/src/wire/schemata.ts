import { z } from 'zod';

import { chainNameSchema } from '@layerzerolabs/layerzero-definitions';

import { filterChainsArgSchema, filterOperationsArgSchema } from '../filters';
import { PLANNER_CONCURRENCY } from './constants';

export const plannerBatchSizeSchema = z.int().min(1).max(PLANNER_CONCURRENCY);

export const plannerBatchSizeArgSchema = plannerBatchSizeSchema.default(PLANNER_CONCURRENCY);

export const wireWorkflowFilterArgsSchema = {
    filterChains: filterChainsArgSchema,
    filterOperations: filterOperationsArgSchema,
};

export const wireWorkflowChainResultSchema = z.object({
    sent: z.int().nonnegative(),
});

export const wireWorkflowChainStateSchema = wireWorkflowChainResultSchema.extend({
    srcChain: chainNameSchema.optional(),
    status: z.union([z.literal('RUNNING'), z.literal('COMPLETE')]).default('RUNNING'),
});

export type WireWorkflowChainState = z.infer<typeof wireWorkflowChainStateSchema>;
export type WireWorkflowChainResult = z.infer<typeof wireWorkflowChainResultSchema>;

export const planFailureSchema = z.object({
    error: z.string(),
    shards: z.array(z.string()),
    omittedShards: z.number().int().optional(),
});

export type PlanFailure = z.infer<typeof planFailureSchema>;

export const omittedPlanFailuresSchema = z.object({
    groups: z.number().int(),
    shards: z.number().int(),
});

export const planFailureReportSchema = z.object({
    planFailures: z.array(planFailureSchema),
    omittedPlanFailures: omittedPlanFailuresSchema.optional(),
    planFailuresUrl: z.string().optional(),
});

export type PlanFailureReport = z.infer<typeof planFailureReportSchema>;

export const wireWorkflowOrchestratorResultSchema = z.object({
    stateByChain: z.partialRecord(chainNameSchema, wireWorkflowChainResultSchema).default({}),
    ...planFailureReportSchema.partial().shape,
});

export const wireWorkflowOrchestratorStateSchema = wireWorkflowOrchestratorResultSchema.extend({
    status: z.union([z.literal('RUNNING'), z.literal('COMPLETE')]).default('RUNNING'),
});

export type WireWorkflowOrchestratorState = z.infer<typeof wireWorkflowOrchestratorStateSchema>;
export type WireWorkflowOrchestratorResult = z.infer<typeof wireWorkflowOrchestratorResultSchema>;
