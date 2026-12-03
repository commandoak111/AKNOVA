import { signal } from '@angular/core';
import { createPagination } from './pagination';

describe('createPagination', () => {
  it('slices items by page and clamps safely when filtered list shrinks', () => {
    const source = signal(['a', 'b', 'c', 'd', 'e']);
    const pager = createPagination(source, 2);

    expect(pager.total()).toBe(5);
    expect(pager.totalPages()).toBe(3);
    expect(pager.items()).toEqual(['a', 'b']);
    expect(pager.startIndex()).toBe(1);
    expect(pager.endIndex()).toBe(2);

    pager.next();
    expect(pager.page()).toBe(2);
    expect(pager.items()).toEqual(['c', 'd']);

    pager.next();
    expect(pager.page()).toBe(3);
    expect(pager.items()).toEqual(['e']);

    source.set(['only']);
    expect(pager.page()).toBe(1);
    expect(pager.items()).toEqual(['only']);
  });
});
