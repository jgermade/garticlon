use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rand::Rng;
use tokio::sync::mpsc::UnboundedSender;
use tokio::task::JoinHandle;
use uuid::Uuid;

use crate::protocol::{
    ChatEntry, ClientMessage, DrawOperation, DrawTool, MatchDrawingSnapshot, PartialRoomSettings,
    PlayerInfo, RoomPhase, RoomSettings, RoomStateSnapshot, RoomSummary, ServerMessage, ThemeId,
    TurnGuesserSummary, TurnSummary,
};
use crate::words::{is_close_guess, normalize_spanish, pick_word_choices};

const VALID_AVATARS: &[&str] = &[
    "fox", "cat", "frog", "owl", "panda", "octopus",
    "coral", "cobalt", "emerald", "amber", "plum", "slate",
];

pub type SharedGame = Arc<Mutex<GameServer>>;

pub struct ConnectedClient {
    pub tx: UnboundedSender<String>,
    pub room_code: Option<String>,
    pub subscribed_lobby: bool,
}

pub struct InternalPlayer {
    pub id: String,
    pub name: String,
    pub avatar: String,
    pub score: u32,
    pub turn_points: u32,
    pub has_guessed: bool,
    pub guess_order: Option<u32>,
}

pub struct InternalRoom {
    pub code: String,
    pub name: String,
    pub is_official: bool,
    pub phase: RoomPhase,
    pub phase_gen: u64,
    pub settings: RoomSettings,
    pub host_id: Option<String>,
    pub players: Vec<InternalPlayer>,
    pub drawer_order: Vec<String>,
    pub drawer_index: usize,
    pub drawer_id: Option<String>,
    pub round_number: u32,
    pub secret_word: Option<String>,
    pub word_choices: Vec<String>,
    pub revealed_indices: HashSet<usize>,
    pub hints_used: u32,
    pub max_hints: u32,
    pub turn_ends_at: Option<u64>,
    pub timers: Vec<JoinHandle<()>>,
    pub cleanup_timer: Option<JoinHandle<()>>,
    pub skip_votes: HashSet<String>,
    pub turn_summary: Option<TurnSummary>,
    pub used_words: HashSet<String>,
    pub canvas_ops: Vec<DrawOperation>,
    pub redo_stack: Vec<DrawOperation>,
    pub chat_log: Vec<ChatEntry>,
    pub guess_log: Vec<ChatEntry>,
    pub gallery: Vec<MatchDrawingSnapshot>,
}

impl InternalRoom {
    fn new(code: String, name: String, settings: RoomSettings, is_official: bool) -> Self {
        Self {
            code,
            name,
            is_official,
            phase: RoomPhase::Lobby,
            phase_gen: 0,
            settings,
            host_id: None,
            players: Vec::new(),
            drawer_order: Vec::new(),
            drawer_index: 0,
            drawer_id: None,
            round_number: 0,
            secret_word: None,
            word_choices: Vec::new(),
            revealed_indices: HashSet::new(),
            hints_used: 0,
            max_hints: 2,
            turn_ends_at: None,
            timers: Vec::new(),
            cleanup_timer: None,
            skip_votes: HashSet::new(),
            turn_summary: None,
            used_words: HashSet::new(),
            canvas_ops: Vec::new(),
            redo_stack: Vec::new(),
            chat_log: Vec::new(),
            guess_log: Vec::new(),
            gallery: Vec::new(),
        }
    }

    fn clear_timers(&mut self) {
        self.phase_gen = self.phase_gen.wrapping_add(1);
        for handle in self.timers.drain(..) {
            handle.abort();
        }
    }

    fn cancel_cleanup(&mut self) {
        if let Some(handle) = self.cleanup_timer.take() {
            handle.abort();
        }
    }

    fn can_draw(&self, client_id: &str) -> bool {
        if self.phase == RoomPhase::Lobby {
            return true;
        }
        self.phase == RoomPhase::Drawing && self.drawer_id.as_deref() == Some(client_id)
    }

    fn snapshot_for(&self, viewer_id: &str) -> RoomStateSnapshot {
        let is_drawer = self.drawer_id.as_deref() == Some(viewer_id);
        let viewer_guessed = self
            .players
            .iter()
            .find(|p| p.id == viewer_id)
            .map(|p| p.has_guessed)
            .unwrap_or(false);

        let can_see_secret = matches!(self.phase, RoomPhase::TurnReveal | RoomPhase::Podium)
            || (self.phase == RoomPhase::Drawing && (is_drawer || viewer_guessed));

        let non_drawer_count = self.players.len().saturating_sub(1).max(1);
        let skip_votes_needed = ((non_drawer_count as f64) * 0.6).ceil().max(1.0) as usize;

        let players: Vec<PlayerInfo> = self
            .players
            .iter()
            .map(|p| PlayerInfo {
                id: p.id.clone(),
                name: p.name.clone(),
                avatar: p.avatar.clone(),
                score: p.score,
                turn_points: p.turn_points,
                has_guessed: p.has_guessed,
                guess_order: p.guess_order,
                is_host: self.host_id.as_deref() == Some(p.id.as_str()),
                is_drawing: self.drawer_id.as_deref() == Some(p.id.as_str())
                    && matches!(self.phase, RoomPhase::Drawing | RoomPhase::ChoosingWord),
                connected: true,
            })
            .collect();

        let masked_word = if self.phase == RoomPhase::Drawing {
            self.secret_word
                .as_deref()
                .map(|w| build_masked_word(w, &self.revealed_indices))
        } else {
            None
        };

        let word_length_groups = self
            .secret_word
            .as_deref()
            .map(|w| w.split(' ').map(|part| part.chars().count()).collect())
            .unwrap_or_default();

        RoomStateSnapshot {
            code: self.code.clone(),
            name: self.name.clone(),
            is_official: self.is_official,
            phase: self.phase,
            settings: self.settings.clone(),
            players,
            drawer_id: self.drawer_id.clone(),
            round_number: self.round_number,
            turn_ends_at: self.turn_ends_at,
            server_now: now_ms(),
            masked_word,
            word_length_groups,
            secret_word: if can_see_secret {
                self.secret_word.clone()
            } else {
                None
            },
            word_choices: if self.phase == RoomPhase::ChoosingWord && is_drawer {
                self.word_choices.clone()
            } else {
                Vec::new()
            },
            hints_used: self.hints_used,
            max_hints: self.max_hints,
            skip_votes: self.skip_votes.len(),
            skip_votes_needed,
            has_voted_skip: self.skip_votes.contains(viewer_id),
            turn_summary: self.turn_summary.clone(),
            canvas_ops: self.canvas_ops.clone(),
            gallery: self.gallery.clone(),
        }
    }
}

