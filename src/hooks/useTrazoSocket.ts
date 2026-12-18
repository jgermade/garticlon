import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AvatarId,
  ChatEntry,
  ClientMessage,
  DrawOperation,
  DrawPoint,
  RoomSettings,
  RoomStateSnapshot,
  RoomSummary,
  ServerMessage,
} from '../shared/types.ts';
import { playSound } from '../lib/sound.ts';

export interface DrawEventHandlers {
  onStreamStart: (
    strokeId: string,
    tool: 'brush' | 'eraser',
    color: string,
    size: number,
    point: DrawPoint
  ) => void;
  onStreamPoints: (strokeId: string, points: DrawPoint[]) => void;
  onOp: (op: DrawOperation) => void;
  onSync: (ops: DrawOperation[]) => void;
}

export function useTrazoSocket() {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drawHandlersRef = useRef<DrawEventHandlers | null>(null);
  const pendingDrawBufferRef = useRef<ServerMessage[]>([]);

  const [connected, setConnected] = useState(false);
  const [clientId, setClientId] = useState<string | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [room, setRoom] = useState<RoomStateSnapshot | null>(null);
  const [chatEntries, setChatEntries] = useState<ChatEntry[]>([]);
  const [guessEntries, setGuessEntries] = useState<ChatEntry[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const send = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const registerDrawHandlers = useCallback((handlers: DrawEventHandlers | null) => {
    drawHandlersRef.current = handlers;
    if (handlers && pendingDrawBufferRef.current.length > 0) {
      const queued = pendingDrawBufferRef.current;
      pendingDrawBufferRef.current = [];
      for (const msg of queued) {
        if (msg.type === 'draw:sync') handlers.onSync(msg.ops);
        else if (msg.type === 'draw:op') handlers.onOp(msg.op);
        else if (msg.type === 'draw:stream_start') {
          handlers.onStreamStart(msg.strokeId, msg.tool, msg.color, msg.size, msg.point);
        } else if (msg.type === 'draw:stream_points') {
          handlers.onStreamPoints(msg.strokeId, msg.points);
        }
      }
    }
  }, []);

  useEffect(() => {
    let active = true;

    const connect = () => {
      if (!active) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        setConnected(true);
        ws.send(JSON.stringify({ type: 'lobby:subscribe' }));
      };

      ws.onmessage = (event) => {
        if (!active) return;
        try {
          const msg = JSON.parse(String(event.data)) as ServerMessage;
          switch (msg.type) {
            case 'welcome':
              setClientId(msg.clientId);
              setRooms(msg.rooms);
              break;
            case 'lobby:rooms':
              setRooms(msg.rooms);
              break;
            case 'room:joined':
              setErrorMessage(null);
              setRoom(msg.room);
              setChatEntries(msg.chat);
              setGuessEntries(msg.guesses);
              pendingDrawBufferRef.current = [{ type: 'draw:sync', ops: msg.room.canvasOps }];
              if (drawHandlersRef.current) {
                drawHandlersRef.current.onSync(msg.room.canvasOps);
                pendingDrawBufferRef.current = [];
              }
              break;
            case 'room:state':
              setRoom(msg.room);
              break;
            case 'room:left':
              setRoom(null);
              setChatEntries([]);
              setGuessEntries([]);
              pendingDrawBufferRef.current = [];
              break;
            case 'room:error':
              setErrorMessage(msg.message);
              break;
            case 'chat:entry':
              if (msg.entry.channel === 'guess') {
                setGuessEntries((prev) => [...prev.slice(-79), msg.entry]);
              } else {
                setChatEntries((prev) => [...prev.slice(-79), msg.entry]);
              }
              break;
            case 'draw:stream_start':
              if (drawHandlersRef.current) {
                drawHandlersRef.current.onStreamStart(
                  msg.strokeId,
                  msg.tool,
                  msg.color,
                  msg.size,
                  msg.point
                );
              } else {
                pendingDrawBufferRef.current.push(msg);
              }
              break;
            case 'draw:stream_points':
              if (drawHandlersRef.current) {
                drawHandlersRef.current.onStreamPoints(msg.strokeId, msg.points);
              } else {
                pendingDrawBufferRef.current.push(msg);
              }
              break;
            case 'draw:op':
              if (drawHandlersRef.current) {
                drawHandlersRef.current.onOp(msg.op);
              } else {
                pendingDrawBufferRef.current.push(msg);
              }
              break;
            case 'draw:sync':
              if (drawHandlersRef.current) {
                drawHandlersRef.current.onSync(msg.ops);
              } else {
                pendingDrawBufferRef.current = [msg];
              }
              break;
            case 'sound:cue':
              playSound(msg.cue);
              break;
          }
        } catch {
          // Ignore invalid JSON
        }
      };

      ws.onclose = () => {
        if (!active) return;
        setConnected(false);
        setRoom(null);
        reconnectTimerRef.current = setTimeout(connect, 1800);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      active = false;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, []);

  const createRoom = useCallback(
    (name: string, playerName: string, avatar: AvatarId, settings: RoomSettings) => {
      setErrorMessage(null);
      send({ type: 'room:create', name, playerName, avatar, settings });
    },
    [send]
  );

  const joinRoom = useCallback(
    (code: string, playerName: string, avatar: AvatarId) => {
      setErrorMessage(null);
      send({ type: 'room:join', code: code.trim().toUpperCase(), playerName, avatar });
    },
    [send]
  );

  const leaveRoom = useCallback(() => {
    send({ type: 'room:leave' });
  }, [send]);

  const clearError = useCallback(() => setErrorMessage(null), []);

  return {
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
  };
}
