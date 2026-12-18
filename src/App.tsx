import { useEffect, useRef, useState } from 'react';
import type { AvatarId, RoomSettings } from './shared/types.ts';
import { useTrazoSocket } from './hooks/useTrazoSocket.ts';
import { LobbyView } from './components/LobbyView.tsx';
import { PracticeView } from './components/PracticeView.tsx';
import { GameRoomView } from './components/GameRoomView.tsx';

const STORAGE_NAME_KEY = 'trazo_player_name';
const STORAGE_AVATAR_KEY = 'trazo_player_avatar';

const DEFAULT_NAMES = ['Artista', 'Pincel', 'Bosquejo', 'Acuarela', 'Tinta'];

function getInitialName(): string {
  try {
    const saved = localStorage.getItem(STORAGE_NAME_KEY);
    if (saved && saved.trim()) return saved.slice(0, 18);
  } catch {
    // ignore
  }
  const base = DEFAULT_NAMES[Math.floor(Math.random() * DEFAULT_NAMES.length)];
  return `${base}${Math.floor(10 + Math.random() * 89)}`;
}

function getInitialAvatar(): AvatarId {
  try {
    const saved = localStorage.getItem(STORAGE_AVATAR_KEY) as AvatarId | null;
    if (saved) return saved;
  } catch {
    // ignore
  }
  const presets: AvatarId[] = ['fox', 'cat', 'frog', 'owl', 'panda', 'octopus'];
  return presets[Math.floor(Math.random() * presets.length)];
}

