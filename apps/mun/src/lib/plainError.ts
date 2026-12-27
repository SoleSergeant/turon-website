/** Error texts from the browser and the server, in words an admin or a visitor can act on. Our own messages pass unchanged. */
// Only a text that starts as a technical one: our own sentences may quote an error and say more after it.
const starts = (text: string, what: string) => new RegExp(`^(\\w*Error: )?(${what})`, 'i').test(text);

// Database and server texts that say nothing to a visitor.
const TECHNICAL = [
  '(column|relation|table|schema|function|operator|type|record) ["\\w.]+( |\\().*(does not exist|not found|has no field)', 'could not find the (table|function|relationship|\'\\w+\' column)',
  'invalid input (syntax|value)', 'duplicate key value', 'null value in column', 'new row for relation', '(insert or update|update or delete) on table', 'value too long for type',
  'canceling statement', 'json object requested', 'cannot coerce', 'unexpected (token|end of)', 'syntax error', 'database error', '(an )?(invalid response|error occurred)', 'internal (server )?error',
  'upstream ', '(bad )?gateway', 'service (temporarily )?unavailable', 'deadlock', 'too many connections', 'remaining connection slots', 'could not serialize', 'infinite recursion', '<!doctype', '<html',
].join('|');

export function plainError(text: string): string {
  if (starts(text, 'failed to fetch|networkerror|load failed|network request failed')) return 'There is no internet connection right now. Try again in a moment.';
  if (starts(text, 'jwt|invalid refresh token|refresh token')) return 'You have been signed out. Sign in again, then repeat this.';
  if (starts(text, 'edge function|failed to send a request to the edge function')) return 'Our server did not answer. Try again in a minute.';
  if (/violates check constraint "(media_devices_endpoint|push_subscriptions_device)_check"/.test(text)) return "Notifications don't work in this browser yet. Use Chrome, Edge, Firefox or Safari instead.";
  if (starts(text, 'new row violates row-level security|permission denied for')) return "This isn't allowed with your account.";
  if (starts(text, 'invalid login credentials')) return 'That email and password don\'t match. Check both, or choose a new password.';
  if (starts(text, TECHNICAL)) return 'Something went wrong on our side. Try again in a minute.';
  return text;
}
