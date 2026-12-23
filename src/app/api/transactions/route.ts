import { privateApi } from '@/lib/company';
import type { NextRequest } from 'next/server';
import { assertSameOrigin, jsonSuccess, parseQuery, rateLimit, readJsonBody, runApi } from '@/lib/api';
import { createTransaction, listTransactions } from '@/services/transaction.service';
import { transactionFormSchema, transactionListQuerySchema } from '@/validations/transaction';

export const dynamic = 'force-dynamic';

async function handleGET(req: NextRequest) {
  return runApi(async () => {
    rateLimit(req, 'transactions-list', 300);
    const query = parseQuery(req, transactionListQuerySchema);
    const result = await listTransactions(query);
    return jsonSuccess(result);
  });
}

async function handlePOST(req: NextRequest) {
  return runApi(async () => {
    assertSameOrigin(req);
    rateLimit(req, 'transactions-create', 90);
    const body = await readJsonBody(req, transactionFormSchema);
    const { transaction, created } = await createTransaction(body);
    return jsonSuccess(transaction, { status: created ? 201 : 200 });
  });
}

export const GET = privateApi(handleGET);
export const POST = privateApi(handlePOST);
