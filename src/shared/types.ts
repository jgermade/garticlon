export type ThemeId =
  | 'general'
  | 'animales'
  | 'comida'
  | 'objetos'
  | 'peliculas'
  | 'lugares'
  | 'profesiones'
  | 'deportes';

export type AvatarId =
  | 'fox'
  | 'cat'
  | 'frog'
  | 'owl'
  | 'panda'
  | 'octopus'
  | 'coral'
  | 'cobalt'
  | 'emerald'
  | 'amber'
  | 'plum'
  | 'slate';

export type RoomPhase =
  | 'LOBBY'
  | 'CHOOSING_WORD'
  | 'DRAWING'
  | 'TURN_REVEAL'
  | 'PODIUM';

export type DrawTool =
  | 'brush'
  | 'eraser'
  | 'fill'
  | 'line'
  | 'rect'
  | 'circle';

export interface DrawPoint {
  x: number;
  y: number;
}

export interface DrawOperation {
  id: string;
  tool: DrawTool;
  color: string;
  size: number;
  points: DrawPoint[];
}

export interface PlayerInfo {
  id: string;
  name: string;
  avatar: AvatarId;
  score: number;
  turnPoints: number;
  hasGuessed: boolean;
  guessOrder: number | null;
  isHost: boolean;
  isDrawing: boolean;
  connected: boolean;
}

export interface RoomSettings {
  theme: ThemeId;
  targetScore: number;
  turnDuration: number;
  maxPlayers: number;
  isPrivate: boolean;
}

export interface RoomSummary {
  code: string;
  name: string;
  theme: ThemeId;
  playerCount: number;
  maxPlayers: number;
  phase: RoomPhase;
  targetScore: number;
  isOfficial: boolean;
}

export interface ChatEntry {
  id: string;
  channel: 'guess' | 'chat';
  kind: 'message' | 'guess' | 'correct' | 'close' | 'system' | 'hint';
  playerId?: string;
  playerName?: string;
  text: string;
  timestamp: number;
}

export interface TurnSummary {
  word: string;
  drawerId: string;
  drawerName: string;
  drawerPoints: number;
  guessers: Array<{
    playerId: string;
    playerName: string;
    points: number;
    order: number;
  }>;
  reason: 'all_guessed' | 'time_up' | 'drawer_skipped' | 'vote_skip' | 'drawer_left';
}

export interface MatchDrawingSnapshot {
  id: string;
  word: string;
  drawerName: string;
  dataUrl: string;
}

export interface RoomStateSnapshot {
  code: string;
  name: string;
  isOfficial: boolean;
  phase: RoomPhase;
  settings: RoomSettings;
  players: PlayerInfo[];
  drawerId: string | null;
  roundNumber: number;
  turnEndsAt: number | null;
  serverNow: number;
  maskedWord: string | null;
  wordLengthGroups: number[];
  secretWord: string | null;
  wordChoices: string[];
  hintsUsed: number;
  maxHints: number;
  skipVotes: number;
  skipVotesNeeded: number;
  hasVotedSkip: boolean;
  turnSummary: TurnSummary | null;
  canvasOps: DrawOperation[];
  gallery: MatchDrawingSnapshot[];
}

export type ClientMessage =
  | { type: 'lobby:subscribe' }
  | {
      type: 'room:create';
      name: string;
      playerName: string;
      avatar: AvatarId;
      settings: RoomSettings;
    }
  | {
      type: 'room:join';
      code: string;
      playerName: string;
      avatar: AvatarId;
    }
  | { type: 'room:leave' }
  | { type: 'room:update_settings'; settings: Partial<RoomSettings> }
  | { type: 'room:start' }
  | { type: 'room:play_again' }
  | { type: 'game:choose_word'; word: string }
  | { type: 'game:request_hint' }
  | { type: 'game:skip_turn' }
  | { type: 'game:vote_skip' }
  | { type: 'draw:stream_start'; strokeId: string; tool: 'brush' | 'eraser'; color: string; size: number; point: DrawPoint }
  | { type: 'draw:stream_points'; strokeId: string; points: DrawPoint[] }
  | { type: 'draw:commit'; op: DrawOperation }
  | { type: 'draw:undo' }
  | { type: 'draw:redo' }
  | { type: 'draw:clear' }
  | { type: 'draw:snapshot'; dataUrl: string }
  | { type: 'chat:guess'; text: string }
  | { type: 'chat:message'; text: string };

export type ServerMessage =
  | { type: 'welcome'; clientId: string; rooms: RoomSummary[] }
  | { type: 'lobby:rooms'; rooms: RoomSummary[] }
  | { type: 'room:joined'; room: RoomStateSnapshot; chat: ChatEntry[]; guesses: ChatEntry[] }
  | { type: 'room:state'; room: RoomStateSnapshot }
  | { type: 'room:left' }
  | { type: 'room:error'; message: string }
  | { type: 'chat:entry'; entry: ChatEntry }
  | { type: 'draw:stream_start'; strokeId: string; tool: 'brush' | 'eraser'; color: string; size: number; point: DrawPoint }
  | { type: 'draw:stream_points'; strokeId: string; points: DrawPoint[] }
  | { type: 'draw:op'; op: DrawOperation }
  | { type: 'draw:sync'; ops: DrawOperation[] }
  | { type: 'sound:cue'; cue: 'turn_start' | 'correct' | 'close' | 'reveal' | 'podium' | 'hint' };

export const CANVAS_WIDTH = 800;
export const CANVAS_HEIGHT = 500;
