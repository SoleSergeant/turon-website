// Layout on phones, tablets and laptops (the sizes CLAUDE.md lists):
//   - turon.one: every dial stop fits its screen (no inner scrolling), no sideways scroll.
//   - project sites and apply pages: no sideways scroll at phone widths.
// Run: node --test --test-concurrency=1 e2e/layout.test.mjs   (after e2e/build.sh)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { seed } from './lib/db.mjs';
import { context, settle, shot, close } from './lib/browser.mjs';

const SIZES = [[1366, 633], [1024, 768], [768, 1024], [390, 664], [360, 640]];
const STOPS = ['top', 'numbers', 'projects', 'milestones', 'about', 'join', 'faq', 'contact'];
after(close);

for (const [w, h] of SIZES) {
  test(`turon.one at ${w}x${h}: every stop fits`, async () => {
    const ctx = await context({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    const tooBig = [];
    for (const id of STOPS) {
      await page.goto(`https://turon.one/#${id}`);
      await settle(page, 900); // the parts rise in one after another
      const r = await page.evaluate((sid) => {
        const el = document.getElementById(sid);
        const wheel = document.documentElement.classList.contains('wheel');
        return { wheel, over: el.scrollHeight - el.clientHeight, sideways: document.documentElement.scrollWidth - window.innerWidth };
      }, id);
      assert.equal(r.wheel, true, 'the section dial is on');
      if (r.over > 2) tooBig.push(`${id} (+${r.over}px)`);
      if (r.sideways > 0) tooBig.push(`${id} sideways +${r.sideways}px`);
      if (r.over > 2) await shot(page, `layout-hub-${w}x${h}-${id}`);
    }
    assert.deepEqual(tooBig, [], `stops that need inner scrolling at ${w}x${h}`);
    assert.deepEqual(ctx.problems, [], ctx.problems.join('\n'));
    await ctx.close();
  });
}

const PAGES = ['https://research.turon.one/', 'https://vibe.turon.one/', 'https://vibe.turon.one/apply', 'https://research.turon.one/apply', 'https://research.turon.one/about', 'https://research.turon.one/timeline', 'https://research.turon.one/claims',
  'https://research.turon.one/papers', 'https://research.turon.one/parents', 'https://research.turon.one/help', 'https://research.turon.one/me', 'https://research.turon.one/parent/example',
  'https://debat.turon.one/', 'https://mun.turon.one/', 'https://mun.turon.one/register', 'https://admin.turon.one/', 'https://chair.turon.one/'];
for (const [w, h] of [[390, 664], [360, 640]]) {
  test(`project sites at ${w}x${h}: no sideways scrolling`, async () => {
    await seed();
    const ctx = await context({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    const wide = [];
    for (const url of PAGES) {
      await page.goto(url);
      await settle(page, 700);
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (extra > 0) { wide.push(`${url} +${extra}px`); await shot(page, `layout-wide-${w}-${url}`); }
    }
    assert.deepEqual(wide, []);
    assert.deepEqual(ctx.problems, [], ctx.problems.join('\n'));
    await ctx.close();
  });
}