export default function App() {
  const {
    connected,
    clientId,
    rooms,
    room,
    chatEntries,
    guessEntries,
    errorMessage,
    clearError,
    send,
    createRoom,
    joinRoom,
    leaveRoom,
    registerDrawHandlers,
  } = useTrazoSocket();

  const [playerName, setPlayerName] = useState<string>(getInitialName);
  const [avatar, setAvatar] = useState<AvatarId>(getInitialAvatar);
  const [view, setView] = useState<'lobby' | 'practice'>('lobby');
  const [lobbyTab, setLobbyTab] = useState<'rooms' | 'create'>('rooms');

  const autoJoinedRef = useRef(false);

  const handlePlayerNameChange = (next: string) => {
    setPlayerName(next);
    try {
      localStorage.setItem(STORAGE_NAME_KEY, next);
    } catch {
      // ignore
    }
  };

  const handleAvatarChange = (next: AvatarId) => {
    setAvatar(next);
    try {
      localStorage.setItem(STORAGE_AVATAR_KEY, next);
    } catch {
      // ignore
    }
  };

  // Support invite links like ?room=XXXXX
  useEffect(() => {
    if (!connected || room || autoJoinedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('room');
    if (inviteCode && inviteCode.trim()) {
      autoJoinedRef.current = true;
      joinRoom(inviteCode.trim().toUpperCase(), playerName, avatar);
    }
  }, [connected, room, joinRoom, playerName, avatar]);

  // Keep URL query param synced with active room code
  useEffect(() => {
    const url = new URL(window.location.href);
    if (room) {
      url.searchParams.set('room', room.code);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  }, [room]);

  const handleQuickPlay = () => {
    const openRooms = rooms.filter((r) => r.playerCount < r.maxPlayers);
    // Prefer an active room that already has players waiting, otherwise first official room
    const withPlayers = openRooms.find((r) => r.playerCount > 0);
    const chosen = withPlayers ?? openRooms[0];
    if (chosen) {
      joinRoom(chosen.code, playerName, avatar);
    } else {
      createRoom(`Sala de ${playerName.trim() || 'Artista'}`, playerName, avatar, {
        theme: 'general',
        targetScore: 100,
        turnDuration: 80,
        maxPlayers: 10,
        isPrivate: false,
      });
    }
  };

  const handleCreateRoom = (roomName: string, settings: RoomSettings) => {
    createRoom(roomName, playerName, avatar, settings);
  };

  const handleJoinRoom = (code: string) => {
    joinRoom(code, playerName, avatar);
  };

  const handleScrollRules = () => {
    setView('lobby');
    setTimeout(() => {
      document.getElementById('reglas')?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  };

  if (room) {
    return (
      <GameRoomView
        room={room}
        clientId={clientId}
        chatEntries={chatEntries}
        guessEntries={guessEntries}
        errorMessage={errorMessage}
        send={send}
        onLeave={leaveRoom}
        onClearError={clearError}
        registerDrawHandlers={registerDrawHandlers}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#0F172A] text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="border-b border-[#263554] bg-[#131D33]/90 backdrop-blur-sm sticky top-0 z-20">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              setView('lobby');
              setLobbyTab('rooms');
            }}
            className="font-display text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#E0432D] rounded"
          >
            Trazo
          </button>

          {/* Zone 2: Concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <button
              type="button"
              onClick={() => {
                setView('lobby');
                setLobbyTab('rooms');
              }}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                view === 'lobby' && lobbyTab === 'rooms'
                  ? 'text-white underline underline-offset-8 decoration-[#E0432D] decoration-2'
                  : ''
              }`}
            >
              Salas públicas
            </button>
            <button
              type="button"
              onClick={() => {
                setView('lobby');
                setLobbyTab('create');
              }}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                view === 'lobby' && lobbyTab === 'create'
                  ? 'text-white underline underline-offset-8 decoration-[#E0432D] decoration-2'
                  : ''
              }`}
            >
              Crear sala
            </button>
            <button
              type="button"
              onClick={() => setView('practice')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                view === 'practice'
                  ? 'text-white underline underline-offset-8 decoration-[#E0432D] decoration-2'
                  : ''
              }`}
            >
              Pizarra libre
            </button>
            <button
              type="button"
              onClick={handleScrollRules}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Cómo jugar
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleQuickPlay}
              disabled={!connected}
              className="px-4 py-2 rounded-lg bg-[#E0432D] hover:bg-[#C93622] disabled:opacity-45 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Partida rápida
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Compact Secondary Nav */}
      <div className="flex md:hidden items-center justify-center gap-5 px-4 py-2.5 border-b border-[#263554] bg-[#111A2E] text-xs font-medium text-slate-300">
        <button
          type="button"
          onClick={() => {
            setView('lobby');
            setLobbyTab('rooms');
          }}
          className={`whitespace-nowrap shrink-0 ${view === 'lobby' && lobbyTab === 'rooms' ? 'text-white font-semibold' : ''}`}
        >
          Salas
        </button>
        <button
          type="button"
          onClick={() => {
            setView('lobby');
            setLobbyTab('create');
          }}
          className={`whitespace-nowrap shrink-0 ${view === 'lobby' && lobbyTab === 'create' ? 'text-white font-semibold' : ''}`}
        >
          Crear sala
        </button>
        <button
          type="button"
          onClick={() => setView('practice')}
          className={`whitespace-nowrap shrink-0 ${view === 'practice' ? 'text-white font-semibold' : ''}`}
        >
          Pizarra libre
        </button>
      </div>

      <div className="flex-1">
        {view === 'lobby' ? (
          <LobbyView
            connected={connected}
            rooms={rooms}
            playerName={playerName}
            avatar={avatar}
            activeTab={lobbyTab}
            errorMessage={errorMessage}
            onPlayerNameChange={handlePlayerNameChange}
            onAvatarChange={handleAvatarChange}
            onTabChange={setLobbyTab}
            onJoinRoom={handleJoinRoom}
            onCreateRoom={handleCreateRoom}
            onClearError={clearError}
          />
        ) : (
          <PracticeView />
        )}
      </div>

      <footer className="border-t border-[#263554] py-5 px-6 mt-auto">
        <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
          <span>Trazo · Dibujo y adivinanza multijugador</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setView('practice')}
              className="hover:text-slate-200 transition-colors"
            >
              Pizarra libre
            </button>
            <button
              type="button"
              onClick={() => {
                setView('lobby');
                setLobbyTab('create');
              }}
              className="hover:text-slate-200 transition-colors"
            >
              Crear sala privada
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