pub struct GameServer {
    pub clients: HashMap<String, ConnectedClient>,
    pub rooms: HashMap<String, InternalRoom>,
}

impl GameServer {
    pub fn new() -> Self {
        let mut server = Self {
            clients: HashMap::new(),
            rooms: HashMap::new(),
        };
        server.seed_official_rooms();
        server
    }

    fn seed_official_rooms(&mut self) {
        let presets = [
            ("GEN01", "Sala General", ThemeId::General, 100, 80, 12),
            ("ANI02", "Reino Animal", ThemeId::Animales, 100, 80, 10),
            ("COM03", "Sabores del Mundo", ThemeId::Comida, 80, 75, 10),
            ("CIN04", "Cine y Fantasía", ThemeId::Peliculas, 100, 85, 10),
        ];
        for (code, name, theme, target_score, turn_duration, max_players) in presets {
            let room = InternalRoom::new(
                code.to_string(),
                name.to_string(),
                RoomSettings {
                    theme,
                    target_score,
                    turn_duration,
                    max_players,
                    is_private: false,
                },
                true,
            );
            self.rooms.insert(code.to_string(), room);
        }
    }

    pub fn public_room_summaries(&self) -> Vec<RoomSummary> {
        let mut list: Vec<RoomSummary> = self
            .rooms
            .values()
            .filter(|r| !r.settings.is_private)
            .map(|r| RoomSummary {
                code: r.code.clone(),
                name: r.name.clone(),
                theme: r.settings.theme,
                player_count: r.players.len(),
                max_players: r.settings.max_players,
                phase: r.phase,
                target_score: r.settings.target_score,
                is_official: r.is_official,
            })
            .collect();

        list.sort_by(|a, b| {
            b.is_official
                .cmp(&a.is_official)
                .then_with(|| b.player_count.cmp(&a.player_count))
                .then_with(|| a.name.cmp(&b.name))
        });
        list
    }

    fn send_to_client(&self, client_id: &str, msg: &ServerMessage) {
        if let Some(client) = self.clients.get(client_id) {
            if let Ok(json) = serde_json::to_string(msg) {
                let _ = client.tx.send(json);
            }
        }
    }

    fn broadcast_lobby(&self) {
        let msg = ServerMessage::LobbyRooms {
            rooms: self.public_room_summaries(),
        };
        let Ok(json) = serde_json::to_string(&msg) else {
            return;
        };
        for client in self.clients.values() {
            if client.subscribed_lobby && client.room_code.is_none() {
                let _ = client.tx.send(json.clone());
            }
        }
    }

    fn broadcast_room_state(&self, room_code: &str) {
        let Some(room) = self.rooms.get(room_code) else {
            return;
        };
        for player in &room.players {
            let snapshot = room.snapshot_for(&player.id);
            self.send_to_client(&player.id, &ServerMessage::RoomState { room: snapshot });
        }
    }

    fn broadcast_room_msg(
        &self,
        room_code: &str,
        msg: &ServerMessage,
        exclude_client: Option<&str>,
    ) {
        let Some(room) = self.rooms.get(room_code) else {
            return;
        };
        let Ok(json) = serde_json::to_string(msg) else {
            return;
        };
        for player in &room.players {
            if exclude_client == Some(player.id.as_str()) {
                continue;
            }
            if let Some(client) = self.clients.get(&player.id) {
                let _ = client.tx.send(json.clone());
            }
        }
    }

    fn append_chat(&mut self, room_code: &str, entry: ChatEntry) {
        if let Some(room) = self.rooms.get_mut(room_code) {
            let log = if entry.channel == "guess" {
                &mut room.guess_log
            } else {
                &mut room.chat_log
            };
            log.push(entry.clone());
            if log.len() > 80 {
                log.remove(0);
            }
        }
        self.broadcast_room_msg(room_code, &ServerMessage::ChatEntry { entry }, None);
    }

    fn generate_room_code(&self) -> String {
        const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let mut rng = rand::rng();
        for _ in 0..24 {
            let code: String = (0..5)
                .map(|_| ALPHABET[rng.random_range(0..ALPHABET.len())] as char)
                .collect();
            if !self.rooms.contains_key(&code) {
                return code;
            }
        }
        random_id()[..5].to_uppercase()
    }
}

pub fn register_client(shared: &SharedGame, tx: UnboundedSender<String>) -> String {
    let client_id = random_id();
    let mut server = shared.lock().unwrap();
    let rooms = server.public_room_summaries();
    server.clients.insert(
        client_id.clone(),
        ConnectedClient {
            tx,
            room_code: None,
            subscribed_lobby: true,
        },
    );
    server.send_to_client(
        &client_id,
        &ServerMessage::Welcome {
            client_id: client_id.clone(),
            rooms,
        },
    );
    client_id
}

pub fn unregister_client(shared: &SharedGame, client_id: &str) {
    let mut server = shared.lock().unwrap();
    remove_client_from_room(shared, &mut server, client_id);
    server.clients.remove(client_id);
}

