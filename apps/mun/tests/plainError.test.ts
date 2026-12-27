import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plainError } from '../src/lib/plainError.ts';

test('technical messages become something a person can act on', () => {
  for (const t of ['TypeError: Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.']) assert.match(plainError(t), /no internet connection/i);
  for (const t of ['JWT expired', 'Invalid Refresh Token: Refresh Token Not Found']) assert.match(plainError(t), /sign in again/i);
  for (const t of ['Edge Function returned a non-2xx status code', 'Failed to send a request to the Edge Function']) assert.match(plainError(t), /did not answer/i);
  assert.match(plainError('new row violates row-level security policy for table "x"'), /isn't allowed/i);
  for (const c of ['media_devices_endpoint_check', 'push_subscriptions_device_check']) assert.match(plainError(`new row for relation "x" violates check constraint "${c}"`), /in this browser yet/);
});
test('our own messages are left alone', () => {
  for (const t of ["Côte d'Ivoire is not on UNSC's country roster. Add it in Committees first.", 'Applications are closed.', 'Could not load it (TypeError: Failed to fetch). Nothing was sent.', '']) assert.equal(plainError(t), t);
});
test('database and server texts never reach a visitor', () => {
  for (const t of [
    'relation "public.x" does not exist', 'column applications.foo does not exist', "Could not find the table 'public.x' in the schema cache", 'invalid input syntax for type uuid: "x"',
    'duplicate key value violates unique constraint "x_key"', 'null value in column "x" of relation "y" violates not-null constraint', 'canceling statement due to statement timeout',
    'Unexpected token \'<\', "<html>" is not valid JSON', 'Internal Server Error', 'upstream connect error or disconnect/reset before headers', 'JSON object requested, multiple (or no) rows returned',
  ]) assert.match(plainError(t), /went wrong on our side/i, t);
  assert.match(plainError('Invalid login credentials'), /don't match/);
  for (const t of ['This team does not exist.', 'Type the code again.', 'Record your answer first.', 'Table 4 is full.']) assert.equal(plainError(t), t);
});
