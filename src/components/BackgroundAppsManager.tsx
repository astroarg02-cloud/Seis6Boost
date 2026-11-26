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
import {
  CUPERTINO_SPRING,
  CupertinoSwitch,
  FAST_EASE,
  MotionCard,
  SNAPPY_SPRING
} from './MotionPrimitives';
import { AndroidAppIcon } from './AndroidAppIcon';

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
      <MotionCard index={0} className="p-5 rounded-3xl bg-[#121318] border border-white/[0.08] shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center shrink-0">
              <AppWindow className="w-6 h-6 text-blue-400" />
            </div>
            <div>
              <div className="flex flex-wrap items-baseline gap-2">
                <h2 className="text-[19px] font-bold text-white tracking-tight">
                  Apps Optimizadas en 2º Plano
                </h2>
                <span className="text-[12px] font-mono text-emerald-400 tabular-nums">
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

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <motion.button
              whileTap={{ scale: 0.96 }}
              transition={SNAPPY_SPRING}
              onClick={handleScanPackages}
              disabled={scanning}
              className="px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[12.5px] font-medium text-zinc-200 flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer transform-gpu"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin text-blue-400' : ''}`} />
              <span>Escanear apps</span>
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.96 }}
              transition={SNAPPY_SPRING}
              onClick={handleOptimizeAll}
              disabled={optimizingAll || activeCount === 0}
              className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[12.5px] font-semibold flex items-center gap-1.5 shadow-lg shadow-blue-600/20 disabled:opacity-45 transition-colors cursor-pointer transform-gpu"
            >
              <Sparkles className={`w-3.5 h-3.5 ${optimizingAll ? 'animate-spin' : ''}`} />
              <span>{optimizingAll ? 'Optimizando...' : `Optimizar todas (${activeCount})`}</span>
            </motion.button>
          </div>
        </div>
      </MotionCard>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Add Specific App + Catalog */}
        <MotionCard index={1} className="lg:col-span-5 p-4 rounded-3xl bg-[#121318] border border-white/[0.08] space-y-4">
          <div>
            <h3 className="text-[15px] font-semibold text-white">Agregar aplicación específica</h3>
            <p className="text-[11.5px] text-zinc-400 mt-0.5">
              Escribe el paquete Android o selecciona una app de la lista inferior.
            </p>
          </div>

          <form onSubmit={handleAddCustom} className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <AndroidAppIcon
                packageName={packageInput || 'com.android.app'}
                label={labelInput || formatPackageLabel(packageInput || 'App')}
                size="lg"
              />
              <div className="flex-1 min-w-0 space-y-2">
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
              </div>
            </div>

            <div className="p-1 rounded-xl bg-black/60 border border-white/[0.08] grid grid-cols-2 gap-1">
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                transition={SNAPPY_SPRING}
                onClick={() => setSelectedMode('boost')}
                className={`relative py-2 px-2.5 rounded-lg text-[11.5px] font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  selectedMode === 'boost' ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {selectedMode === 'boost' && (
                  <motion.span
                    layoutId="bgAppModePill"
                    transition={CUPERTINO_SPRING}
                    className="absolute inset-0 rounded-lg bg-blue-600/30 border border-blue-500/40"
                  />
                )}
                <Zap className="w-3.5 h-3.5 relative z-10 text-blue-300" />
                <span className="relative z-10">Boost 2º Plano</span>
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                transition={SNAPPY_SPRING}
                onClick={() => setSelectedMode('eco')}
                className={`relative py-2 px-2.5 rounded-lg text-[11.5px] font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  selectedMode === 'eco' ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {selectedMode === 'eco' && (
                  <motion.span
                    layoutId="bgAppModePill"
                    transition={CUPERTINO_SPRING}
                    className="absolute inset-0 rounded-lg bg-emerald-600/25 border border-emerald-500/40"
                  />
                )}
                <Flame className="w-3.5 h-3.5 relative z-10 text-emerald-300" />
                <span className="relative z-10">Eco RAM / °C</span>
              </motion.button>
            </div>

            <motion.button
              whileTap={{ scale: 0.98 }}
              transition={SNAPPY_SPRING}
              type="submit"
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer transform-gpu"
            >
              <Plus className="w-4 h-4" />
              <span>Agregar a segundo plano</span>
            </motion.button>

            <AnimatePresence>
              {formMsg && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={FAST_EASE}
                  className="text-[11px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-1.5"
                >
                  {formMsg}
                </motion.p>
              )}
            </AnimatePresence>
          </form>

          {/* Quick Add Picker */}
          <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-zinc-300">
                {catalogFromDevice ? 'Apps instaladas en tu teléfono' : 'Agregado rápido'}
              </span>
              <span className="text-[10.5px] font-mono text-zinc-500 tabular-nums">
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
                    className="px-2.5 py-2 rounded-xl bg-black/45 border border-white/[0.06] flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AndroidAppIcon
                        packageName={item.packageName}
                        label={item.label}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-[12.5px] font-medium text-white truncate">
                          {item.label}
                        </p>
                        <p className="text-[10px] font-mono text-zinc-500 truncate">
                          {item.packageName}
                        </p>
                      </div>
                    </div>
                    <motion.button
                      type="button"
                      whileTap={alreadyAdded ? undefined : { scale: 0.94 }}
                      transition={SNAPPY_SPRING}
                      disabled={alreadyAdded}
                      onClick={() => handleQuickAdd(item)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 transition-colors cursor-pointer disabled:cursor-default ${
                        alreadyAdded
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                          : 'bg-zinc-800 hover:bg-blue-600 text-zinc-200 hover:text-white'
                      }`}
                    >
                      {alreadyAdded ? 'Agregada' : '+ Agregar'}
                    </motion.button>
                  </div>
                );
              })}
            </div>
          </div>
        </MotionCard>

        {/* Right: User's Active Background Target Apps List */}
        <MotionCard index={2} className="lg:col-span-7 p-4 rounded-3xl bg-[#121318] border border-white/[0.08] space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-[15px] font-semibold text-white tabular-nums">
                Lista de aplicaciones configuradas ({targetApps.length})
              </h3>
              <p className="text-[11.5px] text-zinc-400 mt-0.5">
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
                      className="p-3.5 rounded-2xl bg-black/45 border border-white/[0.08] space-y-2.5 transform-gpu"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <AndroidAppIcon
                            packageName={app.packageName}
                            label={app.label}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-[14px] font-semibold text-white truncate">
                                {app.label}
                              </span>
                              <span className="text-zinc-700" aria-hidden="true">·</span>
                              <span
                                className={`text-[11px] font-mono font-medium shrink-0 ${
                                  app.mode === 'boost' ? 'text-blue-400' : 'text-emerald-400'
                                }`}
                              >
                                {app.mode === 'boost' ? 'Boost 2º Plano' : 'Eco RAM / °C'}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono text-zinc-400 truncate mt-0.5">
                              {app.packageName}
                            </p>
                          </div>
                        </div>

                        <CupertinoSwitch
                          size="sm"
                          label={`Monitoreo de ${app.label}`}
                          checked={app.enabled}
                          onChange={() => onToggleApp(app.id)}
                        />
                      </div>

                      <div className="px-2.5 py-1.5 rounded-xl bg-zinc-950/90 border border-white/[0.06] font-mono text-[10.5px] text-zinc-400 truncate">
                        {previewCmds[0]}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-2">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.95 }}
                            transition={SNAPPY_SPRING}
                            onClick={() =>
                              onChangeMode(app.id, app.mode === 'boost' ? 'eco' : 'boost')
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[11px] text-zinc-300 transition-colors cursor-pointer transform-gpu"
                          >
                            Cambiar a {app.mode === 'boost' ? 'Eco RAM/°C' : 'Boost'}
                          </motion.button>

                          {app.lastOptimizedAt && (
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-mono text-emerald-400 tabular-nums">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{app.lastOptimizedAt}</span>
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.95 }}
                            transition={SNAPPY_SPRING}
                            disabled={busyId === app.id}
                            onClick={() => handleOptimizeOne(app)}
                            className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600 text-blue-300 hover:text-white border border-blue-500/30 text-[11.5px] font-semibold transition-colors disabled:opacity-50 cursor-pointer transform-gpu"
                          >
                            {busyId === app.id ? 'Aplicando...' : 'Optimizar'}
                          </motion.button>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.92 }}
                            transition={SNAPPY_SPRING}
                            onClick={() => onRemoveApp(app.id)}
                            className="p-1.5 rounded-lg bg-zinc-900 hover:bg-rose-600/25 text-zinc-400 hover:text-rose-400 border border-white/10 transition-colors cursor-pointer transform-gpu"
                            title="Quitar aplicación"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </motion.button>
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