pub fn handle_client_message(shared: &SharedGame, client_id: &str, msg: ClientMessage) {
    let mut server = shared.lock().unwrap();
    match msg {
        ClientMessage::LobbySubscribe => {
            if let Some(client) = server.clients.get_mut(client_id) {
                client.subscribed_lobby = true;
            }
            let rooms = server.public_room_summaries();
            server.send_to_client(client_id, &ServerMessage::LobbyRooms { rooms });
        }

        ClientMessage::RoomCreate {
            name,
            player_name,
            avatar,
            settings,
        } => {
            let code = server.generate_room_code();
            let safe_player = sanitize_text(&player_name, "Artista", 18);
            let safe_room_name = sanitize_text(&name, &format!("Sala de {safe_player}"), 28);
            let clamped = RoomSettings {
                theme: settings.theme,
                target_score: settings.target_score.clamp(40, 240),
                turn_duration: settings.turn_duration.clamp(45, 150),
                max_players: settings.max_players.clamp(2, 16),
                is_private: settings.is_private,
            };
            let room = InternalRoom::new(code.clone(), safe_room_name, clamped, false);
            server.rooms.insert(code.clone(), room);
            join_room(shared, &mut server, client_id, &code, &player_name, &avatar);
        }

        ClientMessage::RoomJoin {
            code,
            player_name,
            avatar,
        } => {
            let normalized_code = code.trim().to_uppercase();
            if !server.rooms.contains_key(&normalized_code) {
                server.send_to_client(
                    client_id,
                    &ServerMessage::RoomError {
                        message: format!(
                            "No se encontró ninguna sala con el código \"{normalized_code}\"."
                        ),
                    },
                );
                return;
            }
            join_room(
                shared,
                &mut server,
                client_id,
                &normalized_code,
                &player_name,
                &avatar,
            );
        }

        ClientMessage::RoomLeave => {
            remove_client_from_room(shared, &mut server, client_id);
            server.send_to_client(client_id, &ServerMessage::RoomLeft);
            let rooms = server.public_room_summaries();
            server.send_to_client(client_id, &ServerMessage::LobbyRooms { rooms });
        }

        ClientMessage::RoomUpdateSettings { settings } => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            apply_settings_update(&mut server, &code, client_id, settings);
        }

        ClientMessage::RoomStart => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            let can_start = server.rooms.get(&code).map(|r| {
                (
                    r.host_id.as_deref() == Some(client_id),
                    r.phase == RoomPhase::Lobby,
                    r.players.len(),
                )
            });
            let Some((is_host, is_lobby, count)) = can_start else {
                return;
            };
            if !is_host || !is_lobby {
                return;
            }
            if count < 2 {
                server.send_to_client(
                    client_id,
                    &ServerMessage::RoomError {
                        message: "Invita al menos a 1 jugador más (o abre otra pestaña) para comenzar la partida.".to_string(),
                    },
                );
                return;
            }
            if let Some(room) = server.rooms.get_mut(&code) {
                room.round_number = 0;
                room.gallery.clear();
                room.used_words.clear();
                room.drawer_order = room.players.iter().map(|p| p.id.clone()).collect();
                room.drawer_index = 0;
                for p in &mut room.players {
                    p.score = 0;
                    p.turn_points = 0;
                    p.has_guessed = false;
                    p.guess_order = None;
                }
            }
            begin_word_choice(shared, &mut server, &code);
        }

        ClientMessage::RoomPlayAgain => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            let allowed = server
                .rooms
                .get(&code)
                .map(|r| r.host_id.as_deref() == Some(client_id) && r.phase == RoomPhase::Podium)
                .unwrap_or(false);
            if allowed {
                reset_room_to_lobby(&mut server, &code);
            }
        }

        ClientMessage::GameChooseWord { word } => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            let chosen = server.rooms.get(&code).and_then(|r| {
                if r.phase == RoomPhase::ChoosingWord && r.drawer_id.as_deref() == Some(client_id) {
                    if r.word_choices.contains(&word) {
                        Some(word)
                    } else {
                        r.word_choices.first().cloned()
                    }
                } else {
                    None
                }
            });
            if let Some(chosen_word) = chosen {
                start_drawing_turn(shared, &mut server, &code, chosen_word);
            }
        }

        ClientMessage::GameRequestHint => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            let allowed = server
                .rooms
                .get(&code)
                .map(|r| {
                    r.phase == RoomPhase::Drawing
                        && r.drawer_id.as_deref() == Some(client_id)
                        && r.hints_used < r.max_hints
                })
                .unwrap_or(false);
            if allowed && reveal_one_letter(&mut server, &code, true) {
                if let Some(room) = server.rooms.get_mut(&code) {
                    room.hints_used += 1;
                }
                server.broadcast_room_state(&code);
            }
        }

        ClientMessage::GameSkipTurn => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            let allowed = server
                .rooms
                .get(&code)
                .map(|r| r.phase == RoomPhase::Drawing && r.drawer_id.as_deref() == Some(client_id))
                .unwrap_or(false);
            if allowed {
                finish_turn(shared, &mut server, &code, "drawer_skipped");
            }
        }

        ClientMessage::GameVoteSkip => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            let should_skip = if let Some(room) = server.rooms.get_mut(&code) {
                if room.phase != RoomPhase::Drawing || room.drawer_id.as_deref() == Some(client_id) {
                    return;
                }
                room.skip_votes.insert(client_id.to_string());
                let non_drawers = room.players.len().saturating_sub(1).max(1);
                let needed = ((non_drawers as f64) * 0.6).ceil().max(1.0) as usize;
                room.skip_votes.len() >= needed
            } else {
                return;
            };
            if should_skip {
                finish_turn(shared, &mut server, &code, "vote_skip");
            } else {
                server.broadcast_room_state(&code);
            }
        }

        ClientMessage::DrawStreamStart {
            stroke_id,
            tool,
            color,
            size,
            point,
        } => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            if !matches!(tool, DrawTool::Brush | DrawTool::Eraser) {
                return;
            }
            if !server
                .rooms
                .get(&code)
                .map(|r| r.can_draw(client_id))
                .unwrap_or(false)
            {
                return;
            }
            server.broadcast_room_msg(
                &code,
                &ServerMessage::DrawStreamStart {
                    stroke_id,
                    tool,
                    color: color.chars().take(20).collect(),
                    size: size.clamp(1, 48),
                    point,
                },
                Some(client_id),
            );
        }

        ClientMessage::DrawStreamPoints { stroke_id, points } => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            if points.is_empty() {
                return;
            }
            if !server
                .rooms
                .get(&code)
                .map(|r| r.can_draw(client_id))
                .unwrap_or(false)
            {
                return;
            }
            server.broadcast_room_msg(
                &code,
                &ServerMessage::DrawStreamPoints {
                    stroke_id,
                    points: points.into_iter().take(64).collect(),
                },
                Some(client_id),
            );
        }

        ClientMessage::DrawCommit { op } => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            let sanitized = DrawOperation {
                id: op.id.chars().take(64).collect(),
                tool: op.tool,
                color: op.color.chars().take(20).collect(),
                size: op.size.clamp(1, 48),
                points: op.points.into_iter().take(2000).collect(),
            };
            let committed = if let Some(room) = server.rooms.get_mut(&code) {
                if !room.can_draw(client_id) {
                    return;
                }
                // Idempotent check
                if room.canvas_ops.iter().any(|o| o.id == sanitized.id) {
                    return;
                }
                if room.canvas_ops.len() > 400 {
                    room.canvas_ops.remove(0);
                }
                room.canvas_ops.push(sanitized.clone());
                room.redo_stack.clear();
                true
            } else {
                false
            };
            if committed {
                server.broadcast_room_msg(
                    &code,
                    &ServerMessage::DrawOp { op: sanitized },
                    Some(client_id),
                );
            }
        }

        ClientMessage::DrawUndo => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            let ops = if let Some(room) = server.rooms.get_mut(&code) {
                if !room.can_draw(client_id) || room.canvas_ops.is_empty() {
                    return;
                }
                if let Some(popped) = room.canvas_ops.pop() {
                    room.redo_stack.push(popped);
                }
                room.canvas_ops.clone()
            } else {
                return;
            };
            server.broadcast_room_msg(&code, &ServerMessage::DrawSync { ops }, None);
        }

        ClientMessage::DrawRedo => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            let ops = if let Some(room) = server.rooms.get_mut(&code) {
                if !room.can_draw(client_id) || room.redo_stack.is_empty() {
                    return;
                }
                if let Some(restored) = room.redo_stack.pop() {
                    room.canvas_ops.push(restored);
                }
                room.canvas_ops.clone()
            } else {
                return;
            };
            server.broadcast_room_msg(&code, &ServerMessage::DrawSync { ops }, None);
        }

        ClientMessage::DrawClear => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            if let Some(room) = server.rooms.get_mut(&code) {
                if !room.can_draw(client_id) {
                    return;
                }
                room.canvas_ops.clear();
                room.redo_stack.clear();
            } else {
                return;
            }
            server.broadcast_room_msg(&code, &ServerMessage::DrawSync { ops: Vec::new() }, None);
        }

        ClientMessage::DrawSnapshot { data_url } => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            if !data_url.starts_with("data:image/") || data_url.len() > 250_000 {
                return;
            }
            if let Some(room) = server.rooms.get_mut(&code) {
                if room.drawer_id.as_deref() != Some(client_id) {
                    return;
                }
                let word = room
                    .secret_word
                    .clone()
                    .or_else(|| room.turn_summary.as_ref().map(|s| s.word.clone()))
                    .unwrap_or_default();
                if word.is_empty() {
                    return;
                }
                let drawer_name = room
                    .players
                    .iter()
                    .find(|p| p.id == client_id)
                    .map(|p| p.name.clone())
                    .unwrap_or_else(|| "Artista".to_string());
                let snap_id = format!("r{}", room.round_number);
                if !room.gallery.iter().any(|g| g.id == snap_id) {
                    room.gallery.push(MatchDrawingSnapshot {
                        id: snap_id,
                        word,
                        drawer_name,
                        data_url,
                    });
                    if room.gallery.len() > 12 {
                        room.gallery.remove(0);
                    }
                }
            }
        }

        ClientMessage::ChatGuess { text } => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            handle_guess(shared, &mut server, &code, client_id, &text);
        }

        ClientMessage::ChatMessage { text } => {
            let Some(code) = client_room_code(&server, client_id) else {
                return;
            };
            handle_chat_message(&mut server, &code, client_id, &text);
        }
    }
}

