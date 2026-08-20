interface CommentIndicatorProps {
  /** Number of comments on the row. Nothing renders when this is 0. */
  count: number;
}

/**
 * A small dot shown beside a segment number when reviewers have left comments.
 *
 * Blue on purpose: green, orange and red already mean confirmed, pending and
 * error in these tables, so reusing one of them for a fourth concept would
 * misread at a glance.
 */
export function CommentIndicator({ count }: CommentIndicatorProps) {
  if (!count) return null;

  const label = `${count} comment${count === 1 ? "" : "s"}`;

  return (
    <span
      className="mr-1.5 inline-block h-2 w-2 shrink-0 rounded-full bg-blue-500 align-middle"
      title={label}
      aria-label={label}
      role="img"
    />
  );
}
