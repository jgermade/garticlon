import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  Circle,
  Download,
  Eraser,
  Minus,
  PaintBucket,
  Pencil,
  Redo2,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  type DrawOperation,
  type DrawPoint,
  type DrawTool,
} from '../shared/types.ts';
import {
  clearCanvasSurface,
  drawSmoothStroke,
  renderDrawOperation,
  replayOperations,
} from '../lib/canvasEngine.ts';

export const PALETTE_COLORS = [
  '#111827', '#4B5563', '#9CA3AF', '#FFFFFF',
  '#DC2626', '#F97316', '#F59E0B', '#FACC15',
  '#16A34A', '#10B981', '#06B6D4', '#2563EB',
  '#4F46E5', '#7C3AED', '#DB2777', '#F472B6',
  '#78350F', '#B45309', '#FDBA74', '#FEF08A',
];

const BRUSH_SIZES = [
  { value: 3, label: 'Fino' },
  { value: 7, label: 'Medio' },
  { value: 14, label: 'Grueso' },
  { value: 26, label: 'Brocha' },
];

export interface DrawingBoardHandle {
  syncOps: (ops: DrawOperation[]) => void;
  applyRemoteOp: (op: DrawOperation) => void;
  applyRemoteStreamStart: (
    strokeId: string,
    tool: 'brush' | 'eraser',
    color: string,
    size: number,
    point: DrawPoint
  ) => void;
  applyRemoteStreamPoints: (strokeId: string, points: DrawPoint[]) => void;
  exportDataUrl: (type?: 'image/png' | 'image/jpeg', quality?: number) => string | null;
}

interface DrawingBoardProps {
  canDraw: boolean;
  initialOps?: DrawOperation[];
  bannerText?: string | null;
  onStreamStart?: (
    strokeId: string,
    tool: 'brush' | 'eraser',
    color: string,
    size: number,
    point: DrawPoint
  ) => void;
  onStreamPoints?: (strokeId: string, points: DrawPoint[]) => void;
  onCommitOp?: (op: DrawOperation) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onClear?: () => void;
  standalone?: boolean;
}

