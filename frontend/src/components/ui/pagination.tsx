'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '@/lib/i18n';
import styles from './pagination.module.css';

interface PaginationProps {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

function getVisiblePages(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 3) {
    return [1, 2, 3, 'ellipsis', total];
  }
  if (current >= total - 2) {
    return [1, 'ellipsis', total - 2, total - 1, total];
  }
  return [1, 'ellipsis', current, 'ellipsis', total];
}

export function Pagination({
  page,
  totalPages,
  onChange,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}: PaginationProps) {
  const { locale, t } = useLanguage();
  const items = getVisiblePages(page, totalPages);

  return (
    <nav className={styles.pagination} aria-label="Pagination">
      {totalPages > 1 && (
        <>
          <button
            type="button"
            className={styles.arrow}
            onClick={() => onChange(Math.max(1, page - 1))}
            disabled={page <= 1}
            aria-label={t.common.prevPage}
          >
            <ChevronLeft size={16} />
          </button>

          {items.map((item, idx) =>
            item === 'ellipsis' ? (
              <span key={`e-${idx}`} className={styles.ellipsis}>
                ...
              </span>
            ) : (
              <button
                key={item}
                type="button"
                className={`${styles.pageBtn} ${item === page ? styles.pageBtnActive : ''}`}
                onClick={() => onChange(item)}
                aria-current={item === page ? 'page' : undefined}
              >
                {item}
              </button>
            ),
          )}

          <button
            type="button"
            className={styles.arrow}
            onClick={() => onChange(Math.min(totalPages, page + 1))}
            disabled={page >= totalPages}
            aria-label={t.common.nextPage}
          >
            <ChevronRight size={16} />
          </button>
        </>
      )}

      {hasMore && onLoadMore && (
        <button
          type="button"
          className={styles.loadMoreBtn}
          onClick={onLoadMore}
          disabled={loadingMore}
        >
          {loadingMore
            ? locale === 'vi'
              ? 'Đang tải...'
              : 'Loading...'
            : locale === 'vi'
              ? 'Tải thêm'
              : 'Load more'}
        </button>
      )}
    </nav>
  );
}
