-- Abyte Ledger initial schema (SQLite)
-- Monetary values are INTEGER minor units (paisa). Accounting dates are ISO date-only TEXT (YYYY-MM-DD).

-- CreateTable
CREATE TABLE "Party" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "partyCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "accountType" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "openingBalanceMinor" BIGINT NOT NULL DEFAULT 0,
    "openingBalanceType" TEXT NOT NULL DEFAULT 'DEBIT',
    "openingBalanceDate" TEXT,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Party_name_not_empty" CHECK (length(trim("name")) > 0),
    CONSTRAINT "Party_accountType_valid" CHECK ("accountType" IN ('PERSONAL', 'CUSTOMER', 'SUPPLIER', 'EMPLOYEE', 'BUSINESS', 'OTHER')),
    CONSTRAINT "Party_openingBalanceMinor_non_negative" CHECK ("openingBalanceMinor" >= 0),
    CONSTRAINT "Party_openingBalanceType_valid" CHECK ("openingBalanceType" IN ('DEBIT', 'CREDIT')),
    CONSTRAINT "Party_openingBalanceDate_required_when_non_zero" CHECK ("openingBalanceMinor" = 0 OR ("openingBalanceDate" IS NOT NULL AND length("openingBalanceDate") = 10)),
    CONSTRAINT "Party_status_valid" CHECK ("status" IN ('ACTIVE', 'ARCHIVED'))
);

-- CreateTable
CREATE TABLE "Transaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "transactionNumber" TEXT NOT NULL,
    "partyId" TEXT NOT NULL,
    "transactionDate" TEXT NOT NULL,
    "transactionType" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "description" TEXT NOT NULL,
    "referenceNumber" TEXT,
    "paymentMethod" TEXT,
    "notes" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "deletedAt" DATETIME,
    CONSTRAINT "Transaction_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "Party" ("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "Transaction_amountMinor_positive" CHECK ("amountMinor" > 0),
    CONSTRAINT "Transaction_type_valid" CHECK ("transactionType" IN ('DEBIT', 'CREDIT')),
    CONSTRAINT "Transaction_description_not_empty" CHECK (length(trim("description")) > 0),
    CONSTRAINT "Transaction_date_format" CHECK (length("transactionDate") = 10),
    CONSTRAINT "Transaction_paymentMethod_valid" CHECK ("paymentMethod" IS NULL OR "paymentMethod" IN ('CASH', 'BANK_TRANSFER', 'CHEQUE', 'ONLINE_PAYMENT', 'OTHER'))
);

-- CreateTable
CREATE TABLE "Settings" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'singleton',
    "companyName" TEXT NOT NULL DEFAULT 'Abyte Ledger',
    "companyLogo" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'PKR',
    "currencySymbol" TEXT NOT NULL DEFAULT 'Rs.',
    "dateFormat" TEXT NOT NULL DEFAULT 'DD-MM-YYYY',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Karachi',
    "financialYearStartMonth" INTEGER NOT NULL DEFAULT 7,
    "theme" TEXT NOT NULL DEFAULT 'SYSTEM',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Settings_singleton" CHECK ("id" = 'singleton'),
    CONSTRAINT "Settings_financialYearStartMonth_range" CHECK ("financialYearStartMonth" BETWEEN 1 AND 12),
    CONSTRAINT "Settings_theme_valid" CHECK ("theme" IN ('LIGHT', 'DARK', 'SYSTEM')),
    CONSTRAINT "Settings_dateFormat_valid" CHECK ("dateFormat" IN ('DD-MM-YYYY', 'MM-DD-YYYY', 'YYYY-MM-DD'))
);

-- CreateTable
CREATE TABLE "ChangeHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "previousData" TEXT,
    "newData" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChangeHistory_action_valid" CHECK ("action" IN ('CREATE', 'UPDATE', 'DELETE', 'RESTORE', 'ARCHIVE', 'UNARCHIVE', 'IMPORT', 'SETTINGS_UPDATE'))
);

-- CreateTable
CREATE TABLE "Sequence" (
    "name" TEXT NOT NULL PRIMARY KEY,
    "currentValue" INTEGER NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Sequence_currentValue_positive" CHECK ("currentValue" >= 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "Party_partyCode_key" ON "Party"("partyCode");

-- CreateIndex
CREATE INDEX "Party_name_idx" ON "Party"("name");

-- CreateIndex
CREATE INDEX "Party_status_idx" ON "Party"("status");

-- CreateIndex
CREATE INDEX "Party_accountType_idx" ON "Party"("accountType");

-- CreateIndex
CREATE INDEX "Party_status_accountType_idx" ON "Party"("status", "accountType");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_transactionNumber_key" ON "Transaction"("transactionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_idempotencyKey_key" ON "Transaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Transaction_partyId_idx" ON "Transaction"("partyId");

-- CreateIndex
CREATE INDEX "Transaction_transactionDate_idx" ON "Transaction"("transactionDate");

-- CreateIndex
CREATE INDEX "Transaction_transactionType_idx" ON "Transaction"("transactionType");

-- CreateIndex
CREATE INDEX "Transaction_deletedAt_idx" ON "Transaction"("deletedAt");

-- CreateIndex
CREATE INDEX "Transaction_paymentMethod_idx" ON "Transaction"("paymentMethod");

-- CreateIndex
CREATE INDEX "Transaction_partyId_transactionDate_idx" ON "Transaction"("partyId", "transactionDate");

-- CreateIndex
CREATE INDEX "Transaction_deletedAt_transactionDate_idx" ON "Transaction"("deletedAt", "transactionDate");

-- CreateIndex
CREATE INDEX "Transaction_deletedAt_transactionType_transactionDate_idx" ON "Transaction"("deletedAt", "transactionType", "transactionDate");

-- CreateIndex
CREATE INDEX "Transaction_createdAt_idx" ON "Transaction"("createdAt");

-- CreateIndex
CREATE INDEX "ChangeHistory_entityType_entityId_idx" ON "ChangeHistory"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "ChangeHistory_createdAt_idx" ON "ChangeHistory"("createdAt");
