import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AppWindow,
  CheckCircle2,
  Flame,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Zap
} from 'lucide-react';
import {
  AppOptimizationMode,
  BackgroundTargetApp,
  LogEntry,
  PrivilegeState
} from '../types/opticboost';
import {
  POPULAR_ANDROID_APPS,
  PresetAppItem,
  buildAppOptimizationCommands,
  formatPackageLabel,
  optimizeSingleApp,
  sanitizePackageName,
  scanInstalledThirdPartyPackages
} from '../services/appOptimizer';
import { CUPERTINO_SPRING, FAST_EASE, MotionCard } from './MotionPrimitives';

interface BackgroundAppsManagerProps {
  privState: PrivilegeState;
  targetApps: BackgroundTargetApp[];
  serviceOn: boolean;
  onAddApp: (app: Omit<BackgroundTargetApp, 'id' | 'lastOptimizedAt'>) => void;
  onToggleApp: (id: string) => void;
  onChangeMode: (id: string, mode: AppOptimizationMode) => void;
  onRemoveApp: (id: string) => void;
  onMarkAppsOptimized: (ids: string[]) => void;
  onAddLog: (entry: Omit<LogEntry, 'id' | 'timestamp'>) => void;
  onRequestPermission: (mode: 'shizuku' | 'root') => void;
  onNotify: (title: string, body: string) => void;
}

