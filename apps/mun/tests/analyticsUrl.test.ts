import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyticsUrl } from '../src/lib/analyticsUrl.ts';

test('public pages are counted', () => {
  assert.equal(analyticsUrl('https://mun.turon.one/seasons/7'), 'https://mun.turon.one/seasons/7');
});

test('admin and chair pages are not', () => {
  for (const u of ['https://admin.turon.one/today', 'https://chair.turon.one/', 'https://team.turon.one/admin',
    'https://team.turon.one/admin/people', 'https://team.turon.one/tasks', 'https://team.turon.one/tasks/archive']) assert.equal(analyticsUrl(u), null, u);
});

test('codes and sign-in tokens are left out', () => {
  for (const host of ['mun', 'debat', 'team']) {
    const url = analyticsUrl(`https://${host}.turon.one/verify/SECRET123`);
    assert.ok(url && !url.includes('SECRET123') && url.includes('/verify/'), String(url));
  }
  assert.equal(analyticsUrl('https://mun.turon.one/auth/callback?code=abc&next=/x#access_token=t'), 'https://mun.turon.one/auth/callback');
});

test('a parent’s permission code is left out; the example page is counted as itself', () => {
  assert.equal(analyticsUrl('https://research.turon.one/parent/0123456789abcdef0123'), 'https://research.turon.one/parent/[code]');
  assert.equal(analyticsUrl('https://x.vercel.app/research/parent/0123456789abcdef0123'), 'https://x.vercel.app/research/parent/[code]');
  assert.equal(analyticsUrl('https://research.turon.one/parent/example'), 'https://research.turon.one/parent/example');
});

test('utm tags stay', () => {
  assert.equal(analyticsUrl('https://mun.turon.one/?utm_source=telegram&redirect=/x'), 'https://mun.turon.one/?utm_source=telegram');
});