fn client_room_code(server: &GameServer, client_id: &str) -> Option<String> {
    server.clients.get(client_id)?.room_code.clone()
}

fn apply_settings_update(
    server: &mut GameServer,
    code: &str,
    client_id: &str,
    patch: PartialRoomSettings,
) {
    let updated = if let Some(room) = server.rooms.get_mut(code) {
        if room.host_id.as_deref() != Some(client_id) || room.phase != RoomPhase::Lobby {
            return;
        }
        if let Some(theme) = patch.theme {
            room.settings.theme = theme;
        }
        if let Some(target_score) = patch.target_score {
            room.settings.target_score = target_score.clamp(40, 240);
        }
        if let Some(turn_duration) = patch.turn_duration {
            room.settings.turn_duration = turn_duration.clamp(45, 150);
        }
        if let Some(max_players) = patch.max_players {
            let min_p = room.players.len().max(2);
            room.settings.max_players = max_players.clamp(min_p, 16);
        }
        if let Some(is_private) = patch.is_private {
            if !room.is_official {
                room.settings.is_private = is_private;
            }
        }
        true
    } else {
        false
    };
    if updated {
        server.broadcast_room_state(code);
        server.broadcast_lobby();
    }
}

fn join_room(
    shared: &SharedGame,
    server: &mut GameServer,
    client_id: &str,
    code: &str,
    raw_name: &str,
    raw_avatar: &str,
) {
    if client_room_code(server, client_id).is_some() {
        remove_client_from_room(shared, server, client_id);
    }

    let is_full = server
        .rooms
        .get(code)
        .map(|r| r.players.len() >= r.settings.max_players)
        .unwrap_or(true);
    if is_full {
        server.send_to_client(
            client_id,
            &ServerMessage::RoomError {
                message: "La sala está llena.".to_string(),
            },
        );
        return;
    }

    let base_name = sanitize_text(raw_name, "Artista", 18);
    let avatar = if VALID_AVATARS.contains(&raw_avatar) {
        raw_avatar.to_string()
    } else {
        "fox".to_string()
    };

    let (final_name, snapshot, chat_log, guess_log) = {
        let Some(room) = server.rooms.get_mut(code) else {
            return;
        };
        room.cancel_cleanup();

        let mut candidate = base_name.clone();
        let mut suffix = 2u32;
        while room
            .players
            .iter()
            .any(|p| p.name.to_lowercase() == candidate.to_lowercase())
        {
            let truncated: String = base_name.chars().take(15).collect();
            candidate = format!("{truncated} {suffix}");
            suffix += 1;
        }

        room.players.push(InternalPlayer {
            id: client_id.to_string(),
            name: candidate.clone(),
            avatar,
            score: 0,
            turn_points: 0,
            has_guessed: false,
            guess_order: None,
        });
        if room.host_id.is_none() {
            room.host_id = Some(client_id.to_string());
        }

        (
            candidate,
            room.snapshot_for(client_id),
            room.chat_log.clone(),
            room.guess_log.clone(),
        )
    };

    if let Some(client) = server.clients.get_mut(client_id) {
        client.room_code = Some(code.to_string());
    }

    server.send_to_client(
        client_id,
        &ServerMessage::RoomJoined {
            room: snapshot,
            chat: chat_log,
            guesses: guess_log,
        },
    );

    server.append_chat(
        code,
        ChatEntry {
            id: random_id(),
            channel: "chat".to_string(),
            kind: "system".to_string(),
            player_id: None,
            player_name: None,
            text: format!("{final_name} se unió a la sala."),
            timestamp: now_ms(),
        },
    );

    server.broadcast_room_state(code);
    server.broadcast_lobby();
}

