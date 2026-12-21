export function num(value: unknown, fallback = 0): number {
  if (value === null || value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function iso(value: unknown): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString();
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function pagination(query: Record<string, unknown>): {
  page: number;
  pageSize: number;
  offset: number;
} {
  const page = Math.min(1000, Math.max(1, Math.floor(num(query.page, 1))));
  const pageSize = Math.min(100, Math.max(5, Math.floor(num(query.pageSize, 20))));
  return { page, pageSize, offset: (page - 1) * pageSize };
}

/** Trims user supplied search terms before they reach `ILIKE`. */
export function searchTerm(value: unknown, maxLength = 120): string {
  return String(value ?? '')
    .trim()
    .slice(0, maxLength);
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}
