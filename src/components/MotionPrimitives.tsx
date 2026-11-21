import React from 'react';
import { motion, Transition } from 'motion/react';

/**
 * Snappy iOS/Cupertino spring tuned for 60/120Hz OLED displays with zero overshoot.
 */
export const CUPERTINO_SPRING: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.8
};

export const FAST_EASE: Transition = {
  duration: 0.22,
  ease: [0.22, 1, 0.36, 1]
};

interface MotionCardProps {
  children: React.ReactNode;
  className?: string;
  index?: number;
}

/**
 * GPU-composited card entrance (transform + opacity only, zero layout thrash).
 */
export const MotionCard: React.FC<MotionCardProps> = ({
  children,
  className = '',
  index = 0
}) => {
  const delay = Math.min(index * 0.035, 0.21);
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...FAST_EASE, delay }}
      className={`transform-gpu ${className}`}
    >
      {children}
    </motion.div>
  );
};

interface GpuProgressBarProps {
  ratio: number; // 0..1
  colorClass: string;
  className?: string;
}

/**
 * Hardware-accelerated progress bar using transform scaleX instead of layout width.
 */
export const GpuProgressBar: React.FC<GpuProgressBarProps> = ({
  ratio,
  colorClass,
  className = ''
}) => {
  const clamped = Math.max(0, Math.min(1, ratio));
  return (
    <div className={`h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden ${className}`}>
      <motion.div
        className={`h-full w-full rounded-full origin-left transform-gpu ${colorClass}`}
        initial={{ scaleX: 0 }}
        animate={{ scaleX: clamped }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
};