fn remove_client_from_room(shared: &SharedGame, server: &mut GameServer, client_id: &str) {
    let Some(code) = server
        .clients
        .get_mut(client_id)
        .and_then(|c| c.room_code.take())
    else {
        return;
    };

    let mut removed_name: Option<String> = None;
    let mut new_host_name: Option<String> = None;
    let mut is_empty = false;
    let is_official: bool;
    let mut reset_needed = false;
    let mut drawer_left = false;
    let mut all_remaining_guessed = false;

    if let Some(room) = server.rooms.get_mut(&code) {
        if let Some(idx) = room.players.iter().position(|p| p.id == client_id) {
            let removed = room.players.remove(idx);
            removed_name = Some(removed.name);
        }
        room.skip_votes.remove(client_id);
        is_official = room.is_official;

        if room.players.is_empty() {
            room.clear_timers();
            room.host_id = None;
            is_empty = true;
            if !room.is_official {
                let shared_clone = Arc::clone(shared);
                let code_clone = code.clone();
                room.cleanup_timer = Some(tokio::spawn(async move {
                    tokio::time::sleep(Duration::from_secs(20)).await;
                    let mut srv = shared_clone.lock().unwrap();
                    let should_remove = srv
                        .rooms
                        .get(&code_clone)
                        .map(|r| r.players.is_empty() && !r.is_official)
                        .unwrap_or(false);
                    if should_remove {
                        srv.rooms.remove(&code_clone);
                        srv.broadcast_lobby();
                    }
                }));
            }
        } else {
            if room.host_id.as_deref() == Some(client_id) {
                room.host_id = Some(room.players[0].id.clone());
                new_host_name = Some(room.players[0].name.clone());
            }

            if room.players.len() < 2
                && !matches!(room.phase, RoomPhase::Lobby | RoomPhase::Podium)
            {
                reset_needed = true;
            } else if matches!(room.phase, RoomPhase::Drawing | RoomPhase::ChoosingWord)
                && room.drawer_id.as_deref() == Some(client_id)
            {
                drawer_left = true;
            } else if room.phase == RoomPhase::Drawing {
                let remaining = room
                    .players
                    .iter()
                    .filter(|p| room.drawer_id.as_deref() != Some(p.id.as_str()) && !p.has_guessed)
                    .count();
                if remaining == 0 && room.players.len() >= 2 {
                    all_remaining_guessed = true;
                }
            }
        }
    } else {
        return;
    }

    if let Some(name) = removed_name {
        server.append_chat(
            &code,
            ChatEntry {
                id: random_id(),
                channel: "chat".to_string(),
                kind: "system".to_string(),
                player_id: None,
                player_name: None,
                text: format!("{name} salió de la sala."),
                timestamp: now_ms(),
            },
        );
    }

    if is_empty {
        if is_official {
            reset_room_to_lobby(server, &code);
        } else {
            server.broadcast_lobby();
        }
        return;
    }

    if let Some(host_name) = new_host_name {
        server.append_chat(
            &code,
            ChatEntry {
                id: random_id(),
                channel: "chat".to_string(),
                kind: "system".to_string(),
                player_id: None,
                player_name: None,
                text: format!("{host_name} es ahora el anfitrión."),
                timestamp: now_ms(),
            },
        );
    }

    if reset_needed {
        reset_room_to_lobby(server, &code);
        return;
    }

    if drawer_left {
        finish_turn(shared, server, &code, "drawer_left");
        server.broadcast_lobby();
        return;
    }

    if all_remaining_guessed {
        finish_turn(shared, server, &code, "all_guessed");
        server.broadcast_lobby();
        return;
    }

    server.broadcast_room_state(&code);
    server.broadcast_lobby();
}

fn reset_room_to_lobby(server: &mut GameServer, code: &str) {
    if let Some(room) = server.rooms.get_mut(code) {
        room.clear_timers();
        room.phase = RoomPhase::Lobby;
        room.drawer_id = None;
        room.drawer_order.clear();
        room.drawer_index = 0;
        room.round_number = 0;
        room.secret_word = None;
        room.word_choices.clear();
        room.revealed_indices.clear();
        room.hints_used = 0;
        room.turn_ends_at = None;
        room.skip_votes.clear();
        room.turn_summary = None;
        room.used_words.clear();
        room.canvas_ops.clear();
        room.redo_stack.clear();
        room.gallery.clear();
        for p in &mut room.players {
            p.score = 0;
            p.turn_points = 0;
            p.has_guessed = false;
            p.guess_order = None;
        }
    }
    server.broadcast_room_msg(code, &ServerMessage::DrawSync { ops: Vec::new() }, None);
    server.broadcast_room_state(code);
    server.broadcast_lobby();
}

