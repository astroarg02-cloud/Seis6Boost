import React, { useState } from 'react';
import { Download, Copy, Check, FileCode, Folder, ExternalLink, ShieldCheck, Terminal, Smartphone } from 'lucide-react';
import { FLUTTER_SOURCE_FILES, SourceFile } from '../data/sourceCode';

export const CodeViewer: React.FC = () => {
  const [selectedFile, setSelectedFile] = useState<SourceFile>(FLUTTER_SOURCE_FILES[0]);
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(selectedFile.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col lg:flex-row lg:h-[calc(100vh-190px)] lg:min-h-[600px] lg:max-h-[850px] rounded-3xl bg-[#0f1015] border border-white/10 shadow-2xl overflow-hidden">
      {/* Sidebar: File Tree */}
      <div className="w-full lg:w-72 bg-[#14151b] border-b lg:border-b-0 lg:border-r border-white/10 flex flex-col">
        {/* Top Download Bar */}
        <div className="p-4 border-b border-white/10 bg-zinc-950/40">
          <a
            href="/assets/aistudio/opticboost-flutter_v2_f4581df7.zip"
            download="seis6-boost-flutter.zip"
            className="w-full py-2.5 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-[13px] flex items-center justify-center space-x-2 transition-all shadow-lg shadow-blue-600/30 group"
          >
            <Download className="w-4 h-4 transition-transform group-hover:-translate-y-0.5" />
            <span>Descargar Proyecto (ZIP)</span>
          </a>
          <p className="mt-1.5 text-center text-[10.5px] text-zinc-500">
            Código fuente completo Flutter + Shizuku Bridge
          </p>
        </div>

        {/* Tree List */}
        <div className="flex-1 min-h-0 max-h-60 lg:max-h-none p-3 overflow-y-auto space-y-1">
          <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Archivos del Proyecto
          </div>
          {FLUTTER_SOURCE_FILES.map((file) => {
            const isSelected = selectedFile.path === file.path;
            return (
              <button
                key={file.path}
                onClick={() => setSelectedFile(file)}
                className={`w-full flex items-center space-x-2.5 px-3 py-2 rounded-xl text-left text-[12.5px] transition-all ${
                  isSelected
                    ? 'bg-blue-600/20 text-blue-300 font-semibold border border-blue-500/30'
                    : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
                }`}
              >
                <FileCode className={`w-4 h-4 shrink-0 ${isSelected ? 'text-blue-400' : 'text-zinc-500'}`} />
                <span className="truncate">{file.name}</span>
              </button>
            );
          })}
        </div>

        {/* Quick Info Box */}
        <div className="p-3.5 m-3 rounded-2xl bg-zinc-900/60 border border-white/5 text-[11.5px] text-zinc-400 space-y-1">
          <div className="font-semibold text-zinc-300 flex items-center space-x-1">
            <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
            <span>Compatibilidad</span>
          </div>
          <p>Android 9.0 a 15.0+ (AOSP, OneUI, HyperOS, ColorOS, OxygenOS).</p>
        </div>
      </div>

      {/* Main Code View Area */}
      <div className="flex-1 min-h-0 flex flex-col bg-[#0b0c10] overflow-hidden">
        {/* File Header */}
        <div className="flex items-center justify-between px-6 py-3.5 bg-[#14151b] border-b border-white/10">
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-[14px] font-mono font-semibold text-white">{selectedFile.path}</span>
              <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-zinc-800 text-zinc-400 border border-zinc-700">
                {selectedFile.language}
              </span>
            </div>
            <p className="text-[11.5px] text-zinc-400 mt-0.5">{selectedFile.description}</p>
          </div>

          <button
            onClick={handleCopy}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-zinc-200 text-[12px] font-medium transition-colors border border-white/10"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? '¡Copiado!' : 'Copiar'}</span>
          </button>
        </div>

        {/* Code Content */}
        <div className="flex-1 min-h-[360px] lg:min-h-0 p-6 overflow-auto font-mono text-[12.5px] leading-relaxed text-zinc-300 bg-[#090a0d] select-text">
          <pre className="whitespace-pre-wrap">{selectedFile.code}</pre>
        </div>
      </div>
    </div>
  );
};
