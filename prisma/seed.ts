import 'dotenv/config';
import { prisma } from '../src/lib/prisma';
import { createParty } from '../src/services/party.service';
import { partyFormSchema } from '../src/validations/party';

async function seed() {
  if (process.env.NODE_ENV === 'production' || process.env.DATABASE_URL !== 'file:./data/demo.db')
    throw new Error('Use the isolated demo database described in README.md.');
  if (await prisma.party.count()) return;
  await createParty(
    partyFormSchema.parse({
      name: 'Demo customer',
      accountType: 'CUSTOMER',
      openingBalance: '0',
      openingBalanceType: 'DEBIT',
      status: 'ACTIVE',
    }),
  );
}
seed().finally(() => prisma.$disconnect());