fn begin_word_choice(shared: &SharedGame, server: &mut GameServer, code: &str) {
    let player_count = server.rooms.get(code).map(|r| r.players.len()).unwrap_or(0);
    if player_count < 2 {
        reset_room_to_lobby(server, code);
        return;
    }

    let phase_gen = {
        let Some(room) = server.rooms.get_mut(code) else {
            return;
        };
        room.clear_timers();

        let active_ids: HashSet<String> = room.players.iter().map(|p| p.id.clone()).collect();
        room.drawer_order.retain(|id| active_ids.contains(id));
        for p in &room.players {
            if !room.drawer_order.contains(&p.id) {
                room.drawer_order.push(p.id.clone());
            }
        }

        if room.drawer_index >= room.drawer_order.len() {
            room.drawer_index = 0;
        }
        let next_drawer = room.drawer_order[room.drawer_index].clone();
        room.drawer_index = (room.drawer_index + 1) % room.drawer_order.len();
        room.drawer_id = Some(next_drawer);
        room.round_number += 1;
        room.phase = RoomPhase::ChoosingWord;
        room.secret_word = None;
        room.word_choices = pick_word_choices(room.settings.theme, &room.used_words, 3);
        room.revealed_indices.clear();
        room.hints_used = 0;
        room.skip_votes.clear();
        room.turn_summary = None;
        room.canvas_ops.clear();
        room.redo_stack.clear();
        room.turn_ends_at = Some(now_ms() + 14_000);
        room.phase_gen
    };

    let shared_clone = Arc::clone(shared);
    let code_clone = code.to_string();
    let timer = tokio::spawn(async move {
        tokio::time::sleep(Duration::from_secs(14)).await;
        let mut srv = shared_clone.lock().unwrap();
        let auto_word = srv.rooms.get(&code_clone).and_then(|r| {
            if r.phase == RoomPhase::ChoosingWord && r.phase_gen == phase_gen && !r.word_choices.is_empty() {
                let mut rng = rand::rng();
                Some(r.word_choices[rng.random_range(0..r.word_choices.len())].clone())
            } else {
                None
            }
        });
        if let Some(word) = auto_word {
            start_drawing_turn(&shared_clone, &mut srv, &code_clone, word);
        }
    });

    if let Some(room) = server.rooms.get_mut(code) {
        room.timers.push(timer);
    }

    server.broadcast_room_msg(code, &ServerMessage::DrawSync { ops: Vec::new() }, None);
    server.broadcast_room_state(code);
    server.broadcast_lobby();
}

fn start_drawing_turn(
    shared: &SharedGame,
    server: &mut GameServer,
    code: &str,
    chosen_word: String,
) {
    let (drawer_name, duration_ms, phase_gen) = {
        let Some(room) = server.rooms.get_mut(code) else {
            return;
        };
        room.clear_timers();
        room.phase = RoomPhase::Drawing;
        room.secret_word = Some(chosen_word.clone());
        room.used_words.insert(chosen_word);
        room.word_choices.clear();
        room.revealed_indices.clear();
        room.hints_used = 0;
        room.skip_votes.clear();
        room.turn_summary = None;
        room.canvas_ops.clear();
        room.redo_stack.clear();
        for p in &mut room.players {
            p.turn_points = 0;
            p.has_guessed = false;
            p.guess_order = None;
        }
        let dur_ms = (room.settings.turn_duration as u64) * 1000;
        room.turn_ends_at = Some(now_ms() + dur_ms);
        let name = room
            .players
            .iter()
            .find(|p| room.drawer_id.as_deref() == Some(p.id.as_str()))
            .map(|p| p.name.clone())
            .unwrap_or_else(|| "Alguien".to_string());
        (name, dur_ms, room.phase_gen)
    };

    // Progressive automatic hints at 45% and 72% elapsed
    for ratio in [0.45f64, 0.72f64] {
        let shared_clone = Arc::clone(shared);
        let code_clone = code.to_string();
        let delay = Duration::from_millis((duration_ms as f64 * ratio) as u64);
        let handle = tokio::spawn(async move {
            tokio::time::sleep(delay).await;
            let mut srv = shared_clone.lock().unwrap();
            let active = srv
                .rooms
                .get(&code_clone)
                .map(|r| r.phase == RoomPhase::Drawing && r.phase_gen == phase_gen)
                .unwrap_or(false);
            if active {
                reveal_one_letter(&mut srv, &code_clone, true);
            }
        });
        if let Some(room) = server.rooms.get_mut(code) {
            room.timers.push(handle);
        }
    }

    // Turn expiration timer
    let shared_clone = Arc::clone(shared);
    let code_clone = code.to_string();
    let end_handle = tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(duration_ms)).await;
        let mut srv = shared_clone.lock().unwrap();
        let active = srv
            .rooms
            .get(&code_clone)
            .map(|r| r.phase == RoomPhase::Drawing && r.phase_gen == phase_gen)
            .unwrap_or(false);
        if active {
            finish_turn(&shared_clone, &mut srv, &code_clone, "time_up");
        }
    });
    if let Some(room) = server.rooms.get_mut(code) {
        room.timers.push(end_handle);
    }

    server.broadcast_room_msg(code, &ServerMessage::DrawSync { ops: Vec::new() }, None);
    server.broadcast_room_msg(
        code,
        &ServerMessage::SoundCue {
            cue: "turn_start".to_string(),
        },
        None,
    );
    server.append_chat(
        code,
        ChatEntry {
            id: random_id(),
            channel: "guess".to_string(),
            kind: "system".to_string(),
            player_id: None,
            player_name: None,
            text: format!("{drawer_name} está dibujando. ¡Adivina la palabra!"),
            timestamp: now_ms(),
        },
    );
    server.broadcast_room_state(code);
}

