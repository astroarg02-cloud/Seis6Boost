import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Copy, Check, ShieldAlert, Smartphone, Download } from 'lucide-react';
import { MotionCard, SNAPPY_SPRING } from './MotionPrimitives';

export const InstallGuide: React.FC = () => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const publicBackendUrl =
    typeof window !== 'undefined'
      ? window.location.origin.replace('://ais-dev-', '://ais-pre-')
      : 'https://ais-pre-6iuwam74gt5xawulhm2rwi-284885029361.us-east1.run.app';

  const codeSnippets = {
    githubPush:
      'cd opticboost\ngit init\ngit add -A\ngit commit -m "Boost6 v2.0"\ngit branch -M main\ngit remote add origin https://github.com/TU_USUARIO/boost6.git\ngit push -u origin main',
    flutterBuild:
      'flutter create . --org com.opticboost --project-name opticboost --platforms=android\n# Sobrescribe lib/, pubspec.yaml y android/app/ con los del ZIP\nflutter pub get\nflutter build apk --release',
    gradleDeps:
      'implementation "dev.rikka.shizuku:api:13.1.5"\nimplementation "dev.rikka.shizuku:provider:13.1.5"',
    testTouch:
      'adb shell setprop windowsmgr.max_events_per_sec 300\nadb shell setprop view.touch_slop 2\n# Puente local opcional para IA en línea por USB:\nadb reverse tcp:3000 tcp:3000',
    publicUrl: publicBackendUrl
  };

  return (
    <MotionCard className="p-5 sm:p-8 rounded-3xl bg-[#121318] border border-white/[0.08] shadow-2xl space-y-7">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
        <div>
          <h2 className="text-[22px] sm:text-[24px] font-bold text-white flex items-center gap-2.5 tracking-tight">
            <Smartphone className="w-6 h-6 text-blue-400 shrink-0" />
            <span>Guía de Instalación y Despliegue de Boost6</span>
          </h2>
          <p className="text-[13.5px] text-zinc-400 mt-1">
            Optimizador by 𝗦𝗲𝗶𝘀𝟲 𝗧𝗲𝗮𝗺® · Compila tu APK desde GitHub Actions o localmente con Flutter.
          </p>
        </div>

        <motion.a
          whileTap={{ scale: 0.96 }}
          transition={SNAPPY_SPRING}
          href="/assets/aistudio/opticboost-flutter_v2_f4581df7.zip"
          download="boost6-flutter.zip"
          className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-[13px] flex items-center justify-center gap-2 transition-colors shadow-lg shadow-blue-600/20 shrink-0 transform-gpu"
        >
          <Download className="w-4 h-4" />
          <span>Descargar Proyecto Completo (ZIP)</span>
        </motion.a>
      </div>

      {/* Highlighted Cloud Build Banner: GitHub Actions */}
      <MotionCard index={1} className="p-5 rounded-2xl bg-gradient-to-br from-blue-600/12 via-[#14161c] to-emerald-500/8 border border-blue-500/25 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold font-mono shrink-0">
              ★
            </div>
            <div>
              <h3 className="text-[17px] font-semibold text-white">
                Compilar el APK desde GitHub (GitHub Actions automático)
              </h3>
              <p className="text-[12.5px] text-zinc-400">
                El ZIP ya incluye <code className="text-blue-300">.github/workflows/build-apk.yml</code> listo para generar tu APK en la nube sin instalar Flutter ni Android Studio.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono font-semibold text-emerald-400 shrink-0">
            CI/CD Listo
          </span>
        </div>

        <ol className="list-decimal list-inside text-[13px] text-zinc-300 space-y-1.5 pl-1">
          <li>Descarga y descomprime el ZIP; entra a la carpeta <code className="text-blue-300">opticboost/</code>.</li>
          <li>Sube <strong className="text-white">todo el contenido interno</strong> (incluyendo la carpeta oculta <code className="text-blue-300">.github/</code>) a tu repositorio de GitHub.</li>
          <li>Ve a la pestaña <strong className="text-white">Actions</strong> &rarr; selecciona <strong className="text-white">Build Boost6 APK</strong> (se ejecuta automático al hacer push).</li>
          <li>Al finalizar, descarga el artefacto <strong className="text-emerald-300">Boost6-APK</strong> con <code className="text-zinc-200">app-arm64-v8a-release.apk</code> y <code className="text-zinc-200">app-release.apk</code>.</li>
        </ol>

        <div className="relative p-3.5 rounded-xl bg-black/65 font-mono text-[12px] text-zinc-300 border border-white/[0.08]">
          <pre className="whitespace-pre-wrap pr-8">{codeSnippets.githubPush}</pre>
          <motion.button
            whileTap={{ scale: 0.9 }}
            transition={SNAPPY_SPRING}
            onClick={() => handleCopy(codeSnippets.githubPush, 'github')}
            className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 cursor-pointer"
            title="Copiar comandos Git"
          >
            {copiedKey === 'github' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </motion.button>
        </div>

        <div className="p-3.5 rounded-xl bg-black/45 border border-white/[0.08] space-y-2">
          <p className="text-[12.5px] text-zinc-300">
            <strong className="text-white">Conexión de la IA en Línea en la APK:</strong> Publica/comparte esta app en AI Studio para activar su URL pública <code className="text-blue-300">ais-pre</code> (el APK ya la trae configurada, o puedes pegarla en el ícono de globo dentro de Voz IA):
          </p>
          <div className="relative p-2.5 rounded-lg bg-black/70 font-mono text-[11.5px] text-emerald-300 border border-white/[0.06] pr-10 break-all">
            {codeSnippets.publicUrl}
            <motion.button
              whileTap={{ scale: 0.9 }}
              transition={SNAPPY_SPRING}
              onClick={() => handleCopy(codeSnippets.publicUrl, 'publicUrl')}
              className="absolute top-2 right-2 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 cursor-pointer"
              title="Copiar URL pública"
            >
              {copiedKey === 'publicUrl' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </motion.button>
          </div>
        </div>
      </MotionCard>

      {/* Grid: 4 Methods */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Step 1: Compilar el APK Flutter local */}
        <MotionCard index={2} className="p-5 rounded-2xl bg-[#15171e] border border-white/[0.08] space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-blue-600/20 text-blue-400 flex items-center justify-center font-bold font-mono shrink-0">
              1
            </div>
            <h3 className="text-[16px] font-semibold text-white">Compilar localmente con Flutter SDK</h3>
          </div>

          <p className="text-[13px] text-zinc-400 leading-relaxed">
            Si prefieres compilar en tu propia PC con Flutter instalado, usa estos comandos dentro de una carpeta de proyecto nueva:
          </p>

          <div className="relative p-3.5 rounded-xl bg-black/60 font-mono text-[12px] text-zinc-300 border border-white/[0.08]">
            <pre className="whitespace-pre-wrap pr-8">{codeSnippets.flutterBuild}</pre>
            <motion.button
              whileTap={{ scale: 0.9 }}
              transition={SNAPPY_SPRING}
              onClick={() => handleCopy(codeSnippets.flutterBuild, 'flutter')}
              className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 cursor-pointer"
              title="Copiar comandos Flutter"
            >
              {copiedKey === 'flutter' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </motion.button>
          </div>

          <div className="p-3 rounded-xl bg-black/35 border border-white/[0.06] text-[12px] text-zinc-400">
            <span className="font-semibold text-zinc-300">Dependencias de Gradle incluidas:</span>
            <div className="mt-1.5 font-mono text-[11px] text-zinc-300 bg-black/50 p-2.5 rounded-lg border border-white/[0.05]">
              {codeSnippets.gradleDeps}
            </div>
          </div>
        </MotionCard>

        {/* Step 2: Método Shizuku (Sin Root) */}
        <MotionCard index={3} className="p-5 rounded-2xl bg-[#15171e] border border-white/[0.08] space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-emerald-600/20 text-emerald-400 flex items-center justify-center font-bold font-mono shrink-0">
              2
            </div>
            <h3 className="text-[16px] font-semibold text-white">Configuración Shizuku (Sin Root)</h3>
          </div>

          <p className="text-[13px] text-zinc-400 leading-relaxed">
            Shizuku permite a aplicaciones de usuario invocar comandos con privilegios de shell de sistema (UID 2000) a través del depurador inalámbrico de Android (Android 11+).
          </p>

          <ol className="list-decimal list-inside text-[13px] text-zinc-400 space-y-1.5 pl-1">
            <li>Instala <strong className="text-zinc-200">Shizuku</strong> desde Google Play o GitHub.</li>
            <li>Activa las <strong className="text-zinc-200">Opciones de desarrollador</strong> y <strong className="text-zinc-200">Depuración inalámbrica</strong>.</li>
            <li>Enlaza el puerto y código de emparejamiento desde la app de Shizuku.</li>
            <li>Abre <strong className="text-zinc-200">Boost6</strong> y pulsa &quot;Autorizar Shizuku&quot;.</li>
          </ol>

          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[12px] text-emerald-300">
            ✓ No anula la garantía de tu teléfono ni activa SafetyNet/Play Integrity flags.
          </div>
        </MotionCard>

        {/* Step 3: Método Root (Magisk / KernelSU / APatch) */}
        <MotionCard index={4} className="p-5 rounded-2xl bg-[#15171e] border border-white/[0.08] space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-amber-600/20 text-amber-400 flex items-center justify-center font-bold font-mono shrink-0">
              3
            </div>
            <h3 className="text-[16px] font-semibold text-white">Método Root (Acceso Kernel)</h3>
          </div>

          <p className="text-[13px] text-zinc-400 leading-relaxed">
            Para desbloquear el gobernador de CPU de hardware, TCP sysctl y touchboost a 300Hz, se requiere Magisk, KernelSU o APatch.
          </p>

          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[12.5px] text-amber-300 space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Aviso de Seguridad de Kernel</span>
            </div>
            <p className="text-amber-200/90 text-[11.5px]">
              Los tweaks de kernel (/sys y /proc) se restablecen automáticamente al reiniciar el teléfono para garantizar estabilidad y evitar bootloops. El control de voltaje está intencionalmente omitido.
            </p>
          </div>
        </MotionCard>

        {/* Step 4: Probar comandos vía ADB en PC */}
        <MotionCard index={5} className="p-5 rounded-2xl bg-[#15171e] border border-white/[0.08] space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-blue-600/20 text-blue-400 flex items-center justify-center font-bold font-mono shrink-0">
              4
            </div>
            <h3 className="text-[16px] font-semibold text-white">Probar comandos vía ADB en PC</h3>
          </div>

          <p className="text-[13px] text-zinc-400 leading-relaxed">
            Puedes probar los mismos comandos de Boost6 directamente en tu teléfono conectado por USB con el comando ADB:
          </p>

          <div className="relative p-3.5 rounded-xl bg-black/60 font-mono text-[11.5px] text-zinc-300 border border-white/[0.08]">
            <pre className="whitespace-pre-wrap pr-8">{codeSnippets.testTouch}</pre>
            <motion.button
              whileTap={{ scale: 0.9 }}
              transition={SNAPPY_SPRING}
              onClick={() => handleCopy(codeSnippets.testTouch, 'touch')}
              className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300 cursor-pointer"
              title="Copiar comandos ADB"
            >
              {copiedKey === 'touch' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </motion.button>
          </div>
        </MotionCard>
      </div>
    </MotionCard>
  );
};
