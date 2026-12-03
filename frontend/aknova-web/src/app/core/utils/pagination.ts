import { Signal, computed, signal } from '@angular/core';

export interface PaginationState<T> {
  page: Signal<number>;
  total: Signal<number>;
  totalPages: Signal<number>;
  items: Signal<T[]>;
  startIndex: Signal<number>;
  endIndex: Signal<number>;
  prev: () => void;
  next: () => void;
  reset: () => void;
}

/**
 * Provides reactive slice pagination over a filtered Signal array.
 */
export function createPagination<T>(source: Signal<T[]>, pageSize = 25): PaginationState<T> {
  const rawPage = signal(1);
  const total = computed(() => source().length);
  const totalPages = computed(() => Math.max(1, Math.ceil(total() / pageSize)));
  const page = computed(() => Math.min(rawPage(), totalPages()));
  const items = computed(() => {
    const start = (page() - 1) * pageSize;
    return source().slice(start, start + pageSize);
  });
  const startIndex = computed(() => (total() === 0 ? 0 : (page() - 1) * pageSize + 1));
  const endIndex = computed(() => Math.min(page() * pageSize, total()));

  return {
    page,
    total,
    totalPages,
    items,
    startIndex,
    endIndex,
    prev: () => rawPage.set(Math.max(1, page() - 1)),
    next: () => rawPage.set(Math.min(totalPages(), page() + 1)),
    reset: () => rawPage.set(1)
  };
}
