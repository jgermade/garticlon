use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ThemeId {
    General,
    Animales,
    Comida,
    Objetos,
    Peliculas,
    Lugares,
    Profesiones,
    Deportes,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum RoomPhase {
    Lobby,
    ChoosingWord,
    Drawing,
    TurnReveal,
    Podium,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DrawTool {
    Brush,
    Eraser,
    Fill,
    Line,
    Rect,
    Circle,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DrawPoint {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DrawOperation {
    pub id: String,
    pub tool: DrawTool,
    pub color: String,
    pub size: u32,
    pub points: Vec<DrawPoint>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerInfo {
    pub id: String,
    pub name: String,
    pub avatar: String,
    pub score: u32,
    pub turn_points: u32,
    pub has_guessed: bool,
    pub guess_order: Option<u32>,
    pub is_host: bool,
    pub is_drawing: bool,
    pub connected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomSettings {
    pub theme: ThemeId,
    pub target_score: u32,
    pub turn_duration: u32,
    pub max_players: usize,
    pub is_private: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartialRoomSettings {
    pub theme: Option<ThemeId>,
    pub target_score: Option<u32>,
    pub turn_duration: Option<u32>,
    pub max_players: Option<usize>,
    pub is_private: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomSummary {
    pub code: String,
    pub name: String,
    pub theme: ThemeId,
    pub player_count: usize,
    pub max_players: usize,
    pub phase: RoomPhase,
    pub target_score: u32,
    pub is_official: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatEntry {
    pub id: String,
    pub channel: String,
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub player_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub player_name: Option<String>,
    pub text: String,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TurnGuesserSummary {
    pub player_id: String,
    pub player_name: String,
    pub points: u32,
    pub order: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TurnSummary {
    pub word: String,
    pub drawer_id: String,
    pub drawer_name: String,
    pub drawer_points: u32,
    pub guessers: Vec<TurnGuesserSummary>,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchDrawingSnapshot {
    pub id: String,
    pub word: String,
    pub drawer_name: String,
    pub data_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomStateSnapshot {
    pub code: String,
    pub name: String,
    pub is_official: bool,
    pub phase: RoomPhase,
    pub settings: RoomSettings,
    pub players: Vec<PlayerInfo>,
    pub drawer_id: Option<String>,
    pub round_number: u32,
    pub turn_ends_at: Option<u64>,
    pub server_now: u64,
    pub masked_word: Option<String>,
    pub word_length_groups: Vec<usize>,
    pub secret_word: Option<String>,
    pub word_choices: Vec<String>,
    pub hints_used: u32,
    pub max_hints: u32,
    pub skip_votes: usize,
    pub skip_votes_needed: usize,
    pub has_voted_skip: bool,
    pub turn_summary: Option<TurnSummary>,
    pub canvas_ops: Vec<DrawOperation>,
    pub gallery: Vec<MatchDrawingSnapshot>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type")]
pub enum ClientMessage {
    #[serde(rename = "lobby:subscribe")]
    LobbySubscribe,

    #[serde(rename = "room:create", rename_all = "camelCase")]
    RoomCreate {
        name: String,
        player_name: String,
        avatar: String,
        settings: RoomSettings,
    },

    #[serde(rename = "room:join", rename_all = "camelCase")]
    RoomJoin {
        code: String,
        player_name: String,
        avatar: String,
    },

    #[serde(rename = "room:leave")]
    RoomLeave,

    #[serde(rename = "room:update_settings")]
    RoomUpdateSettings { settings: PartialRoomSettings },

    #[serde(rename = "room:start")]
    RoomStart,

    #[serde(rename = "room:play_again")]
    RoomPlayAgain,

    #[serde(rename = "game:choose_word")]
    GameChooseWord { word: String },

    #[serde(rename = "game:request_hint")]
    GameRequestHint,

    #[serde(rename = "game:skip_turn")]
    GameSkipTurn,

    #[serde(rename = "game:vote_skip")]
    GameVoteSkip,

    #[serde(rename = "draw:stream_start", rename_all = "camelCase")]
    DrawStreamStart {
        stroke_id: String,
        tool: DrawTool,
        color: String,
        size: u32,
        point: DrawPoint,
    },

    #[serde(rename = "draw:stream_points", rename_all = "camelCase")]
    DrawStreamPoints {
        stroke_id: String,
        points: Vec<DrawPoint>,
    },

    #[serde(rename = "draw:commit")]
    DrawCommit { op: DrawOperation },

    #[serde(rename = "draw:undo")]
    DrawUndo,

    #[serde(rename = "draw:redo")]
    DrawRedo,

    #[serde(rename = "draw:clear")]
    DrawClear,

    #[serde(rename = "draw:snapshot", rename_all = "camelCase")]
    DrawSnapshot { data_url: String },

    #[serde(rename = "chat:guess")]
    ChatGuess { text: String },

    #[serde(rename = "chat:message")]
    ChatMessage { text: String },
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type")]
pub enum ServerMessage {
    #[serde(rename = "welcome", rename_all = "camelCase")]
    Welcome {
        client_id: String,
        rooms: Vec<RoomSummary>,
    },

    #[serde(rename = "lobby:rooms")]
    LobbyRooms { rooms: Vec<RoomSummary> },

    #[serde(rename = "room:joined")]
    RoomJoined {
        room: RoomStateSnapshot,
        chat: Vec<ChatEntry>,
        guesses: Vec<ChatEntry>,
    },

    #[serde(rename = "room:state")]
    RoomState { room: RoomStateSnapshot },

    #[serde(rename = "room:left")]
    RoomLeft,

    #[serde(rename = "room:error")]
    RoomError { message: String },

    #[serde(rename = "chat:entry")]
    ChatEntry { entry: ChatEntry },

    #[serde(rename = "draw:stream_start", rename_all = "camelCase")]
    DrawStreamStart {
        stroke_id: String,
        tool: DrawTool,
        color: String,
        size: u32,
        point: DrawPoint,
    },

    #[serde(rename = "draw:stream_points", rename_all = "camelCase")]
    DrawStreamPoints {
        stroke_id: String,
        points: Vec<DrawPoint>,
    },

    #[serde(rename = "draw:op")]
    DrawOp { op: DrawOperation },

    #[serde(rename = "draw:sync")]
    DrawSync { ops: Vec<DrawOperation> },

    #[serde(rename = "sound:cue")]
    SoundCue { cue: String },
}
