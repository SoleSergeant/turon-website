/** Decisions have one name everywhere: the database's "approved" is "Accepted" on every screen. */
export const statusWord = (status: string) => (status === 'approved' ? 'Accepted' : status.charAt(0).toUpperCase() + status.slice(1));
