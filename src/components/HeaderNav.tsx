import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  LayoutDashboard,
  Stethoscope,
  AppWindow,
  Terminal,
  Target,
  FileCode,
  BookOpen,
  Smartphone,
  Maximize2,
  Download,
  Mic
} from 'lucide-react';
import { CUPERTINO_SPRING, SNAPPY_SPRING } from './MotionPrimitives';

export type ActiveTab = 'dashboard' | 'diagnostics' | 'apps' | 'terminal' | 'benchmark' | 'code' | 'guide';

interface HeaderNavProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  isPhoneFrame: boolean;
  onTogglePhoneFrame: () => void;
  onOpenVoiceAssistant?: () => void;
  logCount: number;
  pendingFaults?: number;
  targetAppsCount?: number;
}

export const HeaderNav: React.FC<HeaderNavProps> = ({
  activeTab,
  onTabChange,
  isPhoneFrame,
  onTogglePhoneFrame,
  onOpenVoiceAssistant,
  logCount,
  pendingFaults = 0,
  targetAppsCount = 0
}) => {
  const tabs = [
    { id: 'dashboard' as const, label: 'Dashboard', icon: LayoutDashboard },
    { id: 'diagnostics' as const, label: 'Fallas', icon: Stethoscope, badge: pendingFaults > 0 ? pendingFaults : undefined },
    { id: 'apps' as const, label: 'Apps 2º Plano', icon: AppWindow, badge: targetAppsCount > 0 ? targetAppsCount : undefined },
    { id: 'terminal' as const, label: 'Terminal', icon: Terminal, badge: logCount > 0 ? logCount : undefined },
    { id: 'benchmark' as const, label: 'Touch 300Hz', icon: Target },
    { id: 'code' as const, label: 'Flutter', icon: FileCode },
    { id: 'guide' as const, label: 'Guía', icon: BookOpen }
  ];

  return (
    <header className="sticky top-0 z-40 backdrop-blur-xl bg-[#050507]/85 border-b border-white/[0.08] px-4 sm:px-6 py-2.5">
      <div className="max-w-7xl mx-auto flex flex-col lg:flex-row items-center justify-between gap-3">
        {/* Zone 1: Brand & Actions Row on Mobile, Brand Zone on Desktop */}
        <div className="w-full lg:w-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 shrink-0">
            <motion.div
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.94 }}
              transition={SNAPPY_SPRING}
              className="w-9 h-9 rounded-xl overflow-hidden bg-white p-0.5 flex items-center justify-center border border-white/15 shrink-0 transform-gpu"
            >
              <img
                src="/assets/aistudio/1795533739884_8e5d1d5c.jpg"
                alt="Boost6"
                className="w-full h-full object-cover rounded-[10px]"
              />
            </motion.div>

            <div className="leading-tight">
              <span className="text-[16px] font-bold text-white tracking-tight block whitespace-nowrap">
                Boost6
              </span>
              <span className="text-[11px] text-zinc-400 block whitespace-nowrap">
                Optimizador · 𝗦𝗲𝗶𝘀𝟲 𝗧𝗲𝗮𝗺®
              </span>
            </div>
          </div>

          {/* Mobile quick actions */}
          <div className="flex lg:hidden items-center gap-2 shrink-0">
            {onOpenVoiceAssistant && (
              <motion.button
                whileTap={{ scale: 0.95 }}
                transition={SNAPPY_SPRING}
                onClick={onOpenVoiceAssistant}
                title="Asistente de Voz IA"
                className="px-2.5 py-2 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-200 border border-indigo-500/35 transition-colors flex items-center gap-1.5 text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5 text-indigo-300" />
                <span>Voz IA</span>
              </motion.button>
            )}
            {activeTab === 'dashboard' && (
              <motion.button
                whileTap={{ scale: 0.95 }}
                transition={SNAPPY_SPRING}
                onClick={onTogglePhoneFrame}
                title={isPhoneFrame ? 'Vista expandida' : 'Vista marco teléfono'}
                className="px-2.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 transition-colors flex items-center gap-1.5 text-[12px] font-medium whitespace-nowrap shrink-0"
              >
                {isPhoneFrame ? <Maximize2 className="w-3.5 h-3.5" /> : <Smartphone className="w-3.5 h-3.5" />}
                <span>{isPhoneFrame ? 'Expandir' : 'Móvil'}</span>
              </motion.button>
            )}
            <motion.a
              whileTap={{ scale: 0.95 }}
              transition={SNAPPY_SPRING}
              href="/assets/aistudio/opticboost-flutter_v2_f4581df7.zip"
              download="boost6-flutter.zip"
              className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white transition-colors flex items-center gap-1.5 text-[12px] font-semibold whitespace-nowrap shrink-0"
              title="Descargar paquete Flutter"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ZIP</span>
            </motion.a>
          </div>
        </div>

        {/* Zone 2: Tab Navigation */}
        <nav
          aria-label="Navegación principal"
          className="w-full lg:w-auto flex items-center p-1 rounded-2xl bg-zinc-900/90 border border-white/[0.08] overflow-x-auto scrollbar-none"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <motion.button
                key={tab.id}
                whileTap={{ scale: 0.96 }}
                transition={SNAPPY_SPRING}
                onClick={() => onTabChange(tab.id)}
                className={`relative px-3 py-2 rounded-xl text-[12.5px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer transform-gpu ${
                  isActive
                    ? 'text-white'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="headerActiveTab"
                    transition={CUPERTINO_SPRING}
                    className="absolute inset-0 rounded-xl bg-blue-600 shadow-sm shadow-blue-600/30"
                  />
                )}
                <Icon className="w-3.5 h-3.5 shrink-0 relative z-10" />
                <span className="relative z-10">{tab.label}</span>
                <AnimatePresence mode="popLayout">
                  {tab.badge !== undefined && (
                    <motion.span
                      key={tab.badge}
                      initial={{ scale: 0.75, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.75, opacity: 0 }}
                      transition={SNAPPY_SPRING}
                      className={`relative z-10 ml-0.5 px-1.5 py-0.5 rounded-md text-[10px] leading-none font-mono font-semibold tabular-nums ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : tab.id === 'diagnostics'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-blue-500/20 text-blue-300'
                      }`}
                    >
                      {tab.badge}
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.button>
            );
          })}
        </nav>

        {/* Zone 3: Desktop Actions */}
        <div className="hidden lg:flex items-center gap-2 shrink-0">
          {onOpenVoiceAssistant && (
            <motion.button
              whileTap={{ scale: 0.96 }}
              transition={SNAPPY_SPRING}
              onClick={onOpenVoiceAssistant}
              title="Abrir Asistente de Voz IA"
              className="px-3 py-2 rounded-xl bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-200 border border-indigo-500/35 transition-colors flex items-center gap-1.5 text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transform-gpu"
            >
              <Mic className="w-3.5 h-3.5 text-indigo-300" />
              <span>Voz IA</span>
            </motion.button>
          )}
          {activeTab === 'dashboard' && (
            <motion.button
              whileTap={{ scale: 0.96 }}
              transition={SNAPPY_SPRING}
              onClick={onTogglePhoneFrame}
              title={isPhoneFrame ? 'Vista expandida' : 'Vista marco teléfono'}
              className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 transition-colors flex items-center gap-1.5 text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transform-gpu"
            >
              {isPhoneFrame ? <Maximize2 className="w-3.5 h-3.5 text-blue-400" /> : <Smartphone className="w-3.5 h-3.5 text-blue-400" />}
              <span>{isPhoneFrame ? 'Expandir' : 'Marco Móvil'}</span>
            </motion.button>
          )}

          <motion.a
            whileTap={{ scale: 0.96 }}
            transition={SNAPPY_SPRING}
            href="/assets/aistudio/opticboost-flutter_v2_f4581df7.zip"
            download="boost6-flutter.zip"
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white transition-colors flex items-center gap-1.5 text-[12px] font-semibold whitespace-nowrap shrink-0 shadow-sm shadow-blue-600/25 transform-gpu"
            title="Descargar paquete Flutter"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Descargar ZIP</span>
          </motion.a>
        </div>
      </div>
    </header>
  );
};
