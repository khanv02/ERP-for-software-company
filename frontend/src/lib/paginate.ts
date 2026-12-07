export interface PageSlice<T> {
  items: T[];
  page: number;
  totalPages: number;
  offset: number;
}

/** Pure client-side pagination slice with clamped page index. */
export function paginate<T>(
  list: readonly T[],
  requestedPage: number,
  pageSize = 5,
): PageSlice<T> {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(list.length / safeSize));
  const page = Math.min(Math.max(1, requestedPage), totalPages);
  const offset = (page - 1) * safeSize;
  return {
    items: list.slice(offset, offset + safeSize),
    page,
    totalPages,
    offset,
  };
}
