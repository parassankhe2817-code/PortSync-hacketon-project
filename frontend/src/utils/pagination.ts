import type { EnvelopeMeta, PaginationMeta } from "@/types";

/** Build a PaginationMeta from the envelope meta, with safe fallbacks. */
export function paginationFromMeta(
  meta: EnvelopeMeta | undefined,
  page: number,
  pageSize: number,
  itemCount: number,
): PaginationMeta {
  const pagination = meta?.pagination;
  if (pagination) return pagination;
  const total = itemCount;
  return {
    page,
    page_size: pageSize,
    total,
    total_pages: Math.max(1, Math.ceil(total / Math.max(1, pageSize))),
    has_next: false,
    has_previous: page > 1,
  };
}