fn reveal_one_letter(server: &mut GameServer, code: &str, announce: bool) -> bool {
    let revealed = if let Some(room) = server.rooms.get_mut(code) {
        let Some(word) = room.secret_word.as_deref() else {
            return false;
        };
        let mut candidates = Vec::new();
        let mut letter_count = 0usize;
        for (i, ch) in word.chars().enumerate() {
            if ch != ' ' && ch != '-' {
                letter_count += 1;
                if !room.revealed_indices.contains(&i) {
                    candidates.push(i);
                }
            }
        }
        let max_reveal = ((letter_count as f64) * 0.45).floor().max(1.0) as usize;
        if room.revealed_indices.len() >= max_reveal || candidates.len() <= 1 {
            return false;
        }
        let mut rng = rand::rng();
        let pick = candidates[rng.random_range(0..candidates.len())];
        room.revealed_indices.insert(pick);
        true
    } else {
        false
    };

    if revealed {
        if announce {
            server.append_chat(
                code,
                ChatEntry {
                    id: random_id(),
                    channel: "guess".to_string(),
                    kind: "hint".to_string(),
                    player_id: None,
                    player_name: None,
                    text: "Se ha revelado una letra de pista.".to_string(),
                    timestamp: now_ms(),
                },
            );
        }
        server.broadcast_room_msg(
            code,
            &ServerMessage::SoundCue {
                cue: "hint".to_string(),
            },
            None,
        );
        server.broadcast_room_state(code);
    }
    revealed
}

fn finish_turn(shared: &SharedGame, server: &mut GameServer, code: &str, reason: &str) {
    let (revealed_word, phase_gen) = {
        let Some(room) = server.rooms.get_mut(code) else {
            return;
        };
        if !matches!(room.phase, RoomPhase::Drawing | RoomPhase::ChoosingWord) {
            return;
        }
        room.clear_timers();

        let mut guessers: Vec<TurnGuesserSummary> = room
            .players
            .iter()
            .filter(|p| p.has_guessed && p.guess_order.is_some())
            .map(|p| TurnGuesserSummary {
                player_id: p.id.clone(),
                player_name: p.name.clone(),
                points: p.turn_points,
                order: p.guess_order.unwrap_or(1),
            })
            .collect();
        guessers.sort_by_key(|g| g.order);

        let eligible_guessers = room
            .players
            .iter()
            .filter(|p| room.drawer_id.as_deref() != Some(p.id.as_str()))
            .count();

        if eligible_guessers > 0 && guessers.len() == eligible_guessers {
            if let Some(drawer) = room
                .players
                .iter_mut()
                .find(|p| room.drawer_id.as_deref() == Some(p.id.as_str()))
            {
                drawer.score += 3;
                drawer.turn_points += 3;
            }
        }

        let (drawer_name, drawer_points) = room
            .players
            .iter()
            .find(|p| room.drawer_id.as_deref() == Some(p.id.as_str()))
            .map(|p| (p.name.clone(), p.turn_points))
            .unwrap_or_else(|| ("Dibujante".to_string(), 0));

        let word = room.secret_word.clone().unwrap_or_default();
        room.turn_summary = Some(TurnSummary {
            word: word.clone(),
            drawer_id: room.drawer_id.clone().unwrap_or_default(),
            drawer_name,
            drawer_points,
            guessers,
            reason: reason.to_string(),
        });
        room.phase = RoomPhase::TurnReveal;
        room.turn_ends_at = Some(now_ms() + 5500);
        (word, room.phase_gen)
    };

    if !revealed_word.is_empty() {
        server.append_chat(
            code,
            ChatEntry {
                id: random_id(),
                channel: "guess".to_string(),
                kind: "system".to_string(),
                player_id: None,
                player_name: None,
                text: format!("La palabra era \"{}\".", revealed_word.to_uppercase()),
                timestamp: now_ms(),
            },
        );
    }

    server.broadcast_room_msg(
        code,
        &ServerMessage::SoundCue {
            cue: "reveal".to_string(),
        },
        None,
    );
    server.broadcast_room_state(code);

    let shared_clone = Arc::clone(shared);
    let code_clone = code.to_string();
    let handle = tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(5500)).await;
        let mut srv = shared_clone.lock().unwrap();
        let matches_gen = srv
            .rooms
            .get(&code_clone)
            .map(|r| r.phase == RoomPhase::TurnReveal && r.phase_gen == phase_gen)
            .unwrap_or(false);
        if matches_gen {
            advance_after_reveal(&shared_clone, &mut srv, &code_clone);
        }
    });

    if let Some(room) = server.rooms.get_mut(code) {
        room.timers.push(handle);
    }
}

fn advance_after_reveal(shared: &SharedGame, server: &mut GameServer, code: &str) {
    let outcome = server.rooms.get(code).map(|r| {
        if r.players.len() < 2 {
            0
        } else if r.players.iter().any(|p| p.score >= r.settings.target_score) {
            1
        } else {
            2
        }
    });

    match outcome {
        Some(0) => {
            server.append_chat(
                code,
                ChatEntry {
                    id: random_id(),
                    channel: "chat".to_string(),
                    kind: "system".to_string(),
                    player_id: None,
                    player_name: None,
                    text: "Se necesitan al menos 2 jugadores para continuar la partida.".to_string(),
                    timestamp: now_ms(),
                },
            );
            reset_room_to_lobby(server, code);
        }
        Some(1) => {
            if let Some(room) = server.rooms.get_mut(code) {
                room.clear_timers();
                room.phase = RoomPhase::Podium;
                room.drawer_id = None;
                room.turn_ends_at = None;
            }
            server.broadcast_room_msg(
                code,
                &ServerMessage::SoundCue {
                    cue: "podium".to_string(),
                },
                None,
            );
            server.broadcast_room_state(code);
            server.broadcast_lobby();
        }
        Some(2) => {
            begin_word_choice(shared, server, code);
        }
        _ => {}
    }
}

