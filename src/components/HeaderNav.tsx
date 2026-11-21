import React from 'react';
import { motion } from 'motion/react';
import { LayoutDashboard, Stethoscope, Terminal, Target, FileCode, BookOpen, Smartphone, Maximize2, Download } from 'lucide-react';
import { CUPERTINO_SPRING } from './MotionPrimitives';

export type ActiveTab = 'dashboard' | 'diagnostics' | 'terminal' | 'benchmark' | 'code' | 'guide';

interface HeaderNavProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  isPhoneFrame: boolean;
  onTogglePhoneFrame: () => void;
  logCount: number;
  pendingFaults?: number;
}

export const HeaderNav: React.FC<HeaderNavProps> = ({
  activeTab,
  onTabChange,
  isPhoneFrame,
  onTogglePhoneFrame,
  logCount,
  pendingFaults = 0
}) => {
  const tabs = [
    { id: 'dashboard' as const, label: 'Dashboard OLED', icon: LayoutDashboard },
    { id: 'diagnostics' as const, label: 'Detector de Fallas', icon: Stethoscope, badge: pendingFaults > 0 ? pendingFaults : undefined },
    { id: 'terminal' as const, label: 'Shell Terminal', icon: Terminal, badge: logCount > 0 ? logCount : undefined },
    { id: 'benchmark' as const, label: 'Touch Latency (300Hz)', icon: Target },
    { id: 'code' as const, label: 'Código Flutter', icon: FileCode },
    { id: 'guide' as const, label: 'Guía Shizuku & Root', icon: BookOpen }
  ];

  return (
    <header className="sticky top-0 z-50 backdrop-blur-xl bg-black/75 border-b border-white/10 px-4 py-3">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
        {/* Brand / Logo */}
        <div className="flex items-center space-x-3">
          <motion.div
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            transition={CUPERTINO_SPRING}
            className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-blue-600 via-blue-500 to-cyan-400 p-0.5 flex items-center justify-center shadow-lg shadow-blue-500/30 transform-gpu"
          >
            <div className="w-full h-full rounded-[14px] bg-black flex items-center justify-center">
              <span className="font-extrabold text-[15px] bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-cyan-300">
                S6
              </span>
            </div>
          </motion.div>

          <div>
            <div className="flex items-center space-x-2">
              <span className="text-[17px] font-bold text-white tracking-tight">Seis6 Boost</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                SHIZUKU / ROOT
              </span>
            </div>
            <p className="text-[11px] text-zinc-400">Optimizador by 𝗦𝗲𝗶𝘀𝟲 𝗧𝗲𝗮𝗺®</p>
          </div>
        </div>

        {/* Tab Navigation */}
        <nav className="flex items-center p-1 rounded-2xl bg-zinc-900/80 border border-white/10 overflow-x-auto scrollbar-none max-w-full">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <motion.button
                key={tab.id}
                whileTap={{ scale: 0.96 }}
                transition={CUPERTINO_SPRING}
                onClick={() => onTabChange(tab.id)}
                className={`relative px-3 py-1.5 rounded-xl text-[12.5px] font-medium flex items-center space-x-1.5 transition-colors whitespace-nowrap transform-gpu ${
                  isActive
                    ? 'text-white'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="headerActiveTab"
                    transition={CUPERTINO_SPRING}
                    className="absolute inset-0 rounded-xl bg-blue-600 shadow-md shadow-blue-600/30 -z-0"
                  />
                )}
                <Icon className="w-3.5 h-3.5 shrink-0 relative z-10" />
                <span className="relative z-10">{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className={`relative z-10 ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                      tab.id === 'diagnostics'
                        ? 'bg-amber-400/25 text-amber-200'
                        : 'bg-blue-400/20 text-blue-200'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </motion.button>
            );
          })}
        </nav>

        {/* Frame Toggle & Quick ZIP Download */}
        <div className="flex items-center space-x-2">
          {activeTab === 'dashboard' && (
            <button
              onClick={onTogglePhoneFrame}
              title={isPhoneFrame ? 'Vista expandida' : 'Vista marco teléfono'}
              className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-white/10 transition-colors flex items-center space-x-1.5 text-[12px]"
            >
              {isPhoneFrame ? <Maximize2 className="w-3.5 h-3.5" /> : <Smartphone className="w-3.5 h-3.5" />}
              <span className="hidden md:inline">{isPhoneFrame ? 'Expandir' : 'Marco Móvil'}</span>
            </button>
          )}

          <a
            href="/assets/aistudio/opticboost-flutter_v2_f4581df7.zip"
            download="seis6-boost-flutter.zip"
            className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-blue-400 hover:text-blue-300 border border-blue-500/30 transition-colors flex items-center space-x-1.5 text-[12px] font-semibold"
            title="Descargar paquete Flutter"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">ZIP</span>
          </a>
        </div>
      </div>
    </header>
  );
};
