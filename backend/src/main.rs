mod game;
mod protocol;
mod words;

use std::env;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::State;
use axum::response::IntoResponse;
use axum::routing::get;
use axum::{Json, Router};
use futures_util::{SinkExt, StreamExt};
use serde_json::json;
use tokio::sync::mpsc;
use tower_http::services::{ServeDir, ServeFile};

use crate::game::{handle_client_message, register_client, unregister_client, GameServer, SharedGame};
use crate::protocol::ClientMessage;

async fn api_health(State(state): State<SharedGame>) -> impl IntoResponse {
    let srv = state.lock().unwrap();
    Json(json!({
        "ok": true,
        "backend": "rust",
        "rooms": srv.rooms.len(),
        "clients": srv.clients.len(),
    }))
}

async fn api_rooms(State(state): State<SharedGame>) -> impl IntoResponse {
    let srv = state.lock().unwrap();
    Json(json!({
        "rooms": srv.public_room_summaries(),
    }))
}

async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<SharedGame>,
) -> impl IntoResponse {
    ws.on_upgrade(move |socket| handle_socket(socket, state))
}

async fn handle_socket(socket: WebSocket, state: SharedGame) {
    let (mut ws_sender, mut ws_receiver) = socket.split();
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();

    let client_id = register_client(&state, tx);

    let send_task = tokio::spawn(async move {
        while let Some(text) = rx.recv().await {
            if ws_sender.send(Message::Text(text.into())).await.is_err() {
                break;
            }
        }
    });

    while let Some(Ok(msg)) = ws_receiver.next().await {
        match msg {
            Message::Text(text) => {
                if let Ok(parsed) = serde_json::from_str::<ClientMessage>(text.as_str()) {
                    handle_client_message(&state, &client_id, parsed);
                }
            }
            Message::Close(_) => break,
            _ => {}
        }
    }

    send_task.abort();
    unregister_client(&state, &client_id);
}

#[tokio::main]
async fn main() {
    let port: u16 = env::var("PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(3001);

    let serve_static = env::var("SERVE_STATIC")
        .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
        .unwrap_or(false);

    let state: SharedGame = Arc::new(Mutex::new(GameServer::new()));

    let mut app = Router::new()
        .route("/api/health", get(api_health))
        .route("/api/rooms", get(api_rooms))
        .route("/ws", get(ws_handler))
        .with_state(state);

    if serve_static {
        let dist_dir = env::var("STATIC_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("dist"));
        let index_file = dist_dir.join("index.html");
        let service = ServeDir::new(dist_dir).not_found_service(ServeFile::new(index_file));
        app = app.fallback_service(service);
    }

    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    println!("Trazo Rust backend listening on http://{addr}");
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("Failed to bind TCP listener");
    axum::serve(listener, app)
        .await
        .expect("Axum server exited unexpectedly");
}
