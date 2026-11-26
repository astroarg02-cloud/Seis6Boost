import React from 'react';
import { motion, Transition } from 'motion/react';

/**
 * Snappy iOS/Cupertino spring tuned for 60/120Hz OLED displays with zero overshoot.
 */
export const CUPERTINO_SPRING: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 36,
  mass: 0.78
};

export const SNAPPY_SPRING: Transition = {
  type: 'spring',
  stiffness: 560,
  damping: 38,
  mass: 0.7
};

export const FAST_EASE: Transition = {
  duration: 0.18,
  ease: [0.16, 1, 0.3, 1]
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
  const delay = Math.min(index * 0.028, 0.16);
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.99 }}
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
    <div className={`h-1.5 w-full rounded-full bg-zinc-800/90 overflow-hidden ${className}`}>
      <motion.div
        className={`h-full w-full rounded-full origin-left transform-gpu ${colorClass}`}
        initial={{ scaleX: 0 }}
        animate={{ scaleX: clamped }}
        transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
      />
    </div>
  );
};

interface CupertinoSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  muted?: boolean;
  size?: 'sm' | 'md';
  label?: string;
  activeColorClass?: string;
}

/**
 * Tactile iOS/Cupertino toggle switch with spring thumb and accessible role="switch".
 */
export const CupertinoSwitch: React.FC<CupertinoSwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  muted = false,
  size = 'md',
  label,
  activeColorClass = 'bg-blue-600'
}) => {
  const isSmall = size === 'sm';
  const trackCls = isSmall ? 'w-11 h-6' : 'w-12 h-7';
  const thumbCls = isSmall ? 'w-5 h-5' : 'w-6 h-6';
  const travel = isSmall ? 20 : 20;

  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.94 }}
      transition={SNAPPY_SPRING}
      onClick={() => onChange(!checked)}
      className={`${trackCls} rounded-full p-0.5 transition-colors duration-200 shrink-0 flex items-center cursor-pointer disabled:cursor-not-allowed transform-gpu ${
        checked
          ? activeColorClass
          : muted
          ? 'bg-zinc-800/90 opacity-60'
          : 'bg-zinc-700/90 hover:bg-zinc-600/90'
      }`}
    >
      <motion.div
        animate={{ x: checked ? travel : 0 }}
        transition={CUPERTINO_SPRING}
        className={`${thumbCls} rounded-full bg-white shadow-md transform-gpu`}
      />
    </motion.button>
  );
};
