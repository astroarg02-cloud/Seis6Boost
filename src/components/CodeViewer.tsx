import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, Copy, Check, FileCode, Smartphone } from 'lucide-react';
import { FLUTTER_SOURCE_FILES, SourceFile } from '../data/sourceCode';
import { CUPERTINO_SPRING, FAST_EASE, MotionCard, SNAPPY_SPRING } from './MotionPrimitives';

export const CodeViewer: React.FC = () => {
  const [selectedFile, setSelectedFile] = useState<SourceFile>(FLUTTER_SOURCE_FILES[0]);
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(selectedFile.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <MotionCard className="flex flex-col lg:flex-row lg:h-[calc(100vh-190px)] lg:min-h-[600px] lg:max-h-[850px] rounded-3xl bg-[#121318] border border-white/[0.08] shadow-2xl overflow-hidden">
      {/* Sidebar: File Tree */}
      <div className="w-full lg:w-72 bg-[#14161c] border-b lg:border-b-0 lg:border-r border-white/[0.08] flex flex-col">
        {/* Top Download Bar */}
        <div className="p-4 border-b border-white/[0.08] bg-black/25">
          <motion.a
            whileTap={{ scale: 0.97 }}
            transition={SNAPPY_SPRING}
            href="/assets/aistudio/opticboost-flutter_v2_f4581df7.zip"
            download="boost6-flutter.zip"
            className="w-full py-2.5 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-[13px] flex items-center justify-center gap-2 transition-colors shadow-lg shadow-blue-600/20 group transform-gpu"
          >
            <Download className="w-4 h-4 transition-transform group-hover:-translate-y-0.5" />
            <span>Descargar Proyecto (ZIP)</span>
          </motion.a>
          <p className="mt-2 text-center text-[10.5px] text-zinc-500">
            Código fuente completo Flutter + Shizuku Bridge
          </p>
        </div>

        {/* Tree List */}
        <div className="flex-1 min-h-0 max-h-60 lg:max-h-none p-3 overflow-y-auto space-y-1">
          <div className="px-2 py-1 text-[11px] font-semibold tracking-wide text-zinc-500">
            Archivos del Proyecto
          </div>
          {FLUTTER_SOURCE_FILES.map((file) => {
            const isSelected = selectedFile.path === file.path;
            return (
              <button
                key={file.path}
                onClick={() => setSelectedFile(file)}
                className={`relative w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-[12.5px] transition-colors cursor-pointer ${
                  isSelected
                    ? 'text-blue-200 font-semibold'
                    : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="codeActiveFile"
                    transition={CUPERTINO_SPRING}
                    className="absolute inset-0 rounded-xl bg-blue-600/20 border border-blue-500/30"
                  />
                )}
                <FileCode
                  className={`w-4 h-4 shrink-0 relative z-10 ${
                    isSelected ? 'text-blue-400' : 'text-zinc-500'
                  }`}
                />
                <span className="truncate relative z-10">{file.name}</span>
              </button>
            );
          })}
        </div>

        {/* Quick Info Box */}
        <div className="p-3.5 m-3 rounded-2xl bg-black/35 border border-white/[0.06] text-[11.5px] text-zinc-400 space-y-1">
          <div className="font-semibold text-zinc-200 flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
            <span>Compatibilidad</span>
          </div>
          <p>Android 9.0 a 15.0+ (AOSP, OneUI, HyperOS, ColorOS, OxygenOS).</p>
        </div>
      </div>

      {/* Main Code View Area */}
      <div className="flex-1 min-h-0 flex flex-col bg-[#0a0b0f] overflow-hidden">
        {/* File Header */}
        <div className="flex items-center justify-between gap-3 px-5 sm:px-6 py-3.5 bg-[#14161c] border-b border-white/[0.08]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[14px] font-mono font-semibold text-white truncate">
                {selectedFile.path}
              </span>
              <span className="text-[11px] font-mono text-zinc-400 shrink-0">
                · {selectedFile.language}
              </span>
            </div>
            <p className="text-[11.5px] text-zinc-400 mt-0.5 truncate">{selectedFile.description}</p>
          </div>

          <motion.button
            whileTap={{ scale: 0.95 }}
            transition={SNAPPY_SPRING}
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 text-[12px] font-medium transition-colors border border-white/10 shrink-0 cursor-pointer transform-gpu"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copied ? '¡Copiado!' : 'Copiar'}</span>
          </motion.button>
        </div>

        {/* Code Content */}
        <div className="flex-1 min-h-[360px] lg:min-h-0 p-5 sm:p-6 overflow-auto font-mono text-[12.5px] leading-relaxed text-zinc-300 bg-[#08090c] select-text">
          <AnimatePresence mode="wait">
            <motion.pre
              key={selectedFile.path}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={FAST_EASE}
              className="whitespace-pre-wrap"
            >
              {selectedFile.code}
            </motion.pre>
          </AnimatePresence>
        </div>
      </div>
    </MotionCard>
  );
};
