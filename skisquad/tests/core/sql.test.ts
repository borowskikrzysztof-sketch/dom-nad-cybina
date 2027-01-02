import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
test('supabase/setup.sql jest zgodny z migracjami (npm run sql)', () => {
  const d = new URL('../../supabase/', import.meta.url), all = readdirSync(new URL('migrations/', d)).sort().map((f) => readFileSync(new URL(`migrations/${f}`, d), 'utf8')).join('');
  expect(readFileSync(new URL('setup.sql', d), 'utf8')).toContain(`begin;\n${all}commit;`);
});
