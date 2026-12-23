import "dotenv/config";
import cors from "cors";
import express from "express";
import { createServer } from "node:http";
import { randomInt } from "node:crypto";
import { Server, Socket } from "socket.io";

const PORT = Number(process.env.PORT ?? 3001);
const WEB_ORIGIN = process.env.WEB_ORIGIN ?? "http://localhost:5173";
const MAX_PARTICIPANTS = 7;
const ROOM_TTL_MS = 30 * 60 * 1000;
const app = express();
app.use(cors({ origin: WEB_ORIGIN }));
app.get("/health", (_req, res) => res.json({ ok: true, service: "van-santai-server", maxParticipants: MAX_PARTICIPANTS }));
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: WEB_ORIGIN, methods: ["GET", "POST"] } });

type Participant = { id: string; name: string; color: string; isOwner: boolean; joinedAt: number };
type ChatMessage = { id: string; participantId: string; name: string; text: string; sentAt: number };
type Room = { code: string; ownerId: string; participants: Map<string, Participant>; messages: ChatMessage[]; createdAt: number; updatedAt: number };
const rooms = new Map<string, Room>();
const socketRoom = new Map<string, string>();
const palette = ["#F4A261", "#8ECAE6", "#B8C0FF", "#A7C957", "#F28482", "#CDB4DB", "#FFD166"];

function makeCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("");
}
function createUniqueCode(): string {
  let code = makeCode();
  while (rooms.has(code)) code = makeCode();
  return code;
}
function roomSnapshot(room: Room) {
  return { code: room.code, capacity: MAX_PARTICIPANTS, count: room.participants.size,
    participants: [...room.participants.values()].map(({ id, name, color, isOwner }) => ({ id, name, color, isOwner })),
    messages: room.messages.slice(-60) };
}
function leaveRoom(socket: Socket) {
  const code = socketRoom.get(socket.id);
  if (!code) return;
  const room = rooms.get(code);
  socketRoom.delete(socket.id);
  socket.leave(code);
  if (!room) return;
  room.participants.delete(socket.id);
  room.updatedAt = Date.now();
  if (room.participants.size === 0) rooms.delete(code);
  else {
    if (room.ownerId === socket.id) {
      const nextOwner = room.participants.values().next().value as Participant | undefined;
      if (nextOwner) { room.ownerId = nextOwner.id; nextOwner.isOwner = true; }
    }
    io.to(code).emit("room:state", roomSnapshot(room));
  }
}
io.on("connection", (socket) => {
  socket.on("room:create", (payload: { name?: string }, callback?: (result: unknown) => void) => {
    leaveRoom(socket);
    const code = createUniqueCode();
    const name = String(payload?.name ?? "Guest").trim().slice(0, 24) || "Guest";
    const participant: Participant = { id: socket.id, name, color: palette[0], isOwner: true, joinedAt: Date.now() };
    const room: Room = { code, ownerId: socket.id, participants: new Map([[socket.id, participant]]), messages: [], createdAt: Date.now(), updatedAt: Date.now() };
    rooms.set(code, room); socketRoom.set(socket.id, code); socket.join(code);
    callback?.({ ok: true, room: roomSnapshot(room) });
  });

  socket.on("room:join", (payload: { code?: string; name?: string }, callback?: (result: unknown) => void) => {
    leaveRoom(socket);
    const code = String(payload?.code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    const room = rooms.get(code);
    if (!room) { callback?.({ ok: false, error: "Room not found. Check the code and try again." }); return; }
    if (room.participants.size >= MAX_PARTICIPANTS) { callback?.({ ok: false, error: "This van is full (7/7)." }); return; }
    const name = String(payload?.name ?? "Guest").trim().slice(0, 24) || "Guest";
    const color = palette[room.participants.size % palette.length];
    room.participants.set(socket.id, { id: socket.id, name, color, isOwner: false, joinedAt: Date.now() });
    room.updatedAt = Date.now(); socketRoom.set(socket.id, code); socket.join(code);
    io.to(code).emit("room:state", roomSnapshot(room));
    callback?.({ ok: true, room: roomSnapshot(room) });
  });

  socket.on("chat:send", (payload: { text?: string }, callback?: (result: unknown) => void) => {
    const code = socketRoom.get(socket.id); const room = code ? rooms.get(code) : undefined;
    const participant = room?.participants.get(socket.id);
    const text = String(payload?.text ?? "").trim().slice(0, 500);
    if (!room || !participant) { callback?.({ ok: false, error: "Join a room before chatting." }); return; }
    if (!text) { callback?.({ ok: false, error: "Message cannot be empty." }); return; }
    const message: ChatMessage = { id: crypto.randomUUID(), participantId: socket.id, name: participant.name, text, sentAt: Date.now() };
    room.messages.push(message); if (room.messages.length > 100) room.messages.shift();
    room.updatedAt = Date.now(); io.to(code!).emit("chat:message", message); callback?.({ ok: true });
  });

  socket.on("room:leave", () => leaveRoom(socket));
  socket.on("disconnect", () => leaveRoom(socket));
});
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) if (room.participants.size === 0 || now - room.updatedAt > ROOM_TTL_MS) rooms.delete(code);
}, 60_000).unref();

httpServer.listen(PORT, () => console.log(`Van Santai 7 server listening on :${PORT}`));
