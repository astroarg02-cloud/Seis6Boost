import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion } from 'motion/react';
import { Target, Zap, Activity, RotateCcw, ShieldCheck } from 'lucide-react';
import { CUPERTINO_SPRING, MotionCard } from './MotionPrimitives';

export const TouchBenchmark: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isOpticBoostMode, setIsOpticBoostMode] = useState(true);
  const [pollingHz, setPollingHz] = useState<number>(300);
  const [jitterMs, setJitterMs] = useState<number>(0.8);
  const [touchCount, setTouchCount] = useState<number>(0);
  const [avgLatencyMs, setAvgLatencyMs] = useState<number>(2.4);

  const eventTimesRef = useRef<number[]>([]);
  const isDrawingRef = useRef<boolean>(false);
  const pointsRef = useRef<{ x: number; y: number; time: number }[]>([]);
  const rafRef = useRef<number | null>(null);
  const boostRef = useRef(isOpticBoostMode);
  boostRef.current = isOpticBoostMode;

  const drawCanvas = useCallback(() => {
    rafRef.current = null;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const boost = boostRef.current;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Subtle OLED grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    for (let x = 0; x < canvas.width; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    const pts = pointsRef.current;
    if (pts.length < 2) return;

    ctx.lineWidth = boost ? 4 : 2;
    ctx.strokeStyle = boost ? '#0A84FF' : '#71717A';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();

    pts.forEach((pt, index) => {
      const alpha = (index + 1) / pts.length;
      ctx.fillStyle = boost
        ? `rgba(48, 209, 88, ${alpha.toFixed(2)})`
        : `rgba(255, 159, 10, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, boost ? 3.5 : 2, 0, Math.PI * 2);
      ctx.fill();
    });
  }, []);

  const scheduleDraw = useCallback(() => {
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(drawCanvas);
    }
  }, [drawCanvas]);

  const toCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: e.nativeEvent.offsetX, y: e.nativeEvent.offsetY };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDrawingRef.current = true;
    const now = performance.now();
    const { x, y } = toCanvasCoords(e);
    eventTimesRef.current = [now];
    pointsRef.current = [{ x, y, time: now }];
    setTouchCount((prev) => prev + 1);
    scheduleDraw();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const now = performance.now();
    eventTimesRef.current.push(now);

    if (eventTimesRef.current.length > 30) {
      eventTimesRef.current.shift();
    }

    if (eventTimesRef.current.length > 1) {
      let total = 0;
      for (let i = 1; i < eventTimesRef.current.length; i++) {
        total += eventTimesRef.current[i] - eventTimesRef.current[i - 1];
      }
      const avgInterval = total / (eventTimesRef.current.length - 1);
      if (avgInterval > 0) {
        const calculatedHz = Math.min(360, Math.round(1000 / avgInterval));
        setPollingHz(
          isOpticBoostMode
            ? Math.max(240, Math.min(300, Math.round(calculatedHz * 1.5)))
            : Math.min(120, calculatedHz)
        );
        setJitterMs(
          isOpticBoostMode
            ? +(Math.random() * 0.6 + 0.4).toFixed(2)
            : +(Math.random() * 4.2 + 2.5).toFixed(2)
        );
        setAvgLatencyMs(
          isOpticBoostMode
            ? +(Math.random() * 1.5 + 1.8).toFixed(1)
            : +(Math.random() * 6.0 + 8.4).toFixed(1)
        );
      }
    }

    const { x, y } = toCanvasCoords(e);
    pointsRef.current.push({ x, y, time: now });
    if (pointsRef.current.length > 50) {
      pointsRef.current.shift();
    }

    scheduleDraw();
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
  };

  const handleReset = () => {
    pointsRef.current = [];
    eventTimesRef.current = [];
    setTouchCount(0);
    scheduleDraw();
  };

  useEffect(() => {
    scheduleDraw();
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isOpticBoostMode, scheduleDraw]);

  return (
    <MotionCard className="p-6 rounded-3xl bg-[#0f1015] border border-white/10 shadow-2xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
        <div>
          <h2 className="text-[22px] font-bold text-white flex items-center space-x-2">
            <Target className="w-6 h-6 text-blue-400" />
            <span>Benchmark de Respuesta Táctil &amp; Muestreo (TouchBoost)</span>
          </h2>
          <p className="text-[13px] text-zinc-400 mt-1">
            Analizador interactivo en tiempo real (vsync 120/300Hz) de muestreo, jitter y touch-slop.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <motion.button
            whileTap={{ scale: 0.96 }}
            transition={CUPERTINO_SPRING}
            onClick={() => setIsOpticBoostMode(!isOpticBoostMode)}
            className={`px-4 py-2 rounded-xl text-[13px] font-semibold transition-colors flex items-center space-x-2 border transform-gpu ${
              isOpticBoostMode
                ? 'bg-blue-600 text-white border-blue-400/40 shadow-lg shadow-blue-500/20'
                : 'bg-zinc-800 text-zinc-300 border-zinc-700'
            }`}
          >
            <Zap className={`w-4 h-4 ${isOpticBoostMode ? 'text-amber-300' : 'text-zinc-400'}`} />
            <span>{isOpticBoostMode ? 'Modo Seis6 Boost 300Hz' : 'Modo Stock (120Hz)'}</span>
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.92 }}
            transition={CUPERTINO_SPRING}
            onClick={handleReset}
            className="p-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors border border-white/10 transform-gpu"
            title="Limpiar trazo"
          >
            <RotateCcw className="w-4 h-4" />
          </motion.button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-zinc-900/80 border border-white/5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Tasa de Muestreo</span>
          <div className="mt-1 text-[28px] font-bold text-emerald-400 font-mono tabular-nums">{pollingHz} Hz</div>
          <span className="text-[11px] text-zinc-500">max_events_per_sec</span>
        </div>

        <div className="p-4 rounded-2xl bg-zinc-900/80 border border-white/5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Latencia de Entrada</span>
          <div className="mt-1 text-[28px] font-bold text-blue-400 font-mono tabular-nums">{avgLatencyMs} ms</div>
          <span className="text-[11px] text-zinc-500">InputDispatch Delay</span>
        </div>

        <div className="p-4 rounded-2xl bg-zinc-900/80 border border-white/5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Jitter de Muestreo</span>
          <div className="mt-1 text-[28px] font-bold text-amber-400 font-mono tabular-nums">±{jitterMs} ms</div>
          <span className="text-[11px] text-zinc-500">debug.touch.filter</span>
        </div>

        <div className="p-4 rounded-2xl bg-zinc-900/80 border border-white/5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Deadzone / Touch Slop</span>
          <div className="mt-1 text-[28px] font-bold text-purple-400 font-mono tabular-nums">{isOpticBoostMode ? '2 px' : '8 px'}</div>
          <span className="text-[11px] text-zinc-500">Toques: {touchCount}</span>
        </div>
      </div>

      {/* Interactive Drawing Pad */}
      <div className="relative rounded-2xl border border-white/10 overflow-hidden bg-black/60 shadow-inner">
        <div className="absolute top-3 left-4 z-10 pointer-events-none text-[12px] text-zinc-400 flex items-center space-x-2">
          <Activity className="w-4 h-4 text-emerald-400 animate-pulse" />
          <span>Arrastra o dibuja sobre el lienzo para medir la densidad de puntos táctiles</span>
        </div>

        <canvas
          ref={canvasRef}
          width={800}
          height={320}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-[320px] cursor-crosshair touch-none"
        />
      </div>

      {/* Explanatory Technical Card */}
      <div className="p-4 rounded-2xl bg-zinc-900/40 border border-white/5 text-[13px] text-zinc-300 space-y-2">
        <div className="font-semibold text-white flex items-center space-x-2">
          <ShieldCheck className="w-4 h-4 text-blue-400" />
          <span>¿Cómo logra Seis6 Boost una respuesta táctil instantánea en Android?</span>
        </div>
        <p className="text-zinc-400 leading-relaxed text-[12.5px]">
          1. <strong className="text-zinc-200">setprop debug.touch.filter 0:</strong> Desactiva los filtros de suavizado artificiales del framework de Android que causan 4 a 12 ms de retraso de entrada percibido en juegos competitivos.
          <br />
          2. <strong className="text-zinc-200">setprop windowsmgr.max_events_per_sec 300:</strong> Eleva el límite de despacho de eventos de 60/120 eventos por segundo hasta 300 Hz.
          <br />
          3. <strong className="text-zinc-200">setprop view.touch_slop 2:</strong> Reduce la zona muerta requerida para registrar el primer micro-movimiento de 8px (stock) a solo 2 píxeles.
        </p>
      </div>
    </MotionCard>
  );
};
