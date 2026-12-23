import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeSubject, mimeParts, plainText } from '../supabase/functions/send-email/mime.ts';

const decode = (s: string) => Buffer.from(s, 'base64').toString('utf8');

test('the body arrives exactly as written, in short lines', () => {
  const html = '<p>Hello</p>          \n   \n.\nO‘zbekiston, Фергана = 100%'.repeat(20);
  const [text, page] = mimeParts(html, 'Hi \n.\nthere');
  assert.equal(decode(page.content), html);
  assert.equal(decode(text.content), 'Hi \n.\nthere');
  for (const l of page.content.split('\r\n')) assert.ok(l.length <= 76 && /^[A-Za-z0-9+/=]+$/.test(l), l);
  assert.match(page.mimeType, /^text\/html/);
});

test('without its own text, the words come from the page', () => {
  assert.equal(
    plainText('<html><body><p>Dear Mira,</p>\n   <p>1 &lt; 2<br>Yes</p> <p><a href="https://a.b/c">Open</a></p><a href="https://mun.turon.one">mun.turon.one</a></body></html>'),
    'Dear Mira,\n\n1 < 2\nYes\n\nOpen: https://a.b/c\n\nmun.turon.one');
});

test('subjects: English stays, other letters become short encoded words', () => {
  assert.equal(encodeSubject('Re: Fees = 100%'), 'Re: Fees = 100%');
  const subject = 'Re: To‘lov haqida savol — оплата за участие в конференции 🎉 va yana bir narsa';
  const words = encodeSubject(subject).trim().split(' ');
  assert.ok(words.length > 1 && words.every(w => w.length <= 75));
  assert.equal(words.map(w => decode(w.slice(10, -2))).join(''), subject);
  assert.match(encodeSubject('=?fake?='), /^ =\?utf-8\?B\?/);
});
