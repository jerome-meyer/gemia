import { useEffect, type ReactNode } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useDragControls,
  useMotionValue,
  useTransform,
  type PanInfo,
} from 'motion/react';
import { X } from 'lucide-react';

const DECEL_RATE = 0.998;
const SPRING_SETTLE = { type: 'spring' as const, bounce: 0, duration: 0.36 };

function projectMomentum(velocityPxPerSec: number): number {
  const vPerMs = velocityPxPerSec / 1000;
  return (vPerMs * DECEL_RATE) / (1 - DECEL_RATE);
}

function rubberband(offset: number, dimension = 240, constant = 0.55): number {
  const abs = Math.abs(offset);
  const damped = (abs * dimension * constant) / (dimension + constant * abs);
  return offset < 0 ? -damped : damped;
}

interface FluidGlassSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export function FluidGlassSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
}: FluidGlassSheetProps) {
  const y = useMotionValue(0);
  const scrimOpacity = useTransform(y, [0, 320], [1, 0]);
  const dragControls = useDragControls();

  useEffect(() => {
    if (!open) return;
    y.set(0);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, y]);

  const handleDrag = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y < 0) {
      y.set(rubberband(info.offset.y, 180, 0.35));
    }
  };

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const projectedY = info.offset.y + projectMomentum(info.velocity.y) * 0.25;
    if (projectedY > 130 || info.velocity.y > 700) {
      onClose();
    } else {
      animate(y, 0, {
        ...SPRING_SETTLE,
        velocity: info.velocity.y,
      });
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center md:items-center md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            className="fixed inset-0 bg-black/75 backdrop-blur-[3px]"
            style={{ opacity: scrimOpacity }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />

          <motion.div
            style={{ y }}
            initial={{ y: '100%', opacity: 0.92 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.85 }}
            transition={SPRING_SETTLE}
            drag="y"
            dragListener={false}
            dragControls={dragControls}
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0.14, bottom: 0.5 }}
            dragMomentum={false}
            onDrag={handleDrag}
            onDragEnd={handleDragEnd}
            className="ios26-glass-regular relative z-10 flex w-full max-w-lg flex-col rounded-t-[30px] md:rounded-[28px] max-h-[88dvh] overflow-hidden"
          >
            {/* Poignée + en-tête : seule zone qui déclenche le drag, pour ne jamais bloquer le scroll du contenu */}
            <div
              onPointerDown={(e) => dragControls.start(e)}
              className="shrink-0 touch-none select-none px-5 pt-3 pb-3.5 border-b border-white/[0.08] cursor-grab active:cursor-grabbing"
            >
              <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/30 md:hidden" />

              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[1.1rem] font-bold tracking-[-0.018em] text-white leading-snug">
                    {title}
                  </h2>
                  {subtitle && (
                    <p className="mt-1 text-[0.82rem] leading-snug text-white/60">{subtitle}</p>
                  )}
                </div>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={onClose}
                  aria-label="Fermer"
                  className="fluid-press flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/18"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Contenu scrollable indépendamment du geste de fermeture */}
            <div
              className="flex-1 overflow-y-auto overscroll-contain px-5 pt-4"
              style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))' }}
            >
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
