# Accounting rules

All amounts are integer paisa. The decimal parser accepts up to two fractional digits and an individual maximum of 9,999,999,999,999.99. Transactions must be positive. Direction supplies the sign. Changing the currency label never converts historical amounts.

From the business perspective a debit adds to the signed balance and a credit subtracts. Start with a positive debit opening or negative credit opening. Positive results are receivable, negative results are payable and zero is settled. For example a 95,000 credit followed by a 70,000 debit leaves 25,000 payable.

Compute each party independently, including archived parties. Sum positive balances for receivables and the absolute magnitudes of negative balances for payables. Net outstanding equals receivables less payables.

For a statement, carry forward valid activity before the start and include the original opening once. If the opening takes effect within the range, apply it before that day's entries as an adjustment outside ordinary turnover. Ignore later openings. Sort entries by date, creation timestamp and ID. The ledger computes running figures before search and pagination. Deleting an entry excludes it until restored. Edits and backdated entries change subsequent figures.

All-date views can include future entries. Check the selected end date for an as-of figure. This single-currency ledger cannot determine profit, cash flow or a full balance sheet.
