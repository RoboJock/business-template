import { useEffect, useState, type ReactNode } from "react";

const AUTO_MS = 60_000;

export function Slideshow({
  count,
  label,
  children,
  className = "",
  pageSize = 1,
  paused = false,
}: {
  count: number;
  label: string;
  children: (index: number) => ReactNode;
  className?: string;
  pageSize?: number;
  paused?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const size = Math.max(1, Math.min(pageSize, Math.max(count, 1)));
  const safeCount = Math.max(count, 1);
  const current = ((index % safeCount) + safeCount) % safeCount;
  const pageCount = Math.max(1, Math.ceil(count / size));
  const currentPage = Math.floor(current / size) % pageCount;

  useEffect(() => {
    setIndex(0);
  }, [count, size]);

  useEffect(() => {
    if (paused || count <= size) return;
    const timer = window.setInterval(() => {
      setIndex((value) => (value + size) % count);
    }, AUTO_MS);
    return () => window.clearInterval(timer);
  }, [count, size, paused]);

  if (count < 1) return null;

  function go(next: number) {
    setIndex(((next % count) + count) % count);
  }

  const visible = Array.from({ length: Math.min(size, count) }, (_, offset) => (current + offset) % count);

  return (
    <div
      className={`slideshow ${className}`.trim()}
      aria-roledescription="carousel"
      aria-label={label}
      style={{ ["--review-cols" as string]: String(visible.length) }}
    >
      <div className="slideshow-stage">
        {visible.map((itemIndex) => (
          <div key={`${itemIndex}-${current}`} className="slideshow-item">
            {children(itemIndex)}
          </div>
        ))}
      </div>
      {count > size ? (
        <div className="slideshow-controls">
          <button type="button" className="slideshow-arrow slideshow-prev" aria-label="Previous" onClick={() => go(current - size)}>
            <Chevron direction="left" />
          </button>
          <button type="button" className="slideshow-arrow slideshow-next" aria-label="Next" onClick={() => go(current + size)}>
            <Chevron direction="right" />
          </button>
          <div className="slideshow-dots" role="tablist" aria-label={`${label} slides`}>
            {Array.from({ length: pageCount }, (_, page) => (
              <button
                key={page}
                type="button"
                className={`slideshow-dot${page === currentPage ? " active" : ""}`}
                aria-label={`Show slide group ${page + 1} of ${pageCount}`}
                aria-current={page === currentPage ? "true" : undefined}
                onClick={() => go(page * size)}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        d={direction === "left" ? "M14.5 5.5 8 12l6.5 6.5" : "M9.5 5.5 16 12l-6.5 6.5"}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const STAR_PATH = "M12 3.4 14.7 9l6.1.6-4.6 4.1 1.4 6-5.6-3.3-5.6 3.3 1.4-6L3.2 9.6 9.3 9z";

export function Stars({ rating }: { rating: number }) {
  return (
    <div className="stars" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <svg key={value} viewBox="0 0 24 24" aria-hidden="true" className={value <= rating ? "star filled" : "star"}>
          <path d={STAR_PATH} />
        </svg>
      ))}
    </div>
  );
}

export function StarPicker({ value, onChange }: { value: number; onChange: (rating: number) => void }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;

  return (
    <div className="star-picker" role="radiogroup" aria-label="Rating" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          role="radio"
          aria-checked={value === star}
          aria-label={`${star} star${star === 1 ? "" : "s"}`}
          onMouseEnter={() => setHover(star)}
          onFocus={() => setHover(star)}
          onBlur={() => setHover(0)}
          onClick={() => onChange(star)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className={star <= shown ? "star filled" : "star"}>
            <path d={STAR_PATH} />
          </svg>
        </button>
      ))}
    </div>
  );
}
