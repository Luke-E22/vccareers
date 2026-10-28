/**
 * Row types of the admin RPCs (20261028003000_admin.sql), derived from lib/data/database.types.ts,
 * which holds the admin tables and functions (supabase/tests/database-types.test.ts checks them
 * against the migrated database).
 */
import type { FunctionReturns } from "@/lib/data/database.types";

export type AdminEmployerRpcRow = FunctionReturns<"admin_employers">[number];

export type AdminClaimQueueRpcRow = FunctionReturns<"admin_claim_queue">[number];
