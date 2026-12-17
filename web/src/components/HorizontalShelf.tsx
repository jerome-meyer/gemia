import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface HorizontalShelfProps {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}

/**
 * Rangée horizontale compatible tactile (mobile) et souris (desktop) avec boutons
 * Précédent / Suivant en Liquid Glass qui apparaissent automatiquement quand la rangée déborde.
 */
export function HorizontalShelf({
  title,
  subtitle,
  action,
  children,
  className = '',
  contentClassName = 'px-4 md:px-8',
}: HorizontalShelfProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateBounds = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 8);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  useEffect(() => {
    updateBounds();
    const el = scrollerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => updateBounds());
    ro.observe(el);
    window.addEventListener('resize', updateBounds);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateBounds);
    };
  }, [updateBounds, children]);

  const scrollByPage = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(260, Math.round(el.clientWidth * 0.78));
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  return (
    <section className={className}>
      {(title || action) && (
        <div className={`mb-3 flex items-end justify-between gap-3 ${contentClassName}`}>
          <div className="min-w-0">
            {title && <h2 className="type-section text-white">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-[0.78rem] text-white/55">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}

      <div className="group/shelf relative">
        <div
          ref={scrollerRef}
          onScroll={updateBounds}
          className={`no-scrollbar flex gap-4 lg:gap-5 overflow-x-auto pb-2 scroll-smooth ${contentClassName}`}
        >
          {children}
        </div>

        {/* Boutons de défilement Desktop (souris) */}
        {canLeft && (
          <button
            type="button"
            onClick={() => scrollByPage(-1)}
            aria-label="Faire défiler vers la gauche"
            className="fluid-press ios26-glass-clear hidden md:flex absolute left-2 top-1/2 z-20 h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-white opacity-0 transition-opacity duration-200 group-hover/shelf:opacity-100 focus:opacity-100"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}

        {canRight && (
          <button
            type="button"
            onClick={() => scrollByPage(1)}
            aria-label="Faire défiler vers la droite"
            className="fluid-press ios26-glass-clear hidden md:flex absolute right-2 top-1/2 z-20 h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-white opacity-0 transition-opacity duration-200 group-hover/shelf:opacity-100 focus:opacity-100"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>
    </section>
  );
}
