import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Crown,
  Lightbulb,
  LogOut,
  MessageSquare,
  Play,
  RotateCcw,
  Send,
  SkipForward,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  ChatEntry,
  ClientMessage,
  DrawOperation,
  DrawPoint,
  RoomSettings,
  RoomStateSnapshot,
  ThemeId,
} from '../shared/types.ts';
import { THEME_LABELS, THEMES } from '../shared/words.ts';
import { isSoundMuted, playSound, setSoundMuted } from '../lib/sound.ts';
import type { DrawEventHandlers } from '../hooks/useTrazoSocket.ts';
import { AvatarBadge } from './AvatarBadge.tsx';
import { DrawingBoard, type DrawingBoardHandle } from './DrawingBoard.tsx';

interface GameRoomViewProps {
  room: RoomStateSnapshot;
  clientId: string | null;
  chatEntries: ChatEntry[];
  guessEntries: ChatEntry[];
  errorMessage: string | null;
  send: (msg: ClientMessage) => void;
  onLeave: () => void;
  onClearError: () => void;
  registerDrawHandlers: (handlers: DrawEventHandlers | null) => void;
}

export function GameRoomView({
  room,
  clientId,
  chatEntries,
  guessEntries,
  errorMessage,
  send,
  onLeave,
  onClearError,
  registerDrawHandlers,
}: GameRoomViewProps) {
  const boardRef = useRef<DrawingBoardHandle | null>(null);
  const guessEndRef = useRef<HTMLDivElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const lastTickSecondRef = useRef<number | null>(null);

  const [muted, setMuted] = useState<boolean>(() => isSoundMuted());
  const [copied, setCopied] = useState(false);
  const [guessInput, setGuessInput] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [mobileStreamTab, setMobileStreamTab] = useState<'guess' | 'chat'>('guess');
  const [now, setNow] = useState<number>(() => Date.now());
  const [clockOffset, setClockOffset] = useState<number>(0);

  // Sync server clock offset whenever snapshot arrives
  useEffect(() => {
    setClockOffset(room.serverNow - Date.now());
  }, [room.serverNow]);

  // Countdown tick loop
  useEffect(() => {
    if (!room.turnEndsAt) return;
    const id = setInterval(() => {
      setNow(Date.now());
    }, 250);
    return () => clearInterval(id);
  }, [room.turnEndsAt]);

  const remainingSeconds = useMemo(() => {
    if (!room.turnEndsAt) return 0;
    const adjustedNow = now + clockOffset;
    return Math.max(0, Math.ceil((room.turnEndsAt - adjustedNow) / 1000));
  }, [room.turnEndsAt, now, clockOffset]);

  // Subtle tick sound during last 8 seconds of drawing
  useEffect(() => {
    if (room.phase !== 'DRAWING') {
      lastTickSecondRef.current = null;
      return;
    }
    if (remainingSeconds > 0 && remainingSeconds <= 8 && lastTickSecondRef.current !== remainingSeconds) {
      lastTickSecondRef.current = remainingSeconds;
      playSound('tick');
    }
  }, [room.phase, remainingSeconds]);

  // Register imperative draw handlers to bridge WebSocket -> Canvas without lag
  useEffect(() => {
    registerDrawHandlers({
      onStreamStart: (strokeId, tool, color, size, point) => {
        boardRef.current?.applyRemoteStreamStart(strokeId, tool, color, size, point);
      },
      onStreamPoints: (strokeId, points) => {
        boardRef.current?.applyRemoteStreamPoints(strokeId, points);
      },
      onOp: (op) => {
        boardRef.current?.applyRemoteOp(op);
      },
      onSync: (ops) => {
        boardRef.current?.syncOps(ops);
      },
    });
    return () => registerDrawHandlers(null);
  }, [registerDrawHandlers]);

  // Capture match gallery snapshot when turn enters TURN_REVEAL (sent by drawer)
  useEffect(() => {
    if (room.phase === 'TURN_REVEAL' && room.drawerId === clientId && boardRef.current) {
      const dataUrl = boardRef.current.exportDataUrl('image/jpeg', 0.65);
      if (dataUrl) {
        send({ type: 'draw:snapshot', dataUrl });
      }
    }
  }, [room.phase, room.drawerId, clientId, send]);

  // Auto-scroll feeds
  useEffect(() => {
    guessEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [guessEntries.length]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [chatEntries.length]);

  const me = room.players.find((p) => p.id === clientId) ?? null;
  const drawer = room.players.find((p) => p.id === room.drawerId) ?? null;
  const isHost = Boolean(me?.isHost);
  const isDrawer = room.drawerId === clientId;
  const canDraw = room.phase === 'LOBBY' || (room.phase === 'DRAWING' && isDrawer);

  const sortedPlayers = useMemo(() => {
    return [...room.players].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.name.localeCompare(b.name);
    });
  }, [room.players]);

  const totalPhaseDuration =
    room.phase === 'CHOOSING_WORD'
      ? 14
      : room.phase === 'TURN_REVEAL'
      ? 6
      : room.settings.turnDuration;
  const timerRatio = room.turnEndsAt
    ? Math.max(0, Math.min(1, remainingSeconds / Math.max(1, totalPhaseDuration)))
    : 0;

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
  };

  const handleCopyInvite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleSendGuess = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = guessInput.trim();
    if (!trimmed) return;
    send({ type: 'chat:guess', text: trimmed });
    setGuessInput('');
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    send({ type: 'chat:message', text: trimmed });
    setChatInput('');
  };

  const handleUpdateSetting = (patch: Partial<RoomSettings>) => {
    send({ type: 'room:update_settings', settings: patch });
  };

  const handleStreamStart = (
    strokeId: string,
    tool: 'brush' | 'eraser',
    color: string,
    size: number,
    point: DrawPoint
  ) => {
    send({ type: 'draw:stream_start', strokeId, tool, color, size, point });
  };

  const handleStreamPoints = (strokeId: string, points: DrawPoint[]) => {
    send({ type: 'draw:stream_points', strokeId, points });
  };

  const handleCommitOp = (op: DrawOperation) => {
    send({ type: 'draw:commit', op });
  };

  const reasonLabel = (reason?: string) => {
    switch (reason) {
      case 'all_guessed':
        return '¡Todos adivinaron la palabra!';
      case 'time_up':
        return 'Se acabó el tiempo';
      case 'drawer_skipped':
        return 'El dibujante pasó el turno';
      case 'vote_skip':
        return 'Turno saltado por votación';
      case 'drawer_left':
        return 'El dibujante salió de la sala';
      default:
        return 'Fin del turno';
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0F172A]">
      {/* Compact Room HUD Bar */}
      <header className="bg-[#131D33] border-b border-[#263554] px-4 lg:px-6 py-2.5">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-4">
          {/* Left: Room identity & invite copy */}
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-lg font-extrabold text-white tracking-tight whitespace-nowrap shrink-0">
              Trazo
            </span>
            <span className="text-slate-600" aria-hidden="true">/</span>
            <div className="min-w-0 flex items-center gap-2 text-sm">
              <span className="font-semibold text-slate-100 truncate max-w-[160px] sm:max-w-[220px]">
                {room.name}
              </span>
              <span className="hidden sm:inline text-slate-500" aria-hidden="true">·</span>
              <span className="hidden sm:inline text-xs text-slate-400 whitespace-nowrap shrink-0">
                {THEME_LABELS[room.settings.theme]}
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopyInvite}
              title="Copiar enlace de invitación"
              className="h-8 px-2.5 rounded-lg bg-[#1C2A48] hover:bg-[#26385E] border border-[#2E426B] text-xs font-mono font-semibold text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300 font-sans">Copiado</span>
                </>
              ) : (
                <>
                  <span>{room.code}</span>
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                </>
              )}
            </button>
          </div>

          {/* Center: Word Prompt / Masked Word & Timer */}
          <div className="flex items-center gap-4 order-3 lg:order-2 w-full lg:w-auto justify-center">
            {room.phase === 'DRAWING' && (
              <div className="flex items-center gap-4">
                <div className="flex flex-col items-center">
                  <span className="text-[11px] font-medium text-slate-400">
                    {isDrawer
                      ? 'Dibuja esta palabra'
                      : me?.hasGuessed
                      ? 'Palabra acertada'
                      : `Adivina (${room.wordLengthGroups.join(' + ')} letras)`}
                  </span>
                  <span className="font-mono text-base sm:text-lg font-bold tracking-[0.2em] text-white uppercase">
                    {room.secretWord ?? room.maskedWord}
                  </span>
                </div>

                {/* Timer */}
                <div
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono text-sm font-bold tabular-nums border ${
                    remainingSeconds <= 10
                      ? 'bg-red-950/70 border-red-500/60 text-red-200'
                      : 'bg-[#0F172A] border-[#263554] text-slate-100'
                  }`}
                >
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>{remainingSeconds}s</span>
                </div>
              </div>
            )}

            {room.phase === 'CHOOSING_WORD' && (
              <div className="flex items-center gap-3 text-sm text-slate-200">
                <span>
                  {isDrawer
                    ? 'Elige una palabra para dibujar'
                    : `${drawer?.name ?? 'Alguien'} está eligiendo palabra…`}
                </span>
                <span className="font-mono font-bold tabular-nums text-[#F59E0B]">
                  {remainingSeconds}s
                </span>
              </div>
            )}

            {room.phase === 'LOBBY' && (
              <div className="text-xs sm:text-sm text-slate-300 flex items-center gap-2">
                <span>Sala de espera</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Meta {room.settings.targetScore} pts</span>
              </div>
            )}

            {room.phase === 'TURN_REVEAL' && room.turnSummary && (
              <div className="text-sm font-semibold text-slate-100">
                La palabra era:{' '}
                <span className="font-mono uppercase text-[#F59E0B] tracking-wider">
                  {room.turnSummary.word}
                </span>
              </div>
            )}

            {room.phase === 'PODIUM' && (
              <div className="text-sm font-semibold text-[#F59E0B] inline-flex items-center gap-1.5">
                <Trophy className="w-4 h-4" />
                Partida finalizada
              </div>
            )}
          </div>

          {/* Right: Sound & Leave */}
          <div className="flex items-center gap-2 order-2 lg:order-3 shrink-0">
            <button
              type="button"
              onClick={handleToggleMute}
              title={muted ? 'Activar sonido' : 'Silenciar sonido'}
              aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
              className="w-9 h-9 rounded-lg bg-[#1C2A48] hover:bg-[#26385E] text-slate-200 flex items-center justify-center transition-colors"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onLeave}
              className="h-9 px-3 rounded-lg bg-[#1C2A48] hover:bg-red-950/70 hover:text-red-200 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span>Salir</span>
            </button>
          </div>
        </div>

        {/* Thin Timer Progress Rail during active timed phases */}
        {room.turnEndsAt && (room.phase === 'DRAWING' || room.phase === 'CHOOSING_WORD') && (
          <div className="max-w-[1440px] mx-auto mt-2 h-1 bg-[#1E2B48] rounded-full overflow-hidden">
            <div
              className={`h-full transition-transform duration-300 origin-left ${
                remainingSeconds <= 10 ? 'bg-red-500' : 'bg-[#E0432D]'
              }`}
              style={{ transform: `scaleX(${timerRatio})` }}
            />
          </div>
        )}
      </header>

      {errorMessage && (
        <div className="max-w-[1440px] w-full mx-auto px-4 lg:px-6 pt-3">
          <div
            role="alert"
            className="bg-red-950/60 border border-red-500/40 text-red-100 rounded-xl px-4 py-2.5 flex items-center justify-between gap-4 text-xs sm:text-sm"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={onClearError}
              className="text-xs font-semibold text-red-200 hover:text-white underline whitespace-nowrap shrink-0"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {/* Main 3-Column Game Arena */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto px-4 lg:px-6 py-4 grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)_328px] gap-4 items-start">
        {/* Left Column: Players Leaderboard & Lobby Controls */}
        <aside className="bg-[#162038] border border-[#263554] rounded-xl p-3.5 flex flex-col gap-3 order-2 lg:order-1">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-sm font-bold text-white">
              Jugadores ({room.players.length}/{room.settings.maxPlayers})
            </h2>
            <span className="text-xs text-slate-400 tabular-nums">
              Meta {room.settings.targetScore}
            </span>
          </div>

          <ul className="flex flex-col gap-1.5 max-h-[360px] lg:max-h-[460px] overflow-y-auto trazo-scroll pr-0.5">
            {sortedPlayers.map((p, idx) => {
              const isSelf = p.id === clientId;
              const progressPct = Math.min(100, Math.round((p.score / room.settings.targetScore) * 100));
              return (
                <li
                  key={p.id}
                  className={`rounded-lg px-2.5 py-2 border transition-colors ${
                    p.hasGuessed
                      ? 'bg-emerald-950/35 border-emerald-500/35'
                      : p.isDrawing
                      ? 'bg-[#1F2F52] border-[#E0432D]/60'
                      : 'bg-[#0F172A]/70 border-[#263554]/70'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-xs font-semibold text-slate-400 w-4 text-right tabular-nums shrink-0">
                      {idx + 1}
                    </span>
                    <AvatarBadge avatar={p.avatar} name={p.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold text-white truncate">
                          {p.name}
                          {isSelf ? ' (Tú)' : ''}
                        </span>
                        <span className="font-mono text-xs font-bold text-slate-100 tabular-nums shrink-0">
                          {p.score}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span className="truncate">
                          {p.isDrawing
                            ? 'Dibujando'
                            : p.hasGuessed
                            ? `Acertó (+${p.turnPoints})`
                            : p.isHost
                            ? 'Anfitrión'
                            : 'Esperando'}
                        </span>
                        {p.isHost && <Crown className="w-3 h-3 text-[#F59E0B] shrink-0" />}
                      </div>
                    </div>
                  </div>
                  {/* Subtle score progress bar */}
                  <div className="mt-1.5 h-1 rounded-full bg-[#1C2A48] overflow-hidden">
                    <div
                      className={`h-full transition-transform duration-300 origin-left ${
                        p.hasGuessed ? 'bg-emerald-400' : 'bg-[#E0432D]'
                      }`}
                      style={{ transform: `scaleX(${progressPct / 100})` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Lobby Controls for Host / Invite */}
          {room.phase === 'LOBBY' && (
            <div className="pt-3 border-t border-[#263554] flex flex-col gap-3">
              {isHost ? (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Tema</label>
                      <select
                        value={room.settings.theme}
                        onChange={(e) => handleUpdateSetting({ theme: e.target.value as ThemeId })}
                        className="w-full h-8 px-2 rounded-md bg-[#0F172A] border border-[#2C3D63] text-xs text-slate-100"
                      >
                        {THEMES.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Meta pts</label>
                      <select
                        value={room.settings.targetScore}
                        onChange={(e) => handleUpdateSetting({ targetScore: Number(e.target.value) })}
                        className="w-full h-8 px-2 rounded-md bg-[#0F172A] border border-[#2C3D63] text-xs text-slate-100 tabular-nums"
                      >
                        <option value={60}>60 pts</option>
                        <option value={100}>100 pts</option>
                        <option value={140}>140 pts</option>
                        <option value={200}>200 pts</option>
                      </select>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => send({ type: 'room:start' })}
                    disabled={room.players.length < 2}
                    className="w-full h-10 rounded-lg bg-[#E0432D] hover:bg-[#C93622] disabled:opacity-45 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Iniciar partida
                  </button>
                  {room.players.length < 2 && (
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Comparte el código <strong className="font-mono text-slate-200">{room.code}</strong> o abre esta URL en otra pestaña para probar con 2 jugadores. Mientras tanto, puedes dibujar en el lienzo.
                    </p>
                  )}
                </>
              ) : (
                <p className="text-xs text-slate-400 leading-relaxed">
                  Esperando a que el anfitrión inicie la partida. Puedes calentar dibujando en el lienzo compartido.
                </p>
              )}
            </div>
          )}

          {/* Active Turn Actions (Hint / Skip) */}
          {room.phase === 'DRAWING' && (
            <div className="pt-3 border-t border-[#263554] flex flex-col gap-2">
              {isDrawer ? (
                <>
                  <button
                    type="button"
                    onClick={() => send({ type: 'game:request_hint' })}
                    disabled={room.hintsUsed >= room.maxHints}
                    className="w-full h-9 px-3 rounded-lg bg-[#1C2A48] hover:bg-[#26385E] disabled:opacity-40 text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Lightbulb className="w-3.5 h-3.5 text-[#F59E0B]" />
                    Dar pista ({room.maxHints - room.hintsUsed} rest.)
                  </button>
                  <button
                    type="button"
                    onClick={() => send({ type: 'game:skip_turn' })}
                    className="w-full h-9 px-3 rounded-lg bg-[#0F172A] hover:bg-red-950/50 text-slate-300 hover:text-red-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                    Saltar mi turno
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => send({ type: 'game:vote_skip' })}
                  disabled={room.hasVotedSkip}
                  className="w-full h-9 px-3 rounded-lg bg-[#0F172A] hover:bg-[#1E2B48] disabled:opacity-50 text-slate-300 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  {room.hasVotedSkip
                    ? `Voto enviado (${room.skipVotes}/${room.skipVotesNeeded})`
                    : `Votar saltar (${room.skipVotes}/${room.skipVotesNeeded})`}
                </button>
              )}
            </div>
          )}
        </aside>

        {/* Center Column: Dominant Canvas Easel + Phase Overlays */}
        <section className="relative flex flex-col gap-3 order-1 lg:order-2">
          <div className="relative">
            <DrawingBoard
              ref={boardRef}
              canDraw={canDraw}
              initialOps={room.canvasOps}
              bannerText={
                room.phase === 'LOBBY'
                  ? 'Lienzo libre de calentamiento · Todos pueden dibujar mientras esperan'
                  : null
              }
              onStreamStart={handleStreamStart}
              onStreamPoints={handleStreamPoints}
              onCommitOp={handleCommitOp}
              onUndo={() => send({ type: 'draw:undo' })}
              onRedo={() => send({ type: 'draw:redo' })}
              onClear={() => send({ type: 'draw:clear' })}
            />

            {/* Overlay: CHOOSING_WORD */}
            {room.phase === 'CHOOSING_WORD' && (
              <div className="absolute inset-x-0 top-0 aspect-[8/5] rounded-xl bg-[#0F172A]/88 backdrop-blur-sm flex items-center justify-center p-6">
                {isDrawer ? (
                  <div className="max-w-lg w-full text-center flex flex-col items-center gap-5">
                    <div>
                      <p className="text-xs font-semibold text-[#F59E0B] mb-1">
                        Es tu turno de dibujar
                      </p>
                      <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                        Elige una palabra
                      </h2>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full">
                      {room.wordChoices.map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => send({ type: 'game:choose_word', word: w })}
                          className="py-4 px-3 rounded-xl bg-[#162038] hover:bg-[#E0432D] border border-[#2C3D63] hover:border-[#E0432D] text-white font-display font-bold text-base capitalize transition-colors"
                        >
                          {w}
                        </button>
                      ))}
                    </div>
                    <span className="text-xs text-slate-400 font-mono tabular-nums">
                      Selección automática en {remainingSeconds}s
                    </span>
                  </div>
                ) : (
                  <div className="text-center flex flex-col items-center gap-3">
                    {drawer && <AvatarBadge avatar={drawer.avatar} name={drawer.name} size="lg" />}
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                      {drawer?.name ?? 'El dibujante'} está eligiendo palabra…
                    </h2>
                    <p className="text-xs text-slate-400 font-mono tabular-nums">
                      El turno comienza en {remainingSeconds}s
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Overlay: TURN_REVEAL */}
            {room.phase === 'TURN_REVEAL' && room.turnSummary && (
              <div className="absolute inset-x-0 top-0 aspect-[8/5] rounded-xl bg-[#0F172A]/86 backdrop-blur-sm flex items-center justify-center p-6">
                <div className="max-w-md w-full bg-[#162038] border border-[#2C3D63] rounded-2xl p-6 text-center flex flex-col gap-4">
                  <div>
                    <p className="text-xs font-medium text-slate-400">
                      {reasonLabel(room.turnSummary.reason)}
                    </p>
                    <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-white uppercase tracking-wide">
                      {room.turnSummary.word}
                    </h2>
                    <p className="mt-1 text-xs text-slate-300">
                      Dibujado por <strong>{room.turnSummary.drawerName}</strong> (+{room.turnSummary.drawerPoints} pts)
                    </p>
                  </div>

                  {room.turnSummary.guessers.length > 0 ? (
                    <div className="border-t border-[#263554] pt-3 flex flex-col gap-1.5 max-h-36 overflow-y-auto trazo-scroll">
                      {room.turnSummary.guessers.map((g) => (
                        <div
                          key={g.playerId}
                          className="flex items-center justify-between text-xs px-2 py-1 rounded bg-[#0F172A]/70"
                        >
                          <span className="text-slate-200 font-medium">
                            {g.order}. {g.playerName}
                          </span>
                          <span className="font-mono font-bold text-emerald-400 tabular-nums">
                            +{g.points} pts
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 border-t border-[#263554] pt-3">
                      Nadie acertó esta ronda.
                    </p>
                  )}

                  <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                    Siguiente turno en {remainingSeconds}s
                  </span>
                </div>
              </div>
            )}

            {/* Overlay: PODIUM */}
            {room.phase === 'PODIUM' && (
              <div className="absolute inset-x-0 top-0 min-h-full rounded-xl bg-[#0F172A]/95 backdrop-blur-sm flex flex-col items-center justify-center p-6 gap-6 z-10">
                <div className="text-center">
                  <div className="inline-flex items-center gap-2 text-[#F59E0B] text-xs font-semibold mb-1">
                    <Sparkles className="w-4 h-4" />
                    Fin de la partida
                  </div>
                  <h2 className="font-display text-3xl font-extrabold text-white">
                    Podio final
                  </h2>
                </div>

                {/* Top 3 Podium */}
                <div className="flex items-end justify-center gap-4 sm:gap-6 w-full max-w-md">
                  {[sortedPlayers[1], sortedPlayers[0], sortedPlayers[2]].map((p, slot) => {
                    if (!p) return null;
                    const place = slot === 1 ? 1 : slot === 0 ? 2 : 3;
                    const heights = { 1: 'h-28 bg-[#E0432D]', 2: 'h-20 bg-[#263554]', 3: 'h-16 bg-[#1C2A48]' };
                    return (
                      <div key={p.id} className="flex-1 flex flex-col items-center gap-2">
                        <AvatarBadge
                          avatar={p.avatar}
                          name={p.name}
                          size={place === 1 ? 'lg' : 'md'}
                          className={place === 1 ? 'ring-2 ring-[#F59E0B]' : ''}
                        />
                        <span className="text-xs font-bold text-white truncate max-w-[100px]">
                          {p.name}
                        </span>
                        <span className="font-mono text-xs text-slate-300 tabular-nums">
                          {p.score} pts
                        </span>
                        <div
                          className={`w-full rounded-t-xl flex items-center justify-center font-display text-xl font-extrabold text-white ${heights[place]}`}
                        >
                          {place}º
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Match Gallery Strip */}
                {room.gallery.length > 0 && (
                  <div className="w-full max-w-xl">
                    <p className="text-xs font-medium text-slate-400 mb-2 text-center">
                      Galería de la partida
                    </p>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {room.gallery.slice(-4).map((snap) => (
                        <div
                          key={snap.id}
                          className="rounded-lg overflow-hidden border border-[#263554] bg-white"
                        >
                          <img
                            src={snap.dataUrl}
                            alt={`Dibujo de ${snap.word} por ${snap.drawerName}`}
                            className="w-full aspect-[8/5] object-cover"
                          />
                          <div className="bg-[#162038] px-2 py-1 text-[10px] text-slate-200 truncate">
                            <strong className="capitalize">{snap.word}</strong> · {snap.drawerName}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-3">
                  {isHost ? (
                    <button
                      type="button"
                      onClick={() => send({ type: 'room:play_again' })}
                      className="px-5 py-2.5 rounded-lg bg-[#E0432D] hover:bg-[#C93622] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Jugar de nuevo
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">
                      Esperando a que el anfitrión inicie una nueva partida…
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={onLeave}
                    className="px-4 py-2.5 rounded-lg bg-[#1C2A48] hover:bg-[#26385E] text-slate-200 text-sm font-semibold transition-colors whitespace-nowrap"
                  >
                    Volver a salas
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Dual Gartic Feeds (Respuestas + Chat) */}
        <aside className="bg-[#162038] border border-[#263554] rounded-xl overflow-hidden flex flex-col h-[480px] lg:h-[620px] order-3">
          {/* Mobile Tab Switcher */}
          <div className="flex lg:hidden border-b border-[#263554] bg-[#111A2E]">
            <button
              type="button"
              onClick={() => setMobileStreamTab('guess')}
              className={`flex-1 py-2.5 text-xs font-semibold transition-colors ${
                mobileStreamTab === 'guess'
                  ? 'text-white border-b-2 border-[#E0432D]'
                  : 'text-slate-400'
              }`}
            >
              Respuestas
            </button>
            <button
              type="button"
              onClick={() => setMobileStreamTab('chat')}
              className={`flex-1 py-2.5 text-xs font-semibold transition-colors ${
                mobileStreamTab === 'chat'
                  ? 'text-white border-b-2 border-[#E0432D]'
                  : 'text-slate-400'
              }`}
            >
              Chat
            </button>
          </div>

          {/* Top Half: Respuestas (Guessing Feed) */}
          <div
            className={`flex-1 min-h-0 flex flex-col border-b border-[#263554] ${
              mobileStreamTab === 'guess' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <div className="hidden lg:flex items-center justify-between px-3.5 py-2 border-b border-[#263554]/80 bg-[#131D33]">
              <span className="font-display text-xs font-bold text-white">Respuestas</span>
              <span className="text-[11px] text-slate-400">
                {room.phase === 'DRAWING' && !isDrawer && !me?.hasGuessed
                  ? 'Escribe tu intento'
                  : 'Aciertos y pistas'}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto trazo-scroll px-3 py-2.5 flex flex-col gap-1.5 text-xs">
              {guessEntries.length === 0 ? (
                <p className="text-slate-500 text-center my-auto px-4">
                  Los intentos y aciertos aparecerán aquí durante la ronda.
                </p>
              ) : (
                guessEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className={`rounded-md px-2.5 py-1.5 leading-snug break-words ${
                      entry.kind === 'correct'
                        ? 'bg-emerald-950/60 text-emerald-200 font-semibold border border-emerald-500/30'
                        : entry.kind === 'close'
                        ? 'bg-amber-950/60 text-amber-200 font-semibold border border-amber-500/30'
                        : entry.kind === 'hint'
                        ? 'bg-sky-950/50 text-sky-200 font-medium'
                        : entry.kind === 'system'
                        ? 'text-slate-400 italic px-1'
                        : 'bg-[#0F172A]/60 text-slate-200'
                    }`}
                  >
                    {entry.kind === 'guess' && entry.playerName && (
                      <span className="font-semibold text-slate-300 mr-1.5">
                        {entry.playerName}:
                      </span>
                    )}
                    <span>{entry.text}</span>
                  </div>
                ))
              )}
              <div ref={guessEndRef} />
            </div>

            <form
              onSubmit={handleSendGuess}
              className="p-2.5 border-t border-[#263554]/80 bg-[#131D33] flex gap-2"
            >
              <input
                type="text"
                maxLength={80}
                value={guessInput}
                onChange={(e) => setGuessInput(e.target.value)}
                disabled={room.phase === 'DRAWING' && (isDrawer || Boolean(me?.hasGuessed))}
                placeholder={
                  room.phase === 'DRAWING'
                    ? isDrawer
                      ? 'Estás dibujando…'
                      : me?.hasGuessed
                      ? '¡Ya acertaste esta ronda!'
                      : 'Adivina la palabra…'
                    : 'Escribe una respuesta…'
                }
                className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#0F172A] border border-[#2C3D63] text-xs text-white placeholder:text-slate-500 disabled:opacity-50 focus:outline-none focus:border-[#E0432D]"
              />
              <button
                type="submit"
                disabled={
                  !guessInput.trim() ||
                  (room.phase === 'DRAWING' && (isDrawer || Boolean(me?.hasGuessed)))
                }
                aria-label="Enviar respuesta"
                className="w-9 h-9 rounded-lg bg-[#E0432D] hover:bg-[#C93622] disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>

          {/* Bottom Half: Chat General */}
          <div
            className={`flex-1 min-h-0 flex flex-col ${
              mobileStreamTab === 'chat' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <div className="hidden lg:flex items-center justify-between px-3.5 py-2 border-b border-[#263554]/80 bg-[#131D33]">
              <span className="font-display text-xs font-bold text-white inline-flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                Chat de sala
              </span>
              <span className="text-[11px] text-slate-400">Sin spoilers</span>
            </div>

            <div className="flex-1 overflow-y-auto trazo-scroll px-3 py-2.5 flex flex-col gap-1.5 text-xs">
              {chatEntries.length === 0 ? (
                <p className="text-slate-500 text-center my-auto px-4">
                  Saluda a la sala o comenta los dibujos aquí.
                </p>
              ) : (
                chatEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className={`rounded-md px-2 py-1 leading-snug break-words ${
                      entry.kind === 'system'
                        ? 'text-slate-400 italic'
                        : 'text-slate-200'
                    }`}
                  >
                    {entry.playerName && entry.kind !== 'system' && (
                      <span className="font-semibold text-slate-100 mr-1.5">
                        {entry.playerName}:
                      </span>
                    )}
                    <span>{entry.text}</span>
                  </div>
                ))
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={handleSendChat}
              className="p-2.5 border-t border-[#263554]/80 bg-[#131D33] flex gap-2"
            >
              <input
                type="text"
                maxLength={140}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Conversa con la sala…"
                className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#0F172A] border border-[#2C3D63] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#E0432D]"
              />
              <button
                type="submit"
                disabled={!chatInput.trim()}
                aria-label="Enviar mensaje al chat"
                className="w-9 h-9 rounded-lg bg-[#263554] hover:bg-[#334770] disabled:opacity-40 text-white flex items-center justify-center shrink-0 transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </aside>
      </div>
    </div>
  );
}