fn handle_guess(
    shared: &SharedGame,
    server: &mut GameServer,
    code: &str,
    client_id: &str,
    raw_text: &str,
) {
    let text: String = raw_text.trim().chars().take(120).collect();
    if text.is_empty() {
        return;
    }

    let Some((player_name, phase, secret_word, is_drawer, already_guessed)) =
        server.rooms.get(code).and_then(|r| {
            let p = r.players.iter().find(|p| p.id == client_id)?;
            Some((
                p.name.clone(),
                r.phase,
                r.secret_word.clone(),
                r.drawer_id.as_deref() == Some(client_id),
                p.has_guessed,
            ))
        })
    else {
        return;
    };

    if phase != RoomPhase::Drawing || secret_word.is_none() {
        server.append_chat(
            code,
            ChatEntry {
                id: random_id(),
                channel: "guess".to_string(),
                kind: "guess".to_string(),
                player_id: Some(client_id.to_string()),
                player_name: Some(player_name),
                text,
                timestamp: now_ms(),
            },
        );
        return;
    }

    let target = secret_word.unwrap();
    let norm_guess = normalize_spanish(&text);
    let norm_target = normalize_spanish(&target);

    if is_drawer || already_guessed {
        if !norm_target.is_empty() && norm_guess.contains(&norm_target) {
            server.send_to_client(
                client_id,
                &ServerMessage::ChatEntry {
                    entry: ChatEntry {
                        id: random_id(),
                        channel: "guess".to_string(),
                        kind: "system".to_string(),
                        player_id: None,
                        player_name: None,
                        text: "No puedes escribir la palabra secreta.".to_string(),
                        timestamp: now_ms(),
                    },
                },
            );
            return;
        }
        server.append_chat(
            code,
            ChatEntry {
                id: random_id(),
                channel: "chat".to_string(),
                kind: "message".to_string(),
                player_id: Some(client_id.to_string()),
                player_name: Some(player_name),
                text,
                timestamp: now_ms(),
            },
        );
        return;
    }

    if norm_guess == norm_target {
        let (guesser_pts, all_guessed) = {
            let Some(room) = server.rooms.get_mut(code) else {
                return;
            };
            let already_count = room.players.iter().filter(|p| p.has_guessed).count();
            let order = (already_count + 1) as u32;
            let pts_table = [12u32, 10, 9, 8, 7, 6];
            let g_pts = *pts_table.get(already_count).unwrap_or(&5);
            let d_pts = if order == 1 { 5 } else { 3 };

            if let Some(p) = room.players.iter_mut().find(|p| p.id == client_id) {
                p.has_guessed = true;
                p.guess_order = Some(order);
                p.turn_points = g_pts;
                p.score += g_pts;
            }
            let drawer_id = room.drawer_id.clone();
            if let Some(d_id) = drawer_id {
                if let Some(drawer) = room.players.iter_mut().find(|p| p.id == d_id) {
                    drawer.turn_points += d_pts;
                    drawer.score += d_pts;
                }
            }
            let remaining = room
                .players
                .iter()
                .filter(|p| room.drawer_id.as_deref() != Some(p.id.as_str()) && !p.has_guessed)
                .count();
            (g_pts, remaining == 0)
        };

        server.append_chat(
            code,
            ChatEntry {
                id: random_id(),
                channel: "guess".to_string(),
                kind: "correct".to_string(),
                player_id: Some(client_id.to_string()),
                player_name: Some(player_name.clone()),
                text: format!("¡{player_name} acertó la palabra! (+{guesser_pts} pts)"),
                timestamp: now_ms(),
            },
        );
        server.broadcast_room_msg(
            code,
            &ServerMessage::SoundCue {
                cue: "correct".to_string(),
            },
            None,
        );

        if all_guessed {
            finish_turn(shared, server, code, "all_guessed");
        } else {
            server.broadcast_room_state(code);
        }
        return;
    }

    if is_close_guess(&text, &target) {
        server.send_to_client(
            client_id,
            &ServerMessage::ChatEntry {
                entry: ChatEntry {
                    id: random_id(),
                    channel: "guess".to_string(),
                    kind: "close".to_string(),
                    player_id: Some(client_id.to_string()),
                    player_name: Some(player_name),
                    text: format!("\"{text}\" — ¡Muy cerca!"),
                    timestamp: now_ms(),
                },
            },
        );
        server.send_to_client(
            client_id,
            &ServerMessage::SoundCue {
                cue: "close".to_string(),
            },
        );
        return;
    }

    server.append_chat(
        code,
        ChatEntry {
            id: random_id(),
            channel: "guess".to_string(),
            kind: "guess".to_string(),
            player_id: Some(client_id.to_string()),
            player_name: Some(player_name),
            text,
            timestamp: now_ms(),
        },
    );
}

fn handle_chat_message(server: &mut GameServer, code: &str, client_id: &str, raw_text: &str) {
    let text: String = raw_text.trim().chars().take(180).collect();
    if text.is_empty() {
        return;
    }
    let Some((player_name, is_spoiler)) = server.rooms.get(code).and_then(|r| {
        let p = r.players.iter().find(|p| p.id == client_id)?;
        let spoiler = if r.phase == RoomPhase::Drawing {
            r.secret_word.as_deref().map_or(false, |w| {
                let norm_target = normalize_spanish(w);
                !norm_target.is_empty() && normalize_spanish(&text).contains(&norm_target)
            })
        } else {
            false
        };
        Some((p.name.clone(), spoiler))
    }) else {
        return;
    };

    if is_spoiler {
        server.send_to_client(
            client_id,
            &ServerMessage::ChatEntry {
                entry: ChatEntry {
                    id: random_id(),
                    channel: "chat".to_string(),
                    kind: "system".to_string(),
                    player_id: None,
                    player_name: None,
                    text: "Usa el panel de Respuestas para adivinar la palabra.".to_string(),
                    timestamp: now_ms(),
                },
            },
        );
        return;
    }

    server.append_chat(
        code,
        ChatEntry {
            id: random_id(),
            channel: "chat".to_string(),
            kind: "message".to_string(),
            player_id: Some(client_id.to_string()),
            player_name: Some(player_name),
            text,
            timestamp: now_ms(),
        },
    );
}

fn build_masked_word(word: &str, revealed: &HashSet<usize>) -> String {
    word.chars()
        .enumerate()
        .map(|(i, ch)| {
            if ch == ' ' {
                "  ".to_string()
            } else if ch == '-' {
                "-".to_string()
            } else if revealed.contains(&i) {
                ch.to_uppercase().to_string()
            } else {
                "_".to_string()
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn sanitize_text(raw: &str, fallback: &str, max_chars: usize) -> String {
    let collapsed = raw
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let truncated: String = collapsed.chars().take(max_chars).collect();
    if truncated.is_empty() {
        fallback.to_string()
    } else {
        truncated
    }
}

fn random_id() -> String {
    Uuid::new_v4().simple().to_string()[..12].to_string()
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
