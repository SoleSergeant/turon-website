/** The API returns at most 1,000 rows per request and doesn't say when it left some out. */
export const PAGE = 1000;

/**
 * Every row of a query, page after page. `page` must add `.range(from, to)` and an order that
 * never changes between pages (end it with `id`), or rows could be missed.
 */
export async function allRows<T, E>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: E | null }>):
  Promise<{ data: T[] | null; error: E | null }> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) return { data: null, error };
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) return { data: rows, error: null };
  }
}
