/**
 * Fetch all rows across Supabase PostgREST's 1,000-row response cap using `.range()`.
 */
export async function fetchAllPaginated<T = Record<string, unknown>>(
    fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
    pageSize = 500
): Promise<T[]> {
    const allRows: T[] = [];
    let from = 0;

    while (true) {
        const { data, error } = await fetchPage(from, from + pageSize - 1);
        if (error) throw error;
        if (!data || data.length === 0) break;
        allRows.push(...data);
        if (data.length < pageSize) break;
        from += pageSize;
    }

    return allRows;
}
