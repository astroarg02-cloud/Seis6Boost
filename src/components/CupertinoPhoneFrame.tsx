import React from 'react';
import { motion } from 'motion/react';
import { Wifi, BatteryMedium, Signal } from 'lucide-react';
import { FAST_EASE } from './MotionPrimitives';

interface CupertinoPhoneFrameProps {
  children: React.ReactNode;
  time?: string;
  isSimulatorView?: boolean;
}

export const CupertinoPhoneFrame: React.FC<CupertinoPhoneFrameProps> = ({
  children,
  time = '09:41',
  isSimulatorView = true
}) => {
  if (!isSimulatorView) {
    return (
      <motion.div
        key="expanded-frame"
        initial={{ opacity: 0, scale: 0.99 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={FAST_EASE}
        className="w-full max-w-6xl mx-auto transform-gpu"
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div
      key="phone-frame"
      initial={{ opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={FAST_EASE}
      className="relative mx-auto w-full max-w-[440px] sm:rounded-[52px] sm:border-[10px] sm:border-[#242428] bg-black sm:p-1.5 sm:shadow-2xl sm:ring-1 sm:ring-white/10 transform-gpu"
    >
      {/* Dynamic Island / Notch (Desktop frame only) */}
      <div className="hidden sm:flex absolute left-1/2 top-4 z-30 h-7 w-28 -translate-x-1/2 rounded-full bg-black ring-1 ring-white/10 items-center justify-between px-3 pointer-events-none">
        <div className="h-2.5 w-2.5 rounded-full bg-zinc-900 ring-1 ring-zinc-700/50" />
        <div className="h-3 w-3 rounded-full bg-emerald-500/15 ring-1 ring-emerald-400/35 flex items-center justify-center">
          <div className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
        </div>
      </div>

      {/* iOS Status Bar (Desktop frame only) */}
      <div className="hidden sm:flex relative z-20 items-center justify-between px-7 pt-3 pb-1 text-[13px] font-semibold text-white/90 tracking-tight pointer-events-none tabular-nums">
        <span>{time}</span>
        <div className="flex items-center space-x-1.5 text-white/80">
          <Signal className="w-3.5 h-3.5" />
          <Wifi className="w-3.5 h-3.5" />
          <BatteryMedium className="w-4 h-4 text-emerald-400" />
        </div>
      </div>

      {/* Screen Body: flows naturally with the main vertical scrollbar without nested scroll trapping */}
      <div className="relative w-full sm:rounded-[42px] bg-black pb-6 sm:pb-8 pt-1 sm:pt-2">
        {children}
      </div>

      {/* iOS Home Indicator */}
      <div className="hidden sm:block mx-auto mb-1.5 h-1 w-32 rounded-full bg-white/35 pointer-events-none" />
    </motion.div>
  );
};
