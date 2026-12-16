/** PostgREST's db-max-rows on Supabase. A read past it is cut off with no error. */
export const PAGE_SIZE = 1000;

/**
 * Read every row of a query, one page at a time, until a short page.
 *
 * `readPage(from, to)` must apply `.range(from, to)` to a query with a stable
 * `.order()` that ends on a unique column, or rows can repeat or go missing
 * between pages. Throws on the first failed page: a partial result must never
 * be mistaken for the whole collection.
 *
 * @template T
 * @param {(from: number, to: number) => PromiseLike<{ data: T[] | null, error: any }>} readPage
 * @param {number} [pageSize]
 * @returns {Promise<T[]>}
 */
export async function readAllPages(readPage, pageSize = PAGE_SIZE) {
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await readPage(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < pageSize) return rows;
  }
}