export const BackgroundAppsManager: React.FC<BackgroundAppsManagerProps> = ({
  privState,
  targetApps,
  serviceOn,
  onAddApp,
  onToggleApp,
  onChangeMode,
  onRemoveApp,
  onMarkAppsOptimized,
  onAddLog,
  onRequestPermission,
  onNotify
}) => {
  const [labelInput, setLabelInput] = useState('');
  const [packageInput, setPackageInput] = useState('');
  const [selectedMode, setSelectedMode] = useState<AppOptimizationMode>('boost');
  const [catalog, setCatalog] = useState<PresetAppItem[]>(POPULAR_ANDROID_APPS);
  const [catalogFromDevice, setCatalogFromDevice] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [optimizingAll, setOptimizingAll] = useState(false);
  const [formMsg, setFormMsg] = useState<string | null>(null);

  const existingPkgs = new Set(targetApps.map((a) => a.packageName));
  const activeCount = targetApps.filter((a) => a.enabled).length;

  const handleScanPackages = async () => {
    setScanning(true);
    setFormMsg(null);
    try {
      const res = await scanInstalledThirdPartyPackages();
      setCatalog(res.packages);
      setCatalogFromDevice(res.fromRealDevice);
      setFormMsg(
        res.fromRealDevice
          ? `Se detectaron ${res.packages.length} apps reales instaladas vía ADB.`
          : 'Conecta ADB por WebUSB para leer apps reales; mostrando catálogo sugerido.'
      );
    } finally {
      setScanning(false);
    }
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const pkg = sanitizePackageName(packageInput);
    if (!pkg || !pkg.includes('.')) {
      setFormMsg('Ingresa un nombre de paquete válido (ej. com.dts.freefireth).');
      return;
    }
    if (existingPkgs.has(pkg)) {
      setFormMsg(`${pkg} ya está en tu lista de segundo plano.`);
      return;
    }

    onAddApp({
      packageName: pkg,
      label: labelInput.trim() || formatPackageLabel(pkg),
      mode: selectedMode,
      enabled: true
    });
    setPackageInput('');
    setLabelInput('');
    setFormMsg(`Agregada: ${pkg}`);
  };

  const handleQuickAdd = (preset: PresetAppItem) => {
    if (existingPkgs.has(preset.packageName)) return;
    onAddApp({
      packageName: preset.packageName,
      label: preset.label,
      mode: selectedMode,
      enabled: true
    });
    setFormMsg(`Agregada: ${preset.label}`);
  };

  const handleOptimizeOne = async (app: BackgroundTargetApp) => {
    if (privState.mode === 'none') {
      onRequestPermission('shizuku');
      return;
    }
    setBusyId(app.id);
    try {
      const ok = await optimizeSingleApp(app, onAddLog, true);
      if (ok) {
        onMarkAppsOptimized([app.id]);
        onNotify(
          `${app.label} optimizada`,
          app.mode === 'boost'
            ? 'Prioridad máxima, Doze whitelist y speed-profile aplicados.'
            : 'Control térmico y límite de RAM aplicados en segundo plano.'
        );
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleOptimizeAll = async () => {
    if (privState.mode === 'none') {
      onRequestPermission('shizuku');
      return;
    }
    const enabledApps = targetApps.filter((a) => a.enabled);
    if (enabledApps.length === 0) return;

    setOptimizingAll(true);
    try {
      const doneIds: string[] = [];
      for (const app of enabledApps) {
        const ok = await optimizeSingleApp(app, onAddLog, true);
        if (ok) doneIds.push(app.id);
      }
      if (doneIds.length > 0) {
        onMarkAppsOptimized(doneIds);
        onNotify(
          `${doneIds.length} app(s) optimizadas`,
          enabledApps
            .slice(0, 3)
            .map((a) => a.label)
            .join(' · ')
        );
      }
    } finally {
      setOptimizingAll(false);
    }
  };

  const filteredCatalog = catalog.filter((item) => {
    if (!searchFilter.trim()) return true;
    const q = searchFilter.toLowerCase();
    return (
      item.label.toLowerCase().includes(q) ||
      item.packageName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Header Summary Card */}
      <MotionCard index={0} className="p-5 rounded-3xl bg-[#1C1C1E]/90 border border-white/10 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start space-x-3.5">
            <div className="w-12 h-12 rounded-2xl bg-blue-600/20 border border-blue-500/35 flex items-center justify-center shrink-0">
              <AppWindow className="w-6 h-6 text-blue-400" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[19px] font-bold text-white tracking-tight">
                  Apps Optimizadas en 2º Plano
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  {activeCount} activa(s)
                </span>
              </div>
              <p className="text-[12.5px] text-zinc-400 mt-1">
                Agrega juegos o apps específicas para mantenerlas optimizadas con el Guardián continuo 24/7.
              </p>
              <p className="text-[11px] font-mono text-zinc-500 mt-1">
                {serviceOn
                  ? 'El Guardián 24/7 reaplicará estas reglas automáticamente en segundo plano.'
                  : 'Guardián en pausa: activa el servicio en Dashboard para automatizar en 2º plano.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleScanPackages}
              disabled={scanning}
              className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[12.5px] font-medium text-zinc-200 flex items-center space-x-1.5 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              <span>Escanear apps</span>
            </button>

            <motion.button
              whileTap={{ scale: 0.97 }}
              transition={CUPERTINO_SPRING}
              onClick={handleOptimizeAll}
              disabled={optimizingAll || activeCount === 0}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[12.5px] font-semibold flex items-center space-x-1.5 shadow-lg shadow-blue-600/25 disabled:opacity-45 transition-colors"
            >
              <Sparkles className={`w-3.5 h-3.5 ${optimizingAll ? 'animate-pulse' : ''}`} />
              <span>{optimizingAll ? 'Optimizando...' : `Optimizar todas (${activeCount})`}</span>
            </motion.button>
          </div>
        </div>
      </MotionCard>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Add Specific App + Catalog */}
        <MotionCard index={1} className="lg:col-span-5 p-4 rounded-3xl bg-[#1C1C1E]/85 border border-white/10 space-y-4">
          <div>
            <h3 className="text-[15px] font-semibold text-white">Agregar aplicación específica</h3>
            <p className="text-[11.5px] text-zinc-400">
              Escribe el paquete Android o selecciona una app de la lista inferior.
            </p>
          </div>

          <form onSubmit={handleAddCustom} className="space-y-2.5">
            <input
              type="text"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              placeholder="Nombre visible (ej. Free Fire)"
              className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 text-[13px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
            />
            <input
              type="text"
              value={packageInput}
              onChange={(e) => setPackageInput(e.target.value)}
              placeholder="Paquete (ej. com.dts.freefireth)"
              className="w-full px-3 py-2 rounded-xl bg-black/60 border border-white/10 font-mono text-[12.5px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
            />

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedMode('boost')}
                className={`py-2 px-2.5 rounded-xl text-[11.5px] font-semibold border transition-colors flex items-center justify-center space-x-1.5 ${
                  selectedMode === 'boost'
                    ? 'bg-blue-600/20 text-blue-300 border-blue-500/40'
                    : 'bg-black/40 text-zinc-400 border-white/5'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Boost 2º Plano</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedMode('eco')}
                className={`py-2 px-2.5 rounded-xl text-[11.5px] font-semibold border transition-colors flex items-center justify-center space-x-1.5 ${
                  selectedMode === 'eco'
                    ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-black/40 text-zinc-400 border-white/5'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Eco RAM / °C</span>
              </button>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[13px] font-semibold flex items-center justify-center space-x-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Agregar a segundo plano</span>
            </button>

            {formMsg && (
              <p className="text-[11px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-1.5">
                {formMsg}
              </p>
            )}
          </form>

          {/* Quick Add Picker */}
          <div className="pt-2 border-t border-white/5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-zinc-300">
                {catalogFromDevice ? 'Apps instaladas en tu teléfono' : 'Agregado rápido'}
              </span>
              <span className="text-[10.5px] font-mono text-zinc-500">
                {filteredCatalog.length}
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Buscar app o paquete..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-black/50 border border-white/10 text-[12px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
              {filteredCatalog.map((item) => {
                const alreadyAdded = existingPkgs.has(item.packageName);
                return (
                  <div
                    key={item.packageName}
                    className="px-2.5 py-2 rounded-xl bg-black/45 border border-white/5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-medium text-white truncate">
                        {item.label}
                      </p>
                      <p className="text-[10px] font-mono text-zinc-500 truncate">
                        {item.packageName}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => handleQuickAdd(item)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 transition-colors ${
                        alreadyAdded
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                          : 'bg-zinc-800 hover:bg-blue-600 text-zinc-200 hover:text-white'
                      }`}
                    >
                      {alreadyAdded ? 'Agregada' : '+ Agregar'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </MotionCard>

        {/* Right: User's Active Background Target Apps List */}
        <MotionCard index={2} className="lg:col-span-7 p-4 rounded-3xl bg-[#1C1C1E]/85 border border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-[15px] font-semibold text-white">
                Lista de aplicaciones configuradas ({targetApps.length})
              </h3>
              <p className="text-[11.5px] text-zinc-400">
                Prioriza juegos/apps importantes o controla su consumo de RAM y calor en 2º plano.
              </p>
            </div>
          </div>

          {targetApps.length === 0 ? (
            <div className="p-8 rounded-2xl bg-black/40 border border-dashed border-white/10 text-center space-y-2">
              <Layers className="w-8 h-8 text-zinc-500 mx-auto" />
              <p className="text-[13.5px] font-medium text-zinc-300">
                Aún no agregaste aplicaciones específicas
              </p>
              <p className="text-[11.5px] text-zinc-500 max-w-sm mx-auto">
                Usa el panel izquierdo para agregar paquetes o selecciona una app sugerida y mantenerla optimizada en segundo plano.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <AnimatePresence initial={false}>
                {targetApps.map((app) => {
                  const previewCmds = buildAppOptimizationCommands(
                    app,
                    privState.mode === 'root',
                    false
                  );
                  return (
                    <motion.div
                      key={app.id}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={FAST_EASE}
                      className="p-3.5 rounded-2xl bg-black/50 border border-white/10 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center space-x-2">
                            <span className="text-[14px] font-semibold text-white truncate">
                              {app.label}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                                app.mode === 'boost'
                                  ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              }`}
                            >
                              {app.mode === 'boost' ? 'Boost 2º Plano' : 'Eco RAM / °C'}
                            </span>
                          </div>
                          <p className="text-[11px] font-mono text-zinc-400 truncate mt-0.5">
                            {app.packageName}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onToggleApp(app.id)}
                          className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                            app.enabled ? 'bg-blue-600' : 'bg-zinc-700'
                          }`}
                          title={app.enabled ? 'Desactivar monitoreo' : 'Activar monitoreo'}
                        >
                          <motion.div
                            animate={{ x: app.enabled ? 20 : 0 }}
                            transition={CUPERTINO_SPRING}
                            className="w-5 h-5 rounded-full bg-white shadow"
                          />
                        </button>
                      </div>

                      <div className="px-2.5 py-1.5 rounded-xl bg-zinc-950/90 border border-white/5 font-mono text-[10.5px] text-zinc-400 truncate">
                        {previewCmds[0]}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center space-x-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onChangeMode(app.id, app.mode === 'boost' ? 'eco' : 'boost')
                            }
                            className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[11px] text-zinc-300 transition-colors"
                          >
                            Cambiar a {app.mode === 'boost' ? 'Eco RAM/°C' : 'Boost'}
                          </button>

                          {app.lastOptimizedAt && (
                            <span className="inline-flex items-center space-x-1 text-[10.5px] font-mono text-emerald-400">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{app.lastOptimizedAt}</span>
                            </span>
                          )}
                        </div>

                        <div className="flex items-center space-x-1.5">
                          <button
                            type="button"
                            disabled={busyId === app.id}
                            onClick={() => handleOptimizeOne(app)}
                            className="px-3 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600 text-blue-300 hover:text-white border border-blue-500/30 text-[11.5px] font-semibold transition-colors disabled:opacity-50"
                          >
                            {busyId === app.id ? 'Aplicando...' : 'Optimizar'}
                          </button>

                          <button
                            type="button"
                            onClick={() => onRemoveApp(app.id)}
                            className="p-1.5 rounded-lg bg-zinc-900 hover:bg-rose-600/25 text-zinc-400 hover:text-rose-400 border border-white/10 transition-colors"
                            title="Quitar aplicación"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </MotionCard>
      </div>
    </div>
  );
};
