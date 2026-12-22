import { signupBrevoAllowed } from './signupBrevoGate.ts';

function equal(actual: unknown, expected: unknown, what: string) {
  if (actual !== expected) throw new Error(`${what}: expected ${expected}, got ${actual}`);
}

Deno.test('a production signup may be added to Brevo and welcomed', () => {
  equal(signupBrevoAllowed('https://mkegtssedjyqldysvzga.supabase.co'), true, 'production');
  equal(signupBrevoAllowed('https://mkegtssedjyqldysvzga.supabase.co/'), true, 'production with a slash');
});

Deno.test('a Staging signup never reaches Brevo, whatever secrets Staging holds', () => {
  equal(signupBrevoAllowed('https://uzrhfivnhdcfieuaxzip.supabase.co'), false, 'Staging');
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
    equal(signupBrevoAllowed(url), false, String(url));
  }
});
