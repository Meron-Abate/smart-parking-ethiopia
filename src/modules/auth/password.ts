import bcrypt from "bcryptjs";

const COST = 12;
// Valid hash of a random string; compared when the account doesn't exist so response timing doesn't reveal it.
// Built lazily and asynchronously: a synchronous cost-12 hash at import blocked the server on every cold start.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= bcrypt.hash("timing-equaliser-not-a-real-password", COST));

export const hashPassword = (plain: string): Promise<string> => bcrypt.hash(plain, COST);

export async function verifyPassword(plain: string, hash: string | null): Promise<boolean> {
  const ok = await bcrypt.compare(plain, hash ?? (await getDummyHash()));
  return hash !== null && ok;
}
