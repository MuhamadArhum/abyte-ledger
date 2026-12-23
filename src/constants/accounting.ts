export const ACCOUNTING_MESSAGES = {
  partyArchived: 'This party is archived. Restore it before adding new transactions.',
  partyHasTransactions: 'This party cannot be deleted because it has financial transactions (including deleted ones). Archive it instead.',
  partyHasOpeningBalance: 'This party cannot be deleted because it has a non-zero opening balance.',
  transactionBeforeOpening: 'Transaction date cannot be earlier than the party’s opening balance date.',
} as const;
