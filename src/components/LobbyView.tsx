import { useMemo, useState } from 'react';
import { ArrowRight, KeyRound, Lock, Plus, Users } from 'lucide-react';
import type { AvatarId, RoomSettings, RoomSummary, ThemeId } from '../shared/types.ts';
import { THEME_LABELS, THEMES } from '../shared/words.ts';
import { AVATAR_OPTIONS } from '../lib/avatars.ts';
import { AvatarBadge } from './AvatarBadge.tsx';

interface LobbyViewProps {
  connected: boolean;
  rooms: RoomSummary[];
  playerName: string;
  avatar: AvatarId;
  activeTab: 'rooms' | 'create';
  errorMessage: string | null;
  onPlayerNameChange: (name: string) => void;
  onAvatarChange: (avatar: AvatarId) => void;
  onTabChange: (tab: 'rooms' | 'create') => void;
  onJoinRoom: (code: string) => void;
  onCreateRoom: (roomName: string, settings: RoomSettings) => void;
  onClearError: () => void;
}

export function LobbyView({
  connected,
  rooms,
  playerName,
  avatar,
  activeTab,
  errorMessage,
  onPlayerNameChange,
  onAvatarChange,
  onTabChange,
  onJoinRoom,
  onCreateRoom,
  onClearError,
}: LobbyViewProps) {
  const [joinCode, setJoinCode] = useState('');
  const [themeFilter, setThemeFilter] = useState<ThemeId | 'all'>('all');

  // Create room form state
  const [roomName, setRoomName] = useState('');
  const [createTheme, setCreateTheme] = useState<ThemeId>('general');
  const [targetScore, setTargetScore] = useState<number>(100);
  const [turnDuration, setTurnDuration] = useState<number>(80);
  const [maxPlayers, setMaxPlayers] = useState<number>(10);
  const [isPrivate, setIsPrivate] = useState<boolean>(false);

  const filteredRooms = useMemo(() => {
    if (themeFilter === 'all') return rooms;
    return rooms.filter((r) => r.theme === themeFilter);
  }, [rooms, themeFilter]);

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    onJoinRoom(joinCode.trim().toUpperCase());
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateRoom(roomName.trim() || `Sala de ${playerName.trim() || 'Artista'}`, {
      theme: createTheme,
      targetScore,
      turnDuration,
      maxPlayers,
      isPrivate,
    });
  };

  const phaseLabel = (phase: RoomSummary['phase']) => {
    if (phase === 'LOBBY') return 'En espera';
    if (phase === 'PODIUM') return 'Finalizada';
    return 'En partida';
  };

  return (
    <main className="max-w-[1280px] mx-auto px-6 py-8 md:py-10 flex flex-col gap-10">
      {/* Hero Headline */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#263554] pb-6">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white text-balance leading-[1.1]">
            Dibuja rápido, adivina antes que nadie.
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
            Entra a una sala pública o crea una privada con código para jugar en tiempo real con amigos desde cualquier pantalla.
          </p>
        </div>
        <div className="text-xs text-slate-400 flex items-center gap-2 shrink-0">
          <span className="tabular-nums text-slate-200 font-medium">{rooms.length} salas públicas</span>
          <span aria-hidden="true">·</span>
          <span>Sin registro</span>
        </div>
      </section>

      {errorMessage && (
        <div
          role="alert"
          className="bg-red-950/60 border border-red-500/40 text-red-100 rounded-xl px-4 py-3 flex items-center justify-between gap-4 text-sm"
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
      )}

      {/* Main 12-column Studio Workspace */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Player Identity & Join Code */}
        <div className="lg:col-span-4 bg-[#162038] border border-[#263554] rounded-2xl p-6 flex flex-col gap-6">
          <div className="flex items-center gap-4">
            <AvatarBadge
              avatar={avatar}
              name={playerName}
              size="lg"
              className="ring-2 ring-[#263554]"
            />
            <div className="min-w-0 flex-1">
              <label htmlFor="player-nickname" className="block text-xs font-medium text-slate-400 mb-1">
                Tu apodo
              </label>
              <input
                id="player-nickname"
                type="text"
                maxLength={18}
                value={playerName}
                onChange={(e) => onPlayerNameChange(e.target.value)}
                placeholder="Ej. Picasso99"
                className="w-full h-10 px-3 rounded-lg bg-[#0F172A] border border-[#2C3D63] text-sm font-medium text-white placeholder:text-slate-500 focus:outline-none focus:border-[#E0432D]"
              />
            </div>
          </div>

          {/* Avatar Picker */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-medium text-slate-300">Elige tu avatar</span>
              <span className="text-xs text-slate-400">
                {AVATAR_OPTIONS.find((a) => a.id === avatar)?.label}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-2">
              {AVATAR_OPTIONS.map((opt) => {
                const selected = opt.id === avatar;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onAvatarChange(opt.id)}
                    title={opt.label}
                    aria-label={opt.label}
                    aria-pressed={selected}
                    className={`rounded-full p-0.5 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E0432D] ${
                      selected
                        ? 'ring-2 ring-[#E0432D] scale-105'
                        : 'opacity-80 hover:opacity-100 hover:scale-105'
                    }`}
                  >
                    <AvatarBadge avatar={opt.id} name={playerName} size="sm" className="w-full h-auto aspect-square" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Join by Code */}
          <form onSubmit={handleJoinByCode} className="pt-5 border-t border-[#263554] flex flex-col gap-2.5">
            <label htmlFor="room-code-input" className="text-xs font-medium text-slate-300">
              ¿Tienes un código de sala?
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="room-code-input"
                  type="text"
                  maxLength={8}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="GEN01"
                  className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#0F172A] border border-[#2C3D63] font-mono text-sm uppercase tracking-wider text-white placeholder:text-slate-500 focus:outline-none focus:border-[#E0432D]"
                />
              </div>
              <button
                type="submit"
                disabled={!connected || !joinCode.trim()}
                className="h-10 px-4 rounded-lg bg-slate-100 text-slate-900 hover:bg-white disabled:opacity-40 text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                Unirse
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Live Public Rooms / Create Room */}
        <div className="lg:col-span-8 bg-[#162038] border border-[#263554] rounded-2xl p-6 flex flex-col gap-5">
          {/* Segmented Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#263554] pb-4">
            <div className="inline-flex items-center gap-1 p-1 bg-[#0F172A] rounded-lg">
              <button
                type="button"
                onClick={() => onTabChange('rooms')}
                className={`px-4 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'rooms'
                    ? 'bg-[#263554] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Salas públicas
              </button>
              <button
                type="button"
                onClick={() => onTabChange('create')}
                className={`px-4 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  activeTab === 'create'
                    ? 'bg-[#263554] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Plus className="w-4 h-4" />
                Crear sala
              </button>
            </div>

            {activeTab === 'rooms' && (
              <select
                aria-label="Filtrar por tema"
                value={themeFilter}
                onChange={(e) => setThemeFilter(e.target.value as ThemeId | 'all')}
                className="h-9 px-3 rounded-lg bg-[#0F172A] border border-[#2C3D63] text-xs font-medium text-slate-200 focus:outline-none focus:border-[#E0432D]"
              >
                <option value="all">Todos los temas</option>
                {THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          {activeTab === 'rooms' ? (
            <div className="flex flex-col gap-3">
              {!connected ? (
                <div className="py-12 text-center text-sm text-slate-400">
                  Conectando con el servidor de salas…
                </div>
              ) : filteredRooms.length === 0 ? (
                <div className="py-12 text-center flex flex-col items-center gap-3">
                  <p className="text-sm text-slate-300">
                    No hay salas públicas con este tema todavía.
                  </p>
                  <button
                    type="button"
                    onClick={() => onTabChange('create')}
                    className="px-4 py-2 rounded-lg bg-[#E0432D] hover:bg-[#C93622] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    Crear la primera sala
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredRooms.map((r) => {
                    const isFull = r.playerCount >= r.maxPlayers;
                    return (
                      <button
                        key={r.code}
                        type="button"
                        disabled={isFull}
                        onClick={() => onJoinRoom(r.code)}
                        className="group text-left p-4 rounded-xl bg-[#0F172A]/75 hover:bg-[#1E2B48] border border-[#263554] hover:border-[#3B5284] disabled:opacity-50 transition-colors flex flex-col justify-between gap-4 focus-visible:outline-2 focus-visible:outline-[#E0432D]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="font-display text-base font-bold text-white truncate">
                              {r.name}
                            </h3>
                            <p className="mt-1 text-xs text-slate-400 flex items-center flex-wrap gap-1.5">
                              <span>{THEME_LABELS[r.theme]}</span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">{r.targetScore} pts</span>
                              <span aria-hidden="true">·</span>
                              <span>{phaseLabel(r.phase)}</span>
                            </p>
                          </div>
                          <span className="font-mono text-xs text-slate-400 shrink-0">
                            {r.code}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-xs pt-2 border-t border-[#263554]/60">
                          <span className="inline-flex items-center gap-1.5 text-slate-300 tabular-nums">
                            <Users className="w-3.5 h-3.5 text-slate-400" />
                            {r.playerCount}/{r.maxPlayers} jugadores
                          </span>
                          <span className="inline-flex items-center gap-1 font-semibold text-[#F59E0B] group-hover:translate-x-0.5 transition-transform">
                            {isFull ? 'Completa' : 'Entrar'}
                            {!isFull && <ArrowRight className="w-3.5 h-3.5" />}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleCreateSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="create-room-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Nombre de la sala
                </label>
                <input
                  id="create-room-name"
                  type="text"
                  maxLength={28}
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder={`Sala de ${playerName.trim() || 'Artista'}`}
                  className="w-full h-10 px-3.5 rounded-lg bg-[#0F172A] border border-[#2C3D63] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#E0432D]"
                />
              </div>

              <div>
                <label htmlFor="create-theme" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Tema de palabras
                </label>
                <select
                  id="create-theme"
                  value={createTheme}
                  onChange={(e) => setCreateTheme(e.target.value as ThemeId)}
                  className="w-full h-10 px-3 rounded-lg bg-[#0F172A] border border-[#2C3D63] text-sm text-white focus:outline-none focus:border-[#E0432D]"
                >
                  {THEMES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="create-target" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Puntos para ganar
                </label>
                <select
                  id="create-target"
                  value={targetScore}
                  onChange={(e) => setTargetScore(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-lg bg-[#0F172A] border border-[#2C3D63] text-sm text-white tabular-nums focus:outline-none focus:border-[#E0432D]"
                >
                  <option value={60}>60 puntos (Rápida)</option>
                  <option value={100}>100 puntos (Clásica)</option>
                  <option value={140}>140 puntos (Larga)</option>
                  <option value={200}>200 puntos (Maratón)</option>
                </select>
              </div>

              <div>
                <label htmlFor="create-duration" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Tiempo por turno
                </label>
                <select
                  id="create-duration"
                  value={turnDuration}
                  onChange={(e) => setTurnDuration(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-lg bg-[#0F172A] border border-[#2C3D63] text-sm text-white tabular-nums focus:outline-none focus:border-[#E0432D]"
                >
                  <option value={60}>60 segundos</option>
                  <option value={80}>80 segundos</option>
                  <option value={100}>100 segundos</option>
                  <option value={120}>120 segundos</option>
                </select>
              </div>

              <div>
                <label htmlFor="create-max" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Máximo de jugadores
                </label>
                <select
                  id="create-max"
                  value={maxPlayers}
                  onChange={(e) => setMaxPlayers(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-lg bg-[#0F172A] border border-[#2C3D63] text-sm text-white tabular-nums focus:outline-none focus:border-[#E0432D]"
                >
                  <option value={4}>4 jugadores</option>
                  <option value={8}>8 jugadores</option>
                  <option value={10}>10 jugadores</option>
                  <option value={16}>16 jugadores</option>
                </select>
              </div>

              <div className="sm:col-span-2 flex items-center justify-between pt-2">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isPrivate}
                    onChange={(e) => setIsPrivate(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#E0432D]"
                  />
                  <span className="text-sm text-slate-200 inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-slate-400" />
                    Sala privada (solo acceso con código o enlace)
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={!connected}
                  className="px-5 py-2.5 rounded-lg bg-[#E0432D] hover:bg-[#C93622] disabled:opacity-40 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  Crear y entrar
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* Editorial 3-Step Rules Strip */}
      <section
        id="reglas"
        className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-6 border-t border-[#263554]"
      >
        <div>
          <h2 className="font-display text-base font-bold text-white">
            01. Elige y dibuja
          </h2>
          <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
            En tu turno escoges entre tres palabras del tema y la ilustras en el lienzo usando pincel, formas y bote de relleno.
          </p>
        </div>
        <div>
          <h2 className="font-display text-base font-bold text-white">
            02. Adivina con pistas
          </h2>
          <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
            Escribe tus intentos en Respuestas. Las letras se revelan poco a poco y te avisamos en privado si estás muy cerca.
          </p>
        </div>
        <div>
          <h2 className="font-display text-base font-bold text-white">
            03. Sube al podio
          </h2>
          <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
            Quien acierta primero suma más puntos y el dibujante gana bonificación por cada acierto hasta alcanzar la meta.
          </p>
        </div>
      </section>
    </main>
  );
}
