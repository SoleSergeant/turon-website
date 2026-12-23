// Admin → Website text → Emails (089_email_texts.sql), and that sending uses the saved text. LOCAL database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { as, anon, sql } from './lib/db.mjs';
import { fixtures } from './lib/fixtures.mjs';
import { shot, close } from './lib/browser.mjs';
import { open, closeContexts, noProblems } from './lib/ui.mjs';

const ADMIN = 'https://admin.turon.one';
const T = (n) => `${n}@test.local`;
before(async () => { await fixtures(); sql('DELETE FROM email_texts'); });
after(async () => { sql('DELETE FROM email_texts'); await closeContexts(); await close(); });

/** Catches what would be emailed. */
async function catchMail(ctx) {
  const sent = [];
  await ctx.route(/functions\/v1\/send-email/, (r) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'x-e2e-local': '1' }; // answered here, never sent anywhere
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
    const b = r.request().postDataJSON(); sent.push(b);
    return r.fulfill({ headers: cors, json: { delivered: b.messages.map((m) => m.to), skipped: [] } });
  });
  return sent;
}

test('only admins read the texts and only owners change them', async () => {
  const row = { id: 'mun_reply', subject: 'S', body: '{message}', button: '' };
  const owner = await as(T('owner')), lead = await as(T('mun.lead'));
  assert.ok((await lead.from('email_texts').insert(row)).error);
  assert.ifError((await owner.from('email_texts').insert(row)).error);
  assert.equal((await lead.from('email_texts').select('id')).data.length, 1);
  assert.equal((await lead.from('email_texts').update({ subject: 'X' }).eq('id', 'mun_reply').select('id')).data.length, 0);
  assert.equal((await lead.from('email_texts').delete().eq('id', 'mun_reply').select('id')).data.length, 0);
  assert.deepEqual((await (await as(T('nobody'))).from('email_texts').select('id')).data, []);
  assert.ok((await anon().from('email_texts').select('id')).error);
  assert.ok((await owner.from('email_texts').update({ subject: 'a\nb' }).eq('id', 'mun_reply')).error, 'no line breaks in a subject');
  assert.equal(sql("SELECT updated_by FROM email_texts"), T('owner'));
  assert.ifError((await owner.from('email_texts').delete().eq('id', 'mun_reply')).error);
});

test('edit, preview, test email, save, then a reply uses it; reset brings the original back', async () => {
  const { ctx, page } = await open(T('owner'), `${ADMIN}/emails`);
  const sent = await catchMail(ctx);
  const nav = page.getByRole('navigation', { name: 'Emails' });
  const mail = page.frameLocator('iframe[title="Email preview"]');
  await mail.getByText('Dear Malika,').waitFor();
  await shot(page, 'emails-page');
  await nav.getByRole('button', { name: 'Reply to a contact message' }).click();
  const body = page.getByLabel('Message and sign-off');
  await body.fill('Hi {name},\n\nBest regards,\nTuron');
  await page.getByText('Keep {message} in the message', { exact: false }).waitFor();
  assert.ok(await page.getByRole('button', { name: 'Save', exact: true }).isDisabled());
  await body.fill('Salom {name},\n\n\n\nHurmat bilan,\nTuron <3');
  await body.evaluate((el) => { const at = el.value.indexOf('\n\n') + 2; el.setSelectionRange(at, at); });
  await page.getByRole('button', { name: 'Insert {message}' }).click();
  assert.match(await body.inputValue(), /^Salom \{name\},\n\n\{message\}\n\nHurmat/);
  await mail.getByText('Turon <3').waitFor();
  await page.getByRole('button', { name: 'Send me a test' }).click();
  await page.getByText('Test sent', { exact: true }).first().waitFor();
  assert.equal(sent[0].messages[0].to, T('owner'));
  assert.match(sent[0].messages[0].subject, /^\[Test\] Re: /);
  await nav.getByRole('button', { name: 'Accepted' }).first().click();
  await page.getByText('Discard them?', { exact: false }).waitFor();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Saved', { exact: true }).first().waitFor();
  await nav.getByText('Edited').waitFor();
  noProblems(ctx);

  sql("INSERT INTO contact_messages (full_name, email, subject, message) VALUES ('Mira {message}', 'mira@test.local', 'Fees', 'How much?')");
  const lead = await open(T('mun.lead'), `${ADMIN}/messages`);
  const out = await catchMail(lead.ctx);
  const card = lead.page.locator('div').filter({ hasText: 'How much?' }).last();
  await card.waitFor();
  await lead.page.getByRole('button', { name: 'Reply', exact: true }).first().click();
  await lead.page.getByPlaceholder(/Reply to Mira/).fill('It is free.');
  await lead.page.getByRole('button', { name: 'Send reply' }).click();
  await lead.page.getByText('Reply sent', { exact: true }).first().waitFor();
  assert.equal(out[0].messages[0].subject, 'Re: Fees');
  assert.match(out[0].messages[0].html, /Salom Mira,.*It is free\..*Hurmat bilan,<br>Turon &lt;3/s);
  assert.doesNotMatch(out[0].messages[0].html, /TuronMUN|mun\.turon/, 'contact replies come from Turon itself');
  assert.match(out[0].messages[0].html, /Turon · Fergana, Uzbekistan · <a href="https:\/\/turon\.one"/);

  await page.getByRole('button', { name: 'Use the original text' }).click();
  await page.getByRole('button', { name: 'Use the original', exact: true }).click();
  await page.getByText('Back to the original text').first().waitFor();
  assert.match(await body.inputValue(), /Best regards,\nTuron$/);
  assert.equal(sql('SELECT count(*) FROM email_texts'), '0');
});

test('when the texts cannot be read, nothing is sent', async () => {
  sql("DELETE FROM contact_messages; INSERT INTO contact_messages (full_name, email, subject, message) VALUES ('Mira M', 'mira@test.local', 'Fees', 'How much?')");
  const { ctx, page } = await open(T('mun.lead'), `${ADMIN}/messages`);
  const sent = await catchMail(ctx);
  await ctx.route(/rest\/v1\/email_texts/, (r) => r.abort());
  await page.getByRole('button', { name: 'Reply', exact: true }).first().click();
  await page.getByPlaceholder(/Reply to Mira/).fill('Hello');
  await page.getByRole('button', { name: 'Send reply' }).click();
  await page.getByText('Nothing was sent', { exact: false }).first().waitFor();
  assert.equal(sent.length, 0);
});

test('on a phone the page fits and a picker replaces the list', async () => {
  const { page } = await open(T('owner'), `${ADMIN}/emails`, { viewport: { width: 390, height: 844 } });
  await page.getByLabel('Email', { exact: true }).selectOption('debate_waitlisted');
  await page.getByRole('heading', { name: 'Turon Debate: Waiting list' }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const over = await page.locator('header nav a').evaluateAll((as) => as.filter((a) => a.scrollWidth > a.clientWidth).map((a) => a.innerText));
  assert.deepEqual(over, [], 'tabs do not run into each other');
  await shot(page, 'emails-phone');
});
