import { useEffect, type ReactNode } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useTransform,
  type PanInfo,
} from 'motion/react';
import { X } from 'lucide-react';

const DECEL_RATE = 0.998;
const SPRING_SETTLE = { type: 'spring' as const, stiffness: 420, damping: 36, mass: 0.9 };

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

  useEffect(() => {
    if (!open) return;
    y.set(0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, y]);

  const handleDrag = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y < 0) {
      y.set(rubberband(info.offset.y, 180, 0.35));
    }
  };

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const projectedY = info.offset.y + projectMomentum(info.velocity.y) * 0.25;
    if (projectedY > 140 || info.velocity.y > 750) {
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
          className="fixed inset-0 z-50 flex items-end justify-center md:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
            style={{ opacity: scrimOpacity }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />

          <motion.div
            style={{ y }}
            initial={{ y: '100%', opacity: 0.9 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.85 }}
            transition={SPRING_SETTLE}
            drag="y"
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0.14, bottom: 0.5 }}
            dragMomentum={false}
            onDrag={handleDrag}
            onDragEnd={handleDragEnd}
            className="ios26-glass-regular relative z-10 w-full max-w-lg rounded-t-[32px] md:rounded-[32px] px-5 pt-3 pb-7 safe-bottom max-h-[88dvh] overflow-y-auto"
          >
            {/* Grabber pill iOS 26 */}
            <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-white/30" />

            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[1.15rem] font-bold tracking-[-0.02em] text-white">{title}</h2>
                {subtitle && (
                  <p className="mt-1 text-[0.84rem] leading-snug text-white/65">{subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer"
                className="fluid-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/15"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
