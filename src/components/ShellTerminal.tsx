import React, { useState, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Terminal, Play, Trash2, Copy, Check } from 'lucide-react';
import { LogEntry, PrivMode } from '../types/opticboost';
import { COMMAND_DEFINITIONS } from '../data/commands';
import { CUPERTINO_SPRING, FAST_EASE, MotionCard, SNAPPY_SPRING } from './MotionPrimitives';

interface ShellTerminalProps {
  logs: LogEntry[];
  activeMode: PrivMode;
  onRunCustomCommand: (cmd: string, mode: PrivMode) => void;
  onClearLogs: () => void;
}

export const ShellTerminal: React.FC<ShellTerminalProps> = ({
  logs,
  activeMode,
  onRunCustomCommand,
  onClearLogs
}) => {
  const [inputCmd, setInputCmd] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const terminalEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputCmd.trim()) return;
    onRunCustomCommand(inputCmd.trim(), activeMode);
    setInputCmd('');
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredCommands =
    selectedCategory === 'all'
      ? COMMAND_DEFINITIONS
      : COMMAND_DEFINITIONS.filter((c) => c.category === selectedCategory);

  const categories = [
    { id: 'all', label: 'Todos' },
    { id: 'ram', label: 'RAM' },
    { id: 'cpu', label: 'CPU' },
    { id: 'network', label: 'Network' },
    { id: 'touch', label: 'Touch' }
  ];

  return (
    <MotionCard className="flex flex-col h-[calc(100vh-190px)] min-h-[520px] max-h-[820px] rounded-3xl bg-[#0d0e12] border border-white/[0.08] shadow-2xl overflow-hidden font-mono">
      {/* Terminal Title Bar */}
      <div className="flex items-center justify-between px-5 py-3.5 bg-[#12141a] border-b border-white/[0.08]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex gap-1.5 shrink-0" aria-hidden="true">
            <div className="w-2.5 h-2.5 rounded-full bg-rose-500/75" />
            <div className="w-2.5 h-2.5 rounded-full bg-amber-500/75" />
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/75" />
          </div>
          <div className="flex items-center gap-2 text-[13px] font-sans font-semibold text-zinc-200 truncate">
            <Terminal className="w-4 h-4 text-blue-400 shrink-0" />
            <span className="truncate">Boost6 Interactive Shell (ADB / Shizuku / Root)</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className={`text-[11px] font-medium ${
              activeMode === 'root'
                ? 'text-blue-400'
                : activeMode === 'shizuku'
                ? 'text-emerald-400'
                : 'text-amber-400'
            }`}
          >
            {activeMode === 'root'
              ? 'root@android:/ #'
              : activeMode === 'shizuku'
              ? 'shell@android:$'
              : 'sin-permisos@android:~'}
          </span>
          <motion.button
            whileTap={{ scale: 0.92 }}
            transition={SNAPPY_SPRING}
            onClick={onClearLogs}
            title="Limpiar terminal"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </motion.button>
        </div>
      </div>

      {/* Quick Command Bar */}
      <div className="px-5 py-2.5 bg-[#101217] border-b border-white/[0.06] overflow-x-auto scrollbar-none flex items-center gap-2">
        <span className="text-[11px] font-sans text-zinc-500 shrink-0">Comandos:</span>
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/50 border border-white/[0.06]">
          {categories.map((cat) => {
            const isActive = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`relative px-2.5 py-1 rounded-md text-[11px] font-sans font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="termCategoryPill"
                    transition={CUPERTINO_SPRING}
                    className="absolute inset-0 rounded-md bg-blue-600"
                  />
                )}
                <span className="relative z-10">{cat.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Preset Command Snippets */}
      <div className="p-3 bg-[#0d0e12] border-b border-white/[0.06] max-h-36 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-2 text-left">
        {filteredCommands.map((cmd) => {
          const effectiveCmd =
            activeMode === 'root' || !cmd.shizukuCommand ? cmd.command : cmd.shizukuCommand;
          return (
            <div
              key={cmd.id}
              className="p-2.5 rounded-xl bg-zinc-900/60 border border-white/[0.06] hover:border-white/15 transition-colors flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[12px] font-sans font-semibold text-zinc-200 truncate">
                    {cmd.title}
                  </span>
                  <span className="text-[10px] font-mono text-emerald-400/90 shrink-0">
                    · {activeMode === 'root' ? 'Root' : 'Shizuku / Root'}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500 font-mono truncate">{effectiveCmd}</p>
              </div>
              <motion.button
                whileTap={{ scale: 0.94 }}
                transition={SNAPPY_SPRING}
                onClick={() => onRunCustomCommand(effectiveCmd, activeMode)}
                className="px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600 text-blue-300 hover:text-white border border-blue-500/25 transition-colors shrink-0 flex items-center gap-1 text-[11px] font-sans font-medium cursor-pointer transform-gpu"
              >
                <Play className="w-3 h-3" />
                <span>Ejecutar</span>
              </motion.button>
            </div>
          );
        })}
      </div>

      {/* Output Console Log */}
      <div className="flex-1 min-h-0 p-5 overflow-y-auto space-y-3.5 text-[12px] leading-relaxed">
        <div className="text-zinc-500 text-[11px] pb-2.5 border-b border-white/[0.06]">
          Boost6 Privileged Execution Engine · MethodChannel: &quot;opticboost/shizuku&quot; &amp; WebUSB ADB
          <br />
          {activeMode === 'none'
            ? 'Estado: Esperando autorización Shizuku o Root en el Dashboard.'
            : `Contexto activo: ${activeMode.toUpperCase()}`}
        </div>

        {logs.length === 0 && (
          <div className="text-zinc-500 text-[12.5px] font-sans py-10 text-center">
            No se han ejecutado comandos todavía. Autoriza Shizuku o Root y ejecuta una optimización.
          </div>
        )}

        <AnimatePresence initial={false}>
          {logs.map((log) => (
            <motion.div
              key={log.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={FAST_EASE}
              className="group relative"
            >
              {/* Command Header */}
              <div className="flex flex-wrap items-center gap-2 text-zinc-400">
                <span className="text-[10px] text-zinc-600 tabular-nums">[{log.timestamp}]</span>
                <span
                  className={
                    log.mode === 'root'
                      ? 'text-blue-400 font-semibold'
                      : log.mode === 'shizuku'
                      ? 'text-emerald-400 font-semibold'
                      : 'text-amber-400 font-semibold'
                  }
                >
                  {log.mode === 'root'
                    ? 'root@android:#'
                    : log.mode === 'shizuku'
                    ? 'shell@android:$'
                    : 'denied@android:!'}
                </span>
                {log.realExecution && (
                  <span className="text-[10px] font-bold text-emerald-400">· USB REAL</span>
                )}
                <span className="text-zinc-100 font-semibold break-all">{log.command}</span>
                <button
                  onClick={() => copyToClipboard(log.command, log.id)}
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity text-zinc-400 hover:text-white p-1 cursor-pointer"
                  title="Copiar comando"
                >
                  {copiedId === log.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {/* Command Output */}
              <div
                className={`mt-1.5 whitespace-pre-wrap font-mono text-[11.5px] p-2.5 rounded-xl border ${
                  log.isError
                    ? 'border-rose-500/30 bg-rose-950/20 text-rose-300'
                    : 'border-white/[0.06] bg-black/35 text-zinc-300'
                }`}
              >
                {log.output}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>

        <div ref={terminalEndRef} />
      </div>

      {/* Command Input Form */}
      <form
        onSubmit={handleSubmit}
        className="p-3 bg-[#12141a] border-t border-white/[0.08] flex items-center gap-2"
      >
        <span
          className={
            activeMode === 'root'
              ? 'text-blue-400 font-bold text-[13px] pl-2'
              : 'text-emerald-400 font-bold text-[13px] pl-2'
          }
        >
          {activeMode === 'root' ? '#' : '$'}
        </span>
        <input
          type="text"
          value={inputCmd}
          onChange={(e) => setInputCmd(e.target.value)}
          placeholder="Escribe un comando shell (ej: pm trim-caches 999G, cat /proc/meminfo)..."
          className="flex-1 bg-black/45 border border-white/10 rounded-xl px-3 py-2 text-[13px] text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
        />
        <motion.button
          whileTap={{ scale: 0.96 }}
          transition={SNAPPY_SPRING}
          type="submit"
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-sans font-semibold text-[13px] flex items-center gap-1.5 transition-colors cursor-pointer transform-gpu"
        >
          <Play className="w-3.5 h-3.5" />
          <span>Enviar</span>
        </motion.button>
      </form>
    </MotionCard>
  );
};
