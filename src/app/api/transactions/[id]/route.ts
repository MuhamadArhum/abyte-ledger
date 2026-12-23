import { privateApi } from '@/lib/company';
import type { NextRequest } from 'next/server';
import { assertSameOrigin, jsonSuccess, rateLimit, readJsonBody, runApi } from '@/lib/api';
import { notFound } from '@/lib/errors';
import { getTransaction, softDeleteTransaction, updateTransaction } from '@/services/transaction.service';
import { transactionUpdateSchema } from '@/validations/transaction';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

async function handleGET(req: NextRequest, ctx: Ctx) {
  return runApi(async () => {
    rateLimit(req, 'transaction-get', 300);
    const { id } = await ctx.params;
    const txn = await getTransaction(id);
    if (!txn) throw notFound('Transaction not found.');
    return jsonSuccess(txn);
  });
}

async function handlePATCH(req: NextRequest, ctx: Ctx) {
  return runApi(async () => {
    assertSameOrigin(req);
    rateLimit(req, 'transaction-update', 90);
    const { id } = await ctx.params;
    const body = await readJsonBody(req, transactionUpdateSchema);
    const txn = await updateTransaction(id, body);
    return jsonSuccess(txn);
  });
}

async function handleDELETE(req: NextRequest, ctx: Ctx) {
  return runApi(async () => {
    assertSameOrigin(req);
    rateLimit(req, 'transaction-delete', 60);
    const { id } = await ctx.params;
    const txn = await softDeleteTransaction(id);
    return jsonSuccess(txn);
  });
}

export const GET = privateApi(handleGET);
export const PATCH = privateApi(handlePATCH);
export const DELETE = privateApi(handleDELETE);
