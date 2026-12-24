/** Error texts from the browser and the server, in words an admin or a visitor can act on. Our own messages pass unchanged. */
export function plainError(text: string): string {
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(text)) return 'There is no internet connection right now. Try again in a moment.';
  if (/jwt|refresh token/i.test(text)) return 'You have been signed out. Sign in again, then repeat this.';
  if (/edge function/i.test(text)) return 'Our server did not answer. Try again in a minute.';
  if (/row-level security|permission denied for/i.test(text)) return "This isn't allowed with your account.";
  return text;
}