function makeOpId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const DrawingBoard = forwardRef<DrawingBoardHandle, DrawingBoardProps>(
  function DrawingBoard(
    {
      canDraw,
      initialOps = [],
      bannerText,
      onStreamStart,
      onStreamPoints,
      onCommitOp,
      onUndo,
      onRedo,
      onClear,
      standalone = false,
    },
    ref
  ) {
    const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

    const opsRef = useRef<DrawOperation[]>([]);
    const redoRef = useRef<DrawOperation[]>([]);
    const appliedIdsRef = useRef<Set<string>>(new Set());
    const activeRemoteStreamsRef = useRef<
      Map<string, { tool: 'brush' | 'eraser'; color: string; size: number; lastPoint: DrawPoint }>
    >(new Map());

    const drawingStateRef = useRef<{
      active: boolean;
      strokeId: string;
      tool: DrawTool;
      color: string;
      size: number;
      points: DrawPoint[];
      pendingStreamPoints: DrawPoint[];
      lastStreamFlush: number;
    }>({
      active: false,
      strokeId: '',
      tool: 'brush',
      color: '#111827',
      size: 7,
      points: [],
      pendingStreamPoints: [],
      lastStreamFlush: 0,
    });

    const [tool, setTool] = useState<DrawTool>('brush');
    const [color, setColor] = useState<string>('#111827');
    const [size, setSize] = useState<number>(7);
    const [localCounts, setLocalCounts] = useState({ ops: 0, redo: 0 });

    const refreshFromOps = useCallback((ops: DrawOperation[]) => {
      opsRef.current = ops;
      appliedIdsRef.current = new Set(ops.map((o) => o.id));
      activeRemoteStreamsRef.current.clear();
      const ctx = mainCanvasRef.current?.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        replayOperations(ctx, ops);
      }
      setLocalCounts({ ops: ops.length, redo: redoRef.current.length });
    }, []);

    // Initialize white canvas and initialOps on mount
    useEffect(() => {
      const ctx = mainCanvasRef.current?.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        clearCanvasSurface(ctx);
        if (initialOps.length > 0) {
          refreshFromOps(initialOps);
        }
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        syncOps(ops: DrawOperation[]) {
          refreshFromOps(ops);
        },
        applyRemoteOp(op: DrawOperation) {
          if (appliedIdsRef.current.has(op.id)) return;
          appliedIdsRef.current.add(op.id);
          opsRef.current = [...opsRef.current, op];
          const wasStreamed = activeRemoteStreamsRef.current.has(op.id);
          activeRemoteStreamsRef.current.delete(op.id);
          const ctx = mainCanvasRef.current?.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            if (wasStreamed) {
              // Redraw cleanly from authoritative op list or just render op
              renderDrawOperation(ctx, op);
            } else {
              renderDrawOperation(ctx, op);
            }
          }
          setLocalCounts({ ops: opsRef.current.length, redo: redoRef.current.length });
        },
        applyRemoteStreamStart(strokeId, streamTool, streamColor, streamSize, point) {
          activeRemoteStreamsRef.current.set(strokeId, {
            tool: streamTool,
            color: streamColor,
            size: streamSize,
            lastPoint: point,
          });
          const ctx = mainCanvasRef.current?.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            drawSmoothStroke(
              ctx,
              [point],
              streamTool === 'eraser' ? '#FFFFFF' : streamColor,
              streamSize
            );
          }
        },
        applyRemoteStreamPoints(strokeId, points) {
          const stream = activeRemoteStreamsRef.current.get(strokeId);
          if (!stream || points.length === 0) return;
          const ctx = mainCanvasRef.current?.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            drawSmoothStroke(
              ctx,
              [stream.lastPoint, ...points],
              stream.tool === 'eraser' ? '#FFFFFF' : stream.color,
              stream.size
            );
          }
          stream.lastPoint = points[points.length - 1];
        },
        exportDataUrl(type = 'image/png', quality = 0.85) {
          if (!mainCanvasRef.current) return null;
          return mainCanvasRef.current.toDataURL(type, quality);
        },
      }),
      [refreshFromOps]
    );

    const handleUndo = useCallback(() => {
      if (!canDraw) return;
      if (standalone) {
        if (opsRef.current.length === 0) return;
        const nextOps = [...opsRef.current];
        const popped = nextOps.pop();
        if (popped) redoRef.current = [...redoRef.current, popped];
        refreshFromOps(nextOps);
      } else {
        onUndo?.();
      }
    }, [canDraw, standalone, onUndo, refreshFromOps]);

    const handleRedo = useCallback(() => {
      if (!canDraw) return;
      if (standalone) {
        if (redoRef.current.length === 0) return;
        const nextRedo = [...redoRef.current];
        const restored = nextRedo.pop();
        redoRef.current = nextRedo;
        if (restored) {
          refreshFromOps([...opsRef.current, restored]);
        }
      } else {
        onRedo?.();
      }
    }, [canDraw, standalone, onRedo, refreshFromOps]);

    const handleClear = useCallback(() => {
      if (!canDraw) return;
      if (standalone) {
        redoRef.current = [];
        refreshFromOps([]);
      } else {
        onClear?.();
      }
    }, [canDraw, standalone, onClear, refreshFromOps]);

    // Keyboard shortcuts for active drawer
    useEffect(() => {
      if (!canDraw) return;
      const onKeyDown = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) {
            handleRedo();
          } else {
            handleUndo();
          }
          return;
        }
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
          e.preventDefault();
          handleRedo();
          return;
        }

        switch (e.key.toLowerCase()) {
          case 'b':
            setTool('brush');
            break;
          case 'e':
            setTool('eraser');
            break;
          case 'g':
            setTool('fill');
            break;
          case 'l':
            setTool('line');
            break;
          case 'r':
            setTool('rect');
            break;
          case 'c':
            setTool('circle');
            break;
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [canDraw, handleUndo, handleRedo]);

    const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): DrawPoint => {
      const rect = e.currentTarget.getBoundingClientRect();
      return {
        x: Math.round(((e.clientX - rect.left) / rect.width) * CANVAS_WIDTH * 10) / 10,
        y: Math.round(((e.clientY - rect.top) / rect.height) * CANVAS_HEIGHT * 10) / 10,
      };
    };

    const clearPreview = () => {
      const pCtx = previewCanvasRef.current?.getContext('2d');
      if (pCtx) pCtx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!canDraw) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const pt = getCanvasPoint(e);

      if (tool === 'fill') {
        const op: DrawOperation = {
          id: makeOpId(),
          tool: 'fill',
          color,
          size,
          points: [pt],
        };
        const ctx = mainCanvasRef.current?.getContext('2d', { willReadFrequently: true });
        if (ctx) renderDrawOperation(ctx, op);
        appliedIdsRef.current.add(op.id);
        opsRef.current = [...opsRef.current, op];
        redoRef.current = [];
        setLocalCounts({ ops: opsRef.current.length, redo: 0 });
        onCommitOp?.(op);
        return;
      }

      const strokeId = makeOpId();
      drawingStateRef.current = {
        active: true,
        strokeId,
        tool,
        color,
        size,
        points: [pt],
        pendingStreamPoints: [],
        lastStreamFlush: performance.now(),
      };

      if (tool === 'brush' || tool === 'eraser') {
        const ctx = mainCanvasRef.current?.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          drawSmoothStroke(ctx, [pt], tool === 'eraser' ? '#FFFFFF' : color, size);
        }
        onStreamStart?.(strokeId, tool, color, size, pt);
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const st = drawingStateRef.current;
      if (!st.active || !canDraw) return;
      const pt = getCanvasPoint(e);
      const prev = st.points[st.points.length - 1];
      if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.5) return;

      if (st.tool === 'brush' || st.tool === 'eraser') {
        st.points.push(pt);
        st.pendingStreamPoints.push(pt);
        const ctx = mainCanvasRef.current?.getContext('2d', { willReadFrequently: true });
        if (ctx && prev) {
          drawSmoothStroke(
            ctx,
            st.points.length >= 3
              ? [st.points[st.points.length - 3], prev, pt]
              : [prev, pt],
            st.tool === 'eraser' ? '#FFFFFF' : st.color,
            st.size
          );
        }

        const now = performance.now();
        if (now - st.lastStreamFlush >= 24 && st.pendingStreamPoints.length > 0) {
          onStreamPoints?.(st.strokeId, st.pendingStreamPoints);
          st.pendingStreamPoints = [];
          st.lastStreamFlush = now;
        }
      } else {
        // Shape preview on overlay canvas
        if (st.points.length === 1) {
          st.points.push(pt);
        } else {
          st.points[1] = pt;
        }
        clearPreview();
        const pCtx = previewCanvasRef.current?.getContext('2d');
        if (pCtx) {
          renderDrawOperation(pCtx, {
            id: st.strokeId,
            tool: st.tool,
            color: st.color,
            size: st.size,
            points: st.points,
          });
        }
      }
    };

    const finishStroke = () => {
      const st = drawingStateRef.current;
      if (!st.active) return;
      st.active = false;

      if ((st.tool === 'brush' || st.tool === 'eraser') && st.pendingStreamPoints.length > 0) {
        onStreamPoints?.(st.strokeId, st.pendingStreamPoints);
        st.pendingStreamPoints = [];
      }

      clearPreview();

      const op: DrawOperation = {
        id: st.strokeId,
        tool: st.tool,
        color: st.color,
        size: st.size,
        points: st.points,
      };

      if (st.tool === 'line' || st.tool === 'rect' || st.tool === 'circle') {
        const ctx = mainCanvasRef.current?.getContext('2d', { willReadFrequently: true });
        if (ctx) renderDrawOperation(ctx, op);
      }

      appliedIdsRef.current.add(op.id);
      opsRef.current = [...opsRef.current, op];
      redoRef.current = [];
      setLocalCounts({ ops: opsRef.current.length, redo: 0 });
      onCommitOp?.(op);
    };

    const handleDownload = () => {
      const url = mainCanvasRef.current?.toDataURL('image/png');
      if (!url) return;
      const a = document.createElement('a');
      a.href = url;
      a.download = `trazo-dibujo-${Date.now()}.png`;
      a.click();
    };

    const tools: Array<{ id: DrawTool; label: string; shortcut: string; icon: typeof Pencil }> = [
      { id: 'brush', label: 'Pincel', shortcut: 'B', icon: Pencil },
      { id: 'eraser', label: 'Borrador', shortcut: 'E', icon: Eraser },
      { id: 'fill', label: 'Relleno', shortcut: 'G', icon: PaintBucket },
      { id: 'line', label: 'Línea', shortcut: 'L', icon: Minus },
      { id: 'rect', label: 'Rectángulo', shortcut: 'R', icon: Square },
      { id: 'circle', label: 'Círculo', shortcut: 'C', icon: Circle },
    ];

    return (
      <div className="flex flex-col gap-3 w-full">
        {/* Canvas Easel Frame */}
        <div className="relative w-full aspect-[8/5] bg-white rounded-xl overflow-hidden border border-slate-700/70 shadow-lg select-none">
          <canvas
            ref={mainCanvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            className={`w-full h-full block touch-none ${
              canDraw ? 'cursor-crosshair' : 'cursor-default'
            }`}
          />
          <canvas
            ref={previewCanvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            className="pointer-events-none absolute inset-0 w-full h-full block"
          />

          {bannerText && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 bg-[#0F172A]/85 backdrop-blur-sm text-slate-100 text-xs font-medium px-3.5 py-1.5 rounded-lg border border-slate-700/70 whitespace-nowrap">
              {bannerText}
            </div>
          )}
        </div>

        {/* Drawing Toolbar */}
        {canDraw ? (
          <div className="bg-[#162038] border border-[#263554] rounded-xl p-3 flex flex-col gap-3">
            {/* Row 1: Tools + Brush Sizes + History/Export */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Tools */}
              <div className="flex items-center gap-1 bg-[#0F172A] p-1 rounded-lg">
                {tools.map((t) => {
                  const Icon = t.icon;
                  const active = tool === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTool(t.id)}
                      title={`${t.label} (${t.shortcut})`}
                      aria-label={t.label}
                      className={`h-9 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E0432D] ${
                        active
                          ? 'bg-[#E0432D] text-white'
                          : 'text-slate-300 hover:text-white hover:bg-[#1E2B48]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="hidden xl:inline">{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Brush sizes */}
              <div className="flex items-center gap-1 bg-[#0F172A] p-1 rounded-lg">
                {BRUSH_SIZES.map((b) => {
                  const active = size === b.value;
                  return (
                    <button
                      key={b.value}
                      type="button"
                      onClick={() => setSize(b.value)}
                      title={`Grosor ${b.label}`}
                      aria-label={`Grosor ${b.label}`}
                      className={`w-9 h-9 rounded-md flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E0432D] ${
                        active
                          ? 'bg-[#263554] text-white'
                          : 'text-slate-400 hover:text-white hover:bg-[#1E2B48]'
                      }`}
                    >
                      <span
                        className="rounded-full bg-current block"
                        style={{
                          width: Math.max(4, Math.min(18, b.value * 0.72)),
                          height: Math.max(4, Math.min(18, b.value * 0.72)),
                        }}
                      />
                    </button>
                  );
                })}
              </div>

              {/* Actions: Undo, Redo, Clear, Download */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={standalone && localCounts.ops === 0}
                  title="Deshacer (Ctrl+Z)"
                  aria-label="Deshacer"
                  className="h-9 px-2.5 rounded-lg bg-[#0F172A] text-slate-300 hover:text-white hover:bg-[#1E2B48] disabled:opacity-40 disabled:pointer-events-none transition-colors flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <Undo2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={standalone && localCounts.redo === 0}
                  title="Rehacer (Ctrl+Y)"
                  aria-label="Rehacer"
                  className="h-9 px-2.5 rounded-lg bg-[#0F172A] text-slate-300 hover:text-white hover:bg-[#1E2B48] disabled:opacity-40 disabled:pointer-events-none transition-colors flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <Redo2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  title="Limpiar lienzo"
                  aria-label="Limpiar lienzo"
                  className="h-9 px-2.5 rounded-lg bg-[#0F172A] text-slate-300 hover:text-red-300 hover:bg-red-950/50 transition-colors flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                  <span className="hidden sm:inline">Limpiar</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  title="Descargar PNG"
                  aria-label="Descargar PNG"
                  className="h-9 px-2.5 rounded-lg bg-[#0F172A] text-slate-300 hover:text-white hover:bg-[#1E2B48] transition-colors flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Row 2: 20-Color Studio Palette */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#263554]/80">
              {PALETTE_COLORS.map((swatch) => {
                const active = color === swatch && tool !== 'eraser';
                const isLight = swatch === '#FFFFFF' || swatch === '#FEF08A' || swatch === '#FACC15';
                return (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => {
                      setColor(swatch);
                      if (tool === 'eraser') setTool('brush');
                    }}
                    aria-label={`Color ${swatch}`}
                    className={`w-7 h-7 rounded-md transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                      active ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#162038]' : 'hover:scale-105'
                    } ${isLight ? 'border border-slate-400/70' : 'border border-black/20'}`}
                    style={{ backgroundColor: swatch }}
                  />
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between text-xs text-slate-400 px-1">
            <span>Observando el lienzo en tiempo real</span>
            <button
              type="button"
              onClick={handleDownload}
              className="text-slate-300 hover:text-white transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Guardar dibujo
            </button>
          </div>
        )}
      </div>
    );
  }
);
