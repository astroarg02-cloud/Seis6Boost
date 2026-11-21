import React, { useState } from 'react';
import { Copy, Check, Terminal, ExternalLink, ShieldAlert, Cpu, Sparkles, Smartphone, Download } from 'lucide-react';

export const InstallGuide: React.FC = () => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const codeSnippets = {
    adbShizuku: 'adb shell sh /sdcard/Android/data/moe.shizuku.privileged.api/start.sh',
    githubPush: 'cd opticboost\ngit init\ngit add -A\ngit commit -m "Seis6 Boost v2.0"\ngit branch -M main\ngit remote add origin https://github.com/TU_USUARIO/seis6-boost.git\ngit push -u origin main',
    flutterBuild: 'flutter create . --org com.opticboost --project-name opticboost --platforms=android\n# Sobrescribe lib/, pubspec.yaml y android/app/ con los del ZIP\nflutter pub get\nflutter build apk --release',
    gradleDeps: 'implementation "dev.rikka.shizuku:api:13.1.5"\nimplementation "dev.rikka.shizuku:provider:13.1.5"',
    testTrim: 'adb shell pm trim-caches 999G\nadb shell am kill-all',
    testTouch: 'adb shell setprop windowsmgr.max_events_per_sec 300\nadb shell setprop view.touch_slop 2'
  };

  return (
    <div className="p-6 md:p-8 rounded-3xl bg-[#0f1015] border border-white/10 shadow-2xl space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-white/10">
        <div>
          <h2 className="text-[24px] font-bold text-white flex items-center space-x-2.5">
            <Smartphone className="w-6 h-6 text-blue-400" />
            <span>Guía de Instalación y Despliegue de Seis6 Boost</span>
          </h2>
          <p className="text-[14px] text-zinc-400 mt-1">
            Optimizador by 𝗦𝗲𝗶𝘀𝟲 𝗧𝗲𝗮𝗺® · Compila tu APK desde GitHub Actions o localmente con Flutter.
          </p>
        </div>

        <a
          href="/assets/aistudio/opticboost-flutter_v2_f4581df7.zip"
          download="seis6-boost-flutter.zip"
          className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-[13px] flex items-center space-x-2 transition-all shadow-lg shadow-blue-600/30 shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Descargar Proyecto Completo (ZIP)</span>
        </a>
      </div>

      {/* Highlighted Cloud Build Banner: GitHub Actions */}
      <div className="p-5 rounded-2xl bg-gradient-to-br from-blue-600/15 via-[#14151b] to-emerald-500/10 border border-blue-500/30 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold font-mono">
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
          <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 self-start sm:self-center">
            CI/CD Listo
          </span>
        </div>

        <ol className="list-decimal list-inside text-[13px] text-zinc-300 space-y-1.5 pl-1">
          <li>Descarga y descomprime el ZIP; entra a la carpeta <code className="text-blue-300">opticboost/</code>.</li>
          <li>Sube <strong className="text-white">todo el contenido interno</strong> (incluyendo la carpeta oculta <code className="text-blue-300">.github/</code>) a tu repositorio de GitHub.</li>
          <li>Ve a la pestaña <strong className="text-white">Actions</strong> &rarr; selecciona <strong className="text-white">Build Seis6 Boost APK</strong> (se ejecuta automático al hacer push).</li>
          <li>Al finalizar, descarga el artefacto <strong className="text-emerald-300">Seis6-Boost-APK</strong> con <code className="text-zinc-200">app-arm64-v8a-release.apk</code> y <code className="text-zinc-200">app-release.apk</code>.</li>
        </ol>

        <div className="relative p-3.5 rounded-xl bg-black/70 font-mono text-[12px] text-zinc-300 border border-white/10">
          <pre className="whitespace-pre-wrap">{codeSnippets.githubPush}</pre>
          <button
            onClick={() => handleCopy(codeSnippets.githubPush, 'github')}
            className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300"
            title="Copiar comandos Git"
          >
            {copiedKey === 'github' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Grid: 4 Methods */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Step 1: Compilar el APK Flutter local */}
        <div className="p-5 rounded-2xl bg-[#14151b] border border-white/10 space-y-4">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 rounded-xl bg-blue-600/20 text-blue-400 flex items-center justify-center font-bold font-mono">
              1
            </div>
            <h3 className="text-[17px] font-semibold text-white">Compilar localmente con Flutter SDK</h3>
          </div>

          <p className="text-[13px] text-zinc-400 leading-relaxed">
            Si prefieres compilar en tu propia PC con Flutter instalado, usa estos comandos dentro de una carpeta de proyecto nueva:
          </p>

          <div className="relative p-3.5 rounded-xl bg-black/60 font-mono text-[12px] text-zinc-300 border border-white/10">
            <pre className="whitespace-pre-wrap">{codeSnippets.flutterBuild}</pre>
            <button
              onClick={() => handleCopy(codeSnippets.flutterBuild, 'flutter')}
              className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300"
            >
              {copiedKey === 'flutter' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>

          <div className="p-3 rounded-xl bg-zinc-900/60 border border-white/5 text-[12px] text-zinc-400">
            <span className="font-semibold text-zinc-300">Dependencias de Gradle incluidas:</span>
            <div className="mt-1 font-mono text-[11px] text-zinc-300 bg-black/40 p-2 rounded">
              {codeSnippets.gradleDeps}
            </div>
          </div>
        </div>

        {/* Step 2: Método Shizuku (Sin Root) */}
        <div className="p-5 rounded-2xl bg-[#14151b] border border-white/10 space-y-4">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 rounded-xl bg-emerald-600/20 text-emerald-400 flex items-center justify-center font-bold font-mono">
              2
            </div>
            <h3 className="text-[17px] font-semibold text-white">Configuración Shizuku (Sin Root)</h3>
          </div>

          <p className="text-[13px] text-zinc-400 leading-relaxed">
            Shizuku permite a aplicaciones de usuario invocar comandos con privilegios de shell de sistema (UID 2000) a través del depurador inalámbrico de Android (Android 11+).
          </p>

          <ol className="list-decimal list-inside text-[13px] text-zinc-400 space-y-1.5 pl-1">
            <li>Instala <strong className="text-zinc-200">Shizuku</strong> desde Google Play o GitHub.</li>
            <li>Activa las <strong className="text-zinc-200">Opciones de desarrollador</strong> y <strong className="text-zinc-200">Depuración inalámbrica</strong>.</li>
            <li>Enlaza el puerto y código de emparejamiento desde la app de Shizuku.</li>
            <li>Abre <strong className="text-zinc-200">Seis6 Boost</strong> y pulsa &quot;Autorizar Shizuku&quot;.</li>
          </ol>

          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-[12px] text-emerald-300">
            ✓ No anula la garantía de tu teléfono ni activa SafetyNet/Play Integrity flags.
          </div>
        </div>

        {/* Step 3: Método Root (Magisk / KernelSU / APatch) */}
        <div className="p-5 rounded-2xl bg-[#14151b] border border-white/10 space-y-4">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 rounded-xl bg-amber-600/20 text-amber-400 flex items-center justify-center font-bold font-mono">
              3
            </div>
            <h3 className="text-[17px] font-semibold text-white">Método Root (Acceso Kernel)</h3>
          </div>

          <p className="text-[13px] text-zinc-400 leading-relaxed">
            Para desbloquear el gobernador de CPU de hardware, TCP sysctl y touchboost a 300Hz, se requiere Magisk, KernelSU o APatch.
          </p>

          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[12.5px] text-amber-300 space-y-1">
            <div className="font-semibold flex items-center space-x-1.5">
              <ShieldAlert className="w-4 h-4 text-amber-400" />
              <span>Aviso de Seguridad de Kernel</span>
            </div>
            <p className="text-amber-200/90 text-[11.5px]">
              Los tweaks de kernel (/sys y /proc) se restablecen automáticamente al reiniciar el teléfono para garantizar estabilidad y evitar bootloops. El control de voltaje está intencionalmente omitido.
            </p>
          </div>
        </div>

        {/* Step 4: Probar comandos vía ADB en PC */}
        <div className="p-5 rounded-2xl bg-[#14151b] border border-white/10 space-y-4">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 rounded-xl bg-purple-600/20 text-purple-400 flex items-center justify-center font-bold font-mono">
              4
            </div>
            <h3 className="text-[17px] font-semibold text-white">Probar comandos vía ADB en PC</h3>
          </div>

          <p className="text-[13px] text-zinc-400 leading-relaxed">
            Puedes probar los mismos comandos de Seis6 Boost directamente en tu teléfono conectado por USB con el comando ADB:
          </p>

          <div className="relative p-3 rounded-xl bg-black/60 font-mono text-[11.5px] text-zinc-300 border border-white/10">
            <pre className="whitespace-pre-wrap">{codeSnippets.testTouch}</pre>
            <button
              onClick={() => handleCopy(codeSnippets.testTouch, 'touch')}
              className="absolute top-2 right-2 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-300"
            >
              {copiedKey === 'touch' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
