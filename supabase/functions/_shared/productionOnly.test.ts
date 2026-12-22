import { isProductionProject } from './productionOnly.ts';

function equal(actual: unknown, expected: unknown, what: string) {
  if (actual !== expected) throw new Error(`${what}: expected ${expected}, got ${actual}`);
}

Deno.test('feedback on the production project may be filed in Linear', () => {
  equal(isProductionProject('https://mkegtssedjyqldysvzga.supabase.co'), true, 'production');
  equal(isProductionProject('https://mkegtssedjyqldysvzga.supabase.co/'), true, 'production with a slash');
});

Deno.test('test feedback on Staging is never filed in Linear, whatever secrets Staging holds', () => {
  equal(isProductionProject('https://uzrhfivnhdcfieuaxzip.supabase.co'), false, 'Staging');
});

Deno.test('anything that is not exactly the production host is refused', () => {
  for (const url of [
    undefined,
    null,
    '',
    'not a url',
    'http://localhost:54321',
    'https://mkegtssedjyqldysvzga.supabase.co.evil.example',
    'https://evil.example/mkegtssedjyqldysvzga.supabase.co',
  ]) {
    equal(isProductionProject(url), false, String(url));
  }
});
