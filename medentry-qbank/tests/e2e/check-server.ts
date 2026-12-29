import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { BANK_VERSION } from '../../server/fixtures.js';

const databasePath = fileURLToPath(new URL('../../data/e2e.sqlite', import.meta.url));
const expectedIdentity = createHash('sha256').update(databasePath).digest('hex');

// Both browser requests through Vite and direct test/reset calls must target
// the disposable database, including during PW_REUSE_SERVER runs.
export default async function checkServer() {
  for (const port of [4173, 5173]) {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
      redirect: 'error',
      signal: AbortSignal.timeout(5_000),
    });
    const health = response.ok ? await response.json() : null;
    if (health?.ok !== true || health.runtimeMode !== 'test' || health.questionSource !== 'synthetic-fixtures'
      || health.bankVersion !== BANK_VERSION || health.databaseIdentity !== expectedIdentity) {
      throw new Error(`Refusing browser tests: port ${port} is not serving the isolated QBank test database and fixtures.`);
    }
  }
}
