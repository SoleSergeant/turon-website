/** What went wrong when a form was sent, in words an applicant can act on. */
export function sendProblem(error: unknown): string {
  const e = error as { message?: string; code?: string } | null;
  const text = e?.message ?? '';
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(text)) {
    return 'There is no internet connection right now. Your answers are saved in this browser: try again in a moment.';
  }
  if (e?.code === '23505' || /duplicate key/i.test(text)) return 'You have already applied with this account.';
  if (/jwt|refresh token|sign in/i.test(text)) return 'Please sign in again. Your answers are saved in this browser.';
  // Messages written for applicants by the database (deadline, capacity, closed). Anything technical is not shown.
  if (text && !/violates|syntax|column|relation|null value|row-level|constraint/i.test(text)) return text;
  return 'Something went wrong on our side. Your answers are saved in this browser: try again, or write to us if it happens again.';
}
