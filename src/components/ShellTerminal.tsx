import React, { useState, useRef, useEffect } from 'react';
import { Terminal, Play, Trash2, Copy, Check, Shield, ShieldCheck, Zap } from 'lucide-react';
import { LogEntry, PrivMode } from '../types/opticboost';
import { COMMAND_DEFINITIONS } from '../data/commands';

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

  const filteredCommands = selectedCategory === 'all'
    ? COMMAND_DEFINITIONS
    : COMMAND_DEFINITIONS.filter(c => c.category === selectedCategory);

  return (
    <div className="flex flex-col h-[calc(100vh-190px)] min-h-[520px] max-h-[820px] rounded-3xl bg-[#0d0e11] border border-white/10 shadow-2xl overflow-hidden font-mono">
      {/* Terminal Title Bar */}
      <div className="flex items-center justify-between px-5 py-3.5 bg-[#14161b] border-b border-white/10">
        <div className="flex items-center space-x-3">
          <div className="flex space-x-1.5">
            <div className="w-3 h-3 rounded-full bg-red-500/80" />
            <div className="w-3 h-3 rounded-full bg-amber-500/80" />
            <div className="w-3 h-3 rounded-full bg-emerald-500/80" />
          </div>
          <div className="flex items-center space-x-2 text-[13px] font-semibold text-zinc-300">
            <Terminal className="w-4 h-4 text-blue-400" />
            <span>Seis6 Boost Interactive Shell (ADB / Shizuku / Root)</span>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <span className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
            activeMode === 'root'
              ? 'bg-blue-500/20 text-blue-400 border-blue-500/40'
              : activeMode === 'shizuku'
              ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
              : 'bg-amber-500/20 text-amber-400 border-amber-500/40'
          }`}>
            {activeMode === 'root'
              ? 'root@android:/ #'
              : activeMode === 'shizuku'
              ? 'shell@android:$'
              : 'sin-permisos@android:~'}
          </span>
          <button
            onClick={onClearLogs}
            title="Limpiar terminal"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Quick Command Bar */}
      <div className="px-5 py-2.5 bg-[#111317] border-b border-white/5 overflow-x-auto scrollbar-none flex items-center space-x-2">
        <span className="text-[11px] text-zinc-500 uppercase tracking-wider shrink-0">Comandos:</span>
        <button
          onClick={() => setSelectedCategory('all')}
          className={`px-2 py-1 rounded-md text-[11px] font-sans font-medium transition-colors ${
            selectedCategory === 'all' ? 'bg-blue-600 text-white' : 'bg-zinc-800/80 text-zinc-400 hover:text-white'
          }`}
        >
          Todos
        </button>
        {['ram', 'cpu', 'network', 'touch'].map(cat => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            className={`px-2 py-1 rounded-md text-[11px] font-sans font-medium uppercase transition-colors ${
              selectedCategory === cat ? 'bg-blue-600 text-white' : 'bg-zinc-800/80 text-zinc-400 hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Preset Command Snippets */}
      <div className="p-3 bg-[#0d0e11]/90 border-b border-white/5 max-h-36 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-2 text-left">
        {filteredCommands.map(cmd => (
          <div
            key={cmd.id}
            className="p-2 rounded-xl bg-zinc-900/60 border border-white/5 hover:border-white/15 transition-all flex items-center justify-between group"
          >
            <div className="min-w-0 pr-2">
              <div className="flex items-center space-x-1.5">
                <span className="text-[12px] font-sans font-semibold text-zinc-200 truncate">{cmd.title}</span>
                {cmd.requiresRoot && (
                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    Root
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-500 font-mono truncate">{cmd.command}</p>
            </div>
            <button
              onClick={() => onRunCustomCommand(cmd.command, activeMode)}
              className="p-1.5 rounded-lg bg-blue-600/30 hover:bg-blue-600 text-blue-300 hover:text-white transition-all shrink-0 flex items-center space-x-1 text-[11px] font-sans font-medium"
            >
              <Play className="w-3 h-3" />
              <span>Ejecutar</span>
            </button>
          </div>
        ))}
      </div>

      {/* Output Console Log */}
      <div className="flex-1 min-h-0 p-5 overflow-y-auto space-y-3.5 text-[12px] leading-relaxed">
        <div className="text-zinc-500 text-[11px] pb-2 border-b border-white/5">
          Seis6 Boost Privileged Execution Engine · MethodChannel: &quot;opticboost/shizuku&quot; &amp; WebUSB ADB
          <br />
          {activeMode === 'none'
            ? 'Estado: Esperando autorización Shizuku o Root en el Dashboard.'
            : `Contexto activo: ${activeMode.toUpperCase()}`}
        </div>

        {logs.length === 0 && (
          <div className="text-zinc-500 text-[12px] py-8 text-center">
            No se han ejecutado comandos todavía. Autoriza Shizuku o Root y ejecuta una optimización.
          </div>
        )}

        {logs.map((log) => (
          <div key={log.id} className="group relative">
            {/* Command Header */}
            <div className="flex flex-wrap items-center gap-2 text-zinc-400">
              <span className="text-[10px] text-zinc-600">[{log.timestamp}]</span>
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
                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  USB REAL
                </span>
              )}
              <span className="text-zinc-100 font-semibold break-all">{log.command}</span>
              <button
                onClick={() => copyToClipboard(log.command, log.id)}
                className="opacity-0 group-hover:opacity-100 transition-opacity text-zinc-400 hover:text-white p-1"
                title="Copiar comando"
              >
                {copiedId === log.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>

            {/* Command Output */}
            <div
              className={`mt-1 pl-4 border-l-2 whitespace-pre-wrap font-mono text-[11.5px] p-2 rounded-r-lg ${
                log.isError
                  ? 'border-rose-500/60 bg-rose-950/20 text-rose-300'
                  : 'border-white/10 bg-black/20 text-zinc-300'
              }`}
            >
              {log.output}
            </div>
          </div>
        ))}

        <div ref={terminalEndRef} />
      </div>

      {/* Command Input Form */}
      <form onSubmit={handleSubmit} className="p-3 bg-[#14161b] border-t border-white/10 flex items-center space-x-2">
        <span className={activeMode === 'root' ? 'text-blue-400 font-bold text-[13px] pl-2' : 'text-emerald-400 font-bold text-[13px] pl-2'}>
          {activeMode === 'root' ? '#' : '$'}
        </span>
        <input
          type="text"
          value={inputCmd}
          onChange={(e) => setInputCmd(e.target.value)}
          placeholder={`Escribe un comando shell (ej: pm trim-caches 999G, cat /proc/meminfo)...`}
          className="flex-1 bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-[13px] text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
        />
        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-sans font-semibold text-[13px] flex items-center space-x-1.5 transition-colors"
        >
          <Play className="w-3.5 h-3.5" />
          <span>Enviar</span>
        </button>
      </form>
    </div>
  );
};
