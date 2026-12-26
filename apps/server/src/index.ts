import "dotenv/config";
import cors from "cors";
import express from "express";
import { createServer } from "node:http";
import { randomInt, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Server, Socket } from "socket.io";

const PORT = Number(process.env.PORT ?? 3001);
const MAX_PARTICIPANTS = 7;
const ROOM_TTL_MS = 30 * 60 * 1000;
const MAX_NAME_LENGTH = 24;
const MAX_MESSAGE_LENGTH = 500;
const WEB_DIST = resolve(process.cwd(), "apps/web/dist");
const configuredOrigins = (process.env.WEB_ORIGIN ?? "http://localhost:5173")
  .split(",").map((origin) => origin.trim()).filter(Boolean);
const isAllowedOrigin = (origin?: string) =>
  !origin || configuredOrigins.includes("*") || configuredOrigins.includes(origin);

const app = express();
app.disable("x-powered-by");
app.use(cors({ origin: (origin, callback) => callback(null, isAllowedOrigin(origin)) }));
app.get("/health", (_req, res) => res.json({
  ok: true, service: "van-santai-server", maxParticipants: MAX_PARTICIPANTS,
}));
app.get("/ready", (_req, res) => res.json({ ready: true }));
if (existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST, { index: false, maxAge: "1h" }));
  app.get("*", (_req, res) => res.sendFile(resolve(WEB_DIST, "index.html")));
}

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: (origin, callback) => callback(null, isAllowedOrigin(origin)), methods: ["GET", "POST"] },
  pingInterval: 25_000,
  pingTimeout: 20_000,
  maxHttpBufferSize: 1e6,
});

type AvatarAppearance = { skinTone: string; hairColor: string; outfitColor: string; hairStyle: "short" | "curly" | "long"; accessory: "none" | "glasses" | "cap" | "headphones" };
type Participant = { id: string; sessionId: string; seatIndex: number; name: string; color: string; avatar: AvatarAppearance; isOwner: boolean; connected: boolean; joinedAt: number };
type ChatMessage = { id: string; participantId: string; name: string; text: string; sentAt: number };
type VideoPlayback = { action: "play" | "pause"; currentTime: number; updatedAt: number };
type CabinAmbience = { lights: boolean; windowShades: boolean; ventilation: "off" | "low" | "high"; radio: "off" | "ambient" | "lofi" };
type JourneyEnvironment = { weather: "auto" | "clear" | "rain" | "fog"; timeOfDay: "auto" | "day" | "dusk" | "night" };
type MiniGame = { kind: "road-trip-trivia"; questionIndex: number; question: string; options: string[]; scores: Record<string, number>; answeredBy: string[]; startedAt: number };
type Room = { code: string; ownerId: string; participants: Map<string, Participant>; musicControllerIds: Set<string>; cabinInteractions: Record<string, boolean>; ambience: CabinAmbience; environment: JourneyEnvironment; restStopOpen: boolean; restStopOpenedAt: number | null; journeyPausedDurationMs: number; restStopActivity: { participantId: string; activity: "campfire" | "stretch" | "postcard"; createdAt: number } | null; miniGame: MiniGame | null; messages: ChatMessage[]; videoId?: string; videoPlayback?: VideoPlayback; journeyStartedAt?: number; createdAt: number; updatedAt: number };
type Ack = (result: { ok: boolean; error?: string; room?: ReturnType<typeof roomSnapshot> }) => void;
const rooms = new Map<string, Room>();
const socketRoom = new Map<string, string>();
const palette = ["#F4A261", "#8ECAE6", "#B8C0FF", "#A7C957", "#F28482", "#CDB4DB", "#FFD166"];
const avatarSkinTones = ["#f2c9a5", "#d8b99a", "#b9815d", "#754c38"];
const avatarHairColors = ["#30251f", "#6b4936", "#b98b4b", "#202d37"];
const avatarOutfitColors = ["#536b57", "#ad775e", "#5c7180", "#b49a70", "#7d6a9f", "#d17c65"];
const avatarHairStyles = ["short", "curly", "long"] as const;
const avatarAccessories = ["none", "glasses", "cap", "headphones"] as const;
const defaultAvatar: AvatarAppearance = { skinTone: "#d8b99a", hairColor: "#40342e", outfitColor: "#536b57", hairStyle: "short", accessory: "none" };
const rateBuckets = new Map<string, { startedAt: number; count: number }>();
const disconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
const disconnectTimerKey = (code: string, sessionId: string) => `${code}:${sessionId}`;

function makeCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("");
}
function createUniqueCode(): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    const code = makeCode();
    if (!rooms.has(code)) return code;
  }
  throw new Error("Could not allocate a unique room code");
}
function cleanName(value: unknown): string {
  return String(value ?? "Guest").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_NAME_LENGTH) || "Guest";
}
function cleanSessionId(value: unknown): string {
  const sessionId = String(value ?? "").trim();
  return /^[A-Za-z0-9_-]{12,80}$/.test(sessionId) ? sessionId : randomUUID();
}
function cleanAvatar(value: unknown): AvatarAppearance {
  const candidate = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  const pick = (input: unknown, allowed: readonly string[], fallback: string) =>
    typeof input === "string" && allowed.includes(input) ? input : fallback;
  return {
    skinTone: pick(candidate.skinTone, avatarSkinTones, defaultAvatar.skinTone),
    hairColor: pick(candidate.hairColor, avatarHairColors, defaultAvatar.hairColor),
    outfitColor: pick(candidate.outfitColor, avatarOutfitColors, defaultAvatar.outfitColor),
    hairStyle: pick(candidate.hairStyle, avatarHairStyles, defaultAvatar.hairStyle) as AvatarAppearance["hairStyle"],
    accessory: pick(candidate.accessory, avatarAccessories, defaultAvatar.accessory) as AvatarAppearance["accessory"],
  };
}
function roomSnapshot(room: Room) {
  return {
    code: room.code, capacity: MAX_PARTICIPANTS, count: room.participants.size,
    participants: [...room.participants.values()].sort((a, b) => a.seatIndex - b.seatIndex).map(({ id, seatIndex, name, color, avatar, isOwner, connected }) => ({ id, seatIndex, name, color, avatar, isOwner, connected })),
    musicControllerIds: [...room.musicControllerIds],
    cabinInteractions: room.cabinInteractions,
    ambience: room.ambience, environment: room.environment, restStopOpen: room.restStopOpen,
    restStopOpenedAt: room.restStopOpenedAt, journeyPausedDurationMs: room.journeyPausedDurationMs,
    restStopActivity: room.restStopActivity, miniGame: room.miniGame,
    messages: room.messages.slice(-60), videoId: room.videoId, videoPlayback: room.videoPlayback, journeyStartedAt: room.journeyStartedAt,
  };
}
function allowEvent(socket: Socket, event: string, limit: number, windowMs = 10_000): boolean {
  const key = `${socket.id}:${event}`;
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.startedAt >= windowMs) {
    rateBuckets.set(key, { startedAt: now, count: 1 });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count++;
  return true;
}
function leaveRoom(socket: Socket) {
  const code = socketRoom.get(socket.id);
  if (!code) return;
  const room = rooms.get(code);
  socketRoom.delete(socket.id);
  socket.leave(code);
  if (!room) return;
  const departing = room.participants.get(socket.id);
  if (departing) {
    const timer = disconnectTimers.get(disconnectTimerKey(code, departing.sessionId));
    if (timer) clearTimeout(timer);
    disconnectTimers.delete(disconnectTimerKey(code, departing.sessionId));
  }
  room.participants.delete(socket.id);
  room.musicControllerIds.delete(socket.id);
  room.updatedAt = Date.now();
  if (room.participants.size === 0) {
    rooms.delete(code);
    return;
  }
  if (room.ownerId === socket.id) {
    const nextOwner = [...room.participants.values()].sort((a, b) => a.seatIndex - b.seatIndex).find((person) => person.connected);
    if (nextOwner) {
      room.ownerId = nextOwner.id;
      nextOwner.isOwner = true;
      room.musicControllerIds.add(nextOwner.id);
      io.to(code).emit("room:host-changed", { participantId: nextOwner.id });
    } else {
      room.ownerId = "";
    }
  }
  io.to(code).emit("room:state", roomSnapshot(room));
}
function fail(callback: Ack | undefined, error: string) {
  callback?.({ ok: false, error });
}
function markDisconnected(socket: Socket) {
  const code = socketRoom.get(socket.id);
  if (!code) return;
  const room = rooms.get(code);
  const participant = room?.participants.get(socket.id);
  socketRoom.delete(socket.id);
  socket.leave(code);
  if (!room || !participant) return;
  participant.connected = false;
  room.updatedAt = Date.now();

  const existingTimer = disconnectTimers.get(disconnectTimerKey(code, participant.sessionId));
  if (existingTimer) clearTimeout(existingTimer);
  const timer = setTimeout(() => {
    const currentRoom = rooms.get(code);
    const stale = currentRoom?.participants.get(socket.id);
    if (!currentRoom || !stale || stale.connected) return;
    currentRoom.participants.delete(socket.id);
    currentRoom.musicControllerIds.delete(socket.id);
    disconnectTimers.delete(disconnectTimerKey(code, stale.sessionId));
    if (currentRoom.ownerId === socket.id) {
      const nextOwner = [...currentRoom.participants.values()].sort((a, b) => a.seatIndex - b.seatIndex).find((person) => person.connected);
      if (nextOwner) {
        currentRoom.ownerId = nextOwner.id;
        nextOwner.isOwner = true;
        currentRoom.musicControllerIds.add(nextOwner.id);
        io.to(code).emit("room:host-changed", { participantId: nextOwner.id });
      } else {
        currentRoom.ownerId = "";
      }
    }
    currentRoom.updatedAt = Date.now();
    if (currentRoom.participants.size === 0) rooms.delete(code);
    else io.to(code).emit("room:state", roomSnapshot(currentRoom));
  }, 15_000);
  timer.unref();
  disconnectTimers.set(disconnectTimerKey(code, participant.sessionId), timer);
  io.to(code).emit("room:state", roomSnapshot(room));
}

io.on("connection", (socket) => {
  socket.on("room:create", (payload: { name?: string; sessionId?: string; avatar?: unknown } = {}, callback?: Ack) => {
    if (!allowEvent(socket, "room:create", 5)) return fail(callback, "Please wait before creating another room.");
    leaveRoom(socket);
    const code = createUniqueCode();
    const now = Date.now();
    const participant: Participant = {
      id: socket.id, sessionId: cleanSessionId(payload.sessionId), seatIndex: 0, name: cleanName(payload.name), color: palette[0], avatar: cleanAvatar(payload.avatar), isOwner: true, connected: true, joinedAt: now,
    };
    const room: Room = {
      code, ownerId: socket.id, participants: new Map([[socket.id, participant]]), musicControllerIds: new Set(), cabinInteractions: {},
      ambience: { lights: true, windowShades: false, ventilation: "low", radio: "ambient" },
      environment: { weather: "auto", timeOfDay: "auto" }, restStopOpen: false, restStopOpenedAt: null, journeyPausedDurationMs: 0, restStopActivity: null, miniGame: null,
      messages: [], createdAt: now, updatedAt: now,
    };
    rooms.set(code, room);
    socketRoom.set(socket.id, code);
    socket.join(code);
    callback?.({ ok: true, room: roomSnapshot(room) });
  });

  socket.on("room:join", (payload: { code?: string; name?: string; sessionId?: string; avatar?: unknown } = {}, callback?: Ack) => {
    if (!allowEvent(socket, "room:join", 10)) return fail(callback, "Too many join attempts. Please wait.");
    const code = String(payload.code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    const room = rooms.get(code);
    if (!room) return fail(callback, "Room not found. Check the code and try again.");
    const sessionId = cleanSessionId(payload.sessionId);
    const previousParticipant = [...room.participants.values()].find(
      (participant) => participant.id === socket.id || participant.sessionId === sessionId,
    );
    if (previousParticipant?.id === socket.id && socketRoom.get(socket.id) === code) {
      return callback?.({ ok: true, room: roomSnapshot(room) });
    }
    if (previousParticipant) {
      const wasOwner = room.ownerId === previousParticipant.id;
      const hadMusicPermission = room.musicControllerIds.delete(previousParticipant.id);
      const timer = disconnectTimers.get(disconnectTimerKey(code, sessionId));
      if (timer) clearTimeout(timer);
      disconnectTimers.delete(disconnectTimerKey(code, sessionId));
      room.participants.delete(previousParticipant.id);
      socketRoom.delete(previousParticipant.id);
      const previousSocket = io.sockets.sockets.get(previousParticipant.id);
      previousSocket?.leave(code);
      previousSocket?.disconnect(true);
      if (wasOwner) room.ownerId = socket.id;
      if (hadMusicPermission) room.musicControllerIds.add(socket.id);
    }
    if (room.participants.size >= MAX_PARTICIPANTS && !room.participants.has(socket.id)) {
      return fail(callback, "This van is full (7/7).");
    }
    leaveRoom(socket);
    const target = rooms.get(code);
    if (!target) return fail(callback, "Room is no longer available. Please try again.");
    if (target.participants.size >= MAX_PARTICIPANTS && !target.participants.has(socket.id)) {
      return fail(callback, "This van is full (7/7).");
    }
    if (!target.ownerId) target.ownerId = socket.id;
    const occupiedSeats = new Set([...target.participants.values()].map((person) => person.seatIndex));
    const availableSeat = Array.from({ length: MAX_PARTICIPANTS }, (_value, index) => index).find((index) => !occupiedSeats.has(index)) ?? 0;
    const participant: Participant = {
      id: socket.id, sessionId, seatIndex: previousParticipant?.seatIndex ?? availableSeat, name: cleanName(payload.name),
      color: previousParticipant?.color ?? palette[target.participants.size % palette.length],
      avatar: previousParticipant?.avatar ?? cleanAvatar(payload.avatar),
      isOwner: target.ownerId === socket.id, connected: true, joinedAt: previousParticipant?.joinedAt ?? Date.now(),
    };
    target.participants.set(socket.id, participant);
    target.updatedAt = Date.now();
    socketRoom.set(socket.id, code);
    socket.join(code);
    io.to(code).emit("room:state", roomSnapshot(target));
    callback?.({ ok: true, room: roomSnapshot(target) });
  });

  socket.on("journey:start", (_payload: object = {}, callback?: Ack) => {
    if (!allowEvent(socket, "journey:start", 3)) return fail(callback, "Please wait before starting the journey again.");
    const code = socketRoom.get(socket.id);
    const room = code ? rooms.get(code) : undefined;
    if (!room || !room.participants.has(socket.id)) return fail(callback, "Join a van before starting its journey.");
    if (room.ownerId !== socket.id) return fail(callback, "Only the host can start the shared journey.");
    if (!room.journeyStartedAt) {
      room.journeyStartedAt = Date.now();
      room.updatedAt = Date.now();
      io.to(code!).emit("room:state", roomSnapshot(room));
    }
    callback?.({ ok: true, room: roomSnapshot(room) });
  });

  socket.on("seat:change", (payload: { seatIndex?: number } = {}, callback?: Ack) => {
    if (!allowEvent(socket, "seat:change", 5)) return fail(callback, "Please wait before changing seats again.");
    const code = socketRoom.get(socket.id);
    const room = code ? rooms.get(code) : undefined;
    const participant = room?.participants.get(socket.id);
    if (!room || !participant) return fail(callback, "Join a van before changing seats.");
    const seatIndex = payload.seatIndex;
    if (!Number.isInteger(seatIndex) || seatIndex! < 0 || seatIndex! >= MAX_PARTICIPANTS) {
      return fail(callback, "Choose a valid seat.");
    }
    const occupant = [...room.participants.values()].find((person) => person.seatIndex === seatIndex && person.id !== socket.id);
    if (occupant) return fail(callback, "That seat is already occupied.");
    participant.seatIndex = seatIndex!;
    room.updatedAt = Date.now();
    io.to(code!).emit("room:state", roomSnapshot(room));
    callback?.({ ok: true, room: roomSnapshot(room) });
  });

  socket.on("avatar:update", (payload: { avatar?: unknown } = {}, callback?: Ack) => {
    if (!allowEvent(socket, "avatar:update", 8)) return fail(callback, "Please wait before changing your avatar again.");
    const code = socketRoom.get(socket.id);
    const room = code ? rooms.get(code) : undefined;
    const participant = room?.participants.get(socket.id);
    if (!room || !participant) return fail(callback, "Join a van before updating your avatar.");
    participant.avatar = cleanAvatar(payload.avatar);
    room.updatedAt = Date.now();
    const snapshot = roomSnapshot(room);
    io.to(code!).emit("room:state", snapshot);
    callback?.({ ok: true, room: snapshot });
  });

  socket.on("avatar:gesture", (payload: { gesture?: string } = {}, callback?: (result: { ok: boolean; error?: string }) => void) => {
    if (!allowEvent(socket, "avatar:gesture", 5)) return callback?.({ ok: false, error: "Please wait before sending another gesture." });
    const code = socketRoom.get(socket.id);
    const room = code ? rooms.get(code) : undefined;
    if (!room || !room.participants.has(socket.id)) return callback?.({ ok: false, error: "Join a van before using gestures." });
    const allowedGestures = ["wave", "laugh", "nod", "sleep", "cheer", "highfive"] as const;
    if (!allowedGestures.includes(payload.gesture as typeof allowedGestures[number])) return callback?.({ ok: false, error: "That gesture is not available." });
    io.to(code!).emit("avatar:gesture", { participantId: socket.id, gesture: payload.gesture, startedAt: Date.now() });
    callback?.({ ok: true });
  });

  socket.on("cabin:interaction", (payload: { interactionId?: string; active?: boolean } = {}, callback?: (result: { ok: boolean; error?: string }) => void) => {
    if (!allowEvent(socket, "cabin:interaction", 24)) return callback?.({ ok: false, error: "Please slow down cabin interactions." });
    const code = socketRoom.get(socket.id);
    const room = code ? rooms.get(code) : undefined;
    if (!room || !room.participants.has(socket.id)) return callback?.({ ok: false, error: "Join a van before interacting with cabin objects." });
    const interactionId = String(payload.interactionId ?? "");
    // Only the known, generated cabin object families can be changed by clients.
    if (!/^(?:locker|curtain|cup|light)-(?:-1|1)-(?:-?\d+(?:\.\d+)?)$/.test(interactionId) || typeof payload.active !== "boolean") {
      return callback?.({ ok: false, error: "That cabin interaction is not available." });
    }
    room.cabinInteractions[interactionId] = payload.active;
    room.updatedAt = Date.now();
    io.to(code!).emit("cabin:interaction", {
      participantId: socket.id, interactionId, active: payload.active, updatedAt: room.updatedAt,
    });
    callback?.({ ok: true });
  });

  socket.on("experience:update", (payload: { ambience?: Partial<CabinAmbience>; environment?: Partial<JourneyEnvironment>; restStopOpen?: boolean } = {}, callback?: (result: { ok: boolean; error?: string; room?: ReturnType<typeof roomSnapshot> }) => void) => {
    if (!allowEvent(socket, "experience:update", 12)) return callback?.({ ok: false, error: "Please wait before changing the shared experience." });
    const code = socketRoom.get(socket.id);
    const room = code ? rooms.get(code) : undefined;
    if (!room || !room.participants.has(socket.id)) return callback?.({ ok: false, error: "Join a van first." });
    if ((payload.environment !== undefined || payload.restStopOpen !== undefined) && room.ownerId !== socket.id) return callback?.({ ok: false, error: "Only the host can change the route and rest-stop controls." });
    if (payload.restStopOpen !== undefined && typeof payload.restStopOpen !== "boolean") return callback?.({ ok: false, error: "Invalid rest-stop state." });

    const ambiencePatch = payload.ambience ?? {};
    const { lights, windowShades, ventilation, radio } = ambiencePatch;
    if (lights !== undefined && typeof lights !== "boolean") return callback?.({ ok: false, error: "Invalid cabin light setting." });
    if (windowShades !== undefined && typeof windowShades !== "boolean") return callback?.({ ok: false, error: "Invalid window shade setting." });
    if (ventilation !== undefined && !["off", "low", "high"].includes(ventilation)) return callback?.({ ok: false, error: "Invalid ventilation setting." });
    if (radio !== undefined && !["off", "ambient", "lofi"].includes(radio)) return callback?.({ ok: false, error: "Invalid radio setting." });

    const environmentPatch = payload.environment ?? {};
    const { weather, timeOfDay } = environmentPatch;
    if (weather !== undefined && !["auto", "clear", "rain", "fog"].includes(weather)) return callback?.({ ok: false, error: "Invalid weather setting." });
    if (timeOfDay !== undefined && !["auto", "day", "dusk", "night"].includes(timeOfDay)) return callback?.({ ok: false, error: "Invalid time-of-day setting." });

    if (payload.ambience) {
      room.ambience = {
        lights: lights ?? room.ambience.lights,
        windowShades: windowShades ?? room.ambience.windowShades,
        ventilation: ventilation ?? room.ambience.ventilation,
        radio: radio ?? room.ambience.radio,
      };
    }
    if (payload.environment) {
      room.environment = {
        weather: weather ?? room.environment.weather,
        timeOfDay: timeOfDay ?? room.environment.timeOfDay,
      };
    }
    if (payload.restStopOpen !== undefined && payload.restStopOpen !== room.restStopOpen) {
      if (payload.restStopOpen) room.restStopOpenedAt = Date.now();
      else if (room.restStopOpenedAt !== null) {
        room.journeyPausedDurationMs += Date.now() - room.restStopOpenedAt;
        room.restStopOpenedAt = null;
      }
      room.restStopOpen = payload.restStopOpen;
    }
    room.updatedAt = Date.now();
    io.to(code!).emit("experience:state", {
      ambience: room.ambience, environment: room.environment, restStopOpen: room.restStopOpen,
      restStopOpenedAt: room.restStopOpenedAt, journeyPausedDurationMs: room.journeyPausedDurationMs,
      restStopActivity: room.restStopActivity, updatedAt: room.updatedAt,
    });
    callback?.({ ok: true, room: roomSnapshot(room) });
  });

  socket.on("rest-stop:activity", (payload: { activity?: string } = {}, callback?: (result: { ok: boolean; error?: string }) => void) => {
    if (!allowEvent(socket, "rest-stop:activity", 3)) return callback?.({ ok: false, error: "Please wait before sharing another rest-stop activity." });
    const code = socketRoom.get(socket.id);
    const room = code ? rooms.get(code) : undefined;
    const participant = room?.participants.get(socket.id);
    if (!room || !participant) return callback?.({ ok: false, error: "Join a van first." });
    if (!room.restStopOpen) return callback?.({ ok: false, error: "The host has not opened the rest stop yet." });
    if (!["campfire", "stretch", "postcard"].includes(String(payload.activity))) return callback?.({ ok: false, error: "Choose a valid rest-stop activity." });
    room.restStopActivity = { participantId: socket.id, activity: payload.activity as "campfire" | "stretch" | "postcard", createdAt: Date.now() };
    room.updatedAt = Date.now();
    io.to(code!).emit("rest-stop:activity", { ...room.restStopActivity, participantName: participant.name });
    callback?.({ ok: true });
  });

  const triviaQuestions = [
    { question: "Which planet is known as the Red Planet?", options: ["Venus", "Mars", "Jupiter"], answer: 1 },
    { question: "What is the largest ocean on Earth?", options: ["Atlantic", "Indian", "Pacific"], answer: 2 },
    { question: "How many sides does a hexagon have?", options: ["Five", "Six", "Eight"], answer: 1 },
    { question: "Which animal is the tallest in the world?", options: ["Elephant", "Giraffe", "Ostrich"], answer: 1 },
  ];
  socket.on("game:start", (_payload: object = {}, callback?: (result: { ok: boolean; error?: string; miniGame?: MiniGame }) => void) => {
    if (!allowEvent(socket, "game:start", 2)) return callback?.({ ok: false, error: "Please wait before starting another game." });
    const code = socketRoom.get(socket.id);
    const room = code ? rooms.get(code) : undefined;
    if (!room || room.ownerId !== socket.id) return callback?.({ ok: false, error: "Only the host can start a group game." });
    const questionIndex = room.miniGame ? (room.miniGame.questionIndex + 1) % triviaQuestions.length : 0;
    const question = triviaQuestions[questionIndex]!;
    room.miniGame = { kind: "road-trip-trivia", questionIndex, question: question.question, options: question.options, scores: room.miniGame?.scores ?? {}, answeredBy: [], startedAt: Date.now() };
    room.updatedAt = Date.now();
    io.to(code!).emit("game:state", room.miniGame);
    callback?.({ ok: true, miniGame: room.miniGame });
  });
  socket.on("game:answer", (payload: { choice?: number } = {}, callback?: (result: { ok: boolean; error?: string; correct?: boolean; miniGame?: MiniGame }) => void) => {
    if (!allowEvent(socket, "game:answer", 4)) return callback?.({ ok: false, error: "Please wait before answering again." });
    const code = socketRoom.get(socket.id);
    const room = code ? rooms.get(code) : undefined;
    if (!room || !room.participants.has(socket.id) || !room.miniGame) return callback?.({ ok: false, error: "There is no active trivia question." });
    if (!Number.isInteger(payload.choice) || payload.choice! < 0 || payload.choice! > 2) return callback?.({ ok: false, error: "Choose one of the available answers." });
    if (room.miniGame.answeredBy.includes(socket.id)) return callback?.({ ok: false, error: "You have already answered this question." });
    const question = triviaQuestions[room.miniGame.questionIndex]!;
    const correct = payload.choice === question.answer;
    room.miniGame.answeredBy.push(socket.id);
    if (correct) room.miniGame.scores[socket.id] = (room.miniGame.scores[socket.id] ?? 0) + 1;
    room.updatedAt = Date.now();
    io.to(code!).emit("game:answer-result", { participantId: socket.id, correct, answeredCount: room.miniGame.answeredBy.length, participantCount: room.participants.size, scores: room.miniGame.scores });
    callback?.({ ok: true, correct, miniGame: room.miniGame });
  });

  socket.on("chat:send", (payload: { text?: string } = {}, callback?: (result: { ok: boolean; error?: string }) => void) => {
    if (!allowEvent(socket, "chat:send", 8)) return callback?.({ ok: false, error: "You are sending messages too quickly." });
    const code = socketRoom.get(socket.id);
    const room = code ? rooms.get(code) : undefined;
    const participant = room?.participants.get(socket.id);
    const text = String(payload.text ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, MAX_MESSAGE_LENGTH);
    if (!room || !participant) return callback?.({ ok: false, error: "Join a room before chatting." });
    if (!text) return callback?.({ ok: false, error: "Message cannot be empty." });
    const message: ChatMessage = {
      id: randomUUID(), participantId: socket.id, name: participant.name, text, sentAt: Date.now(),
    };
    room.messages.push(message);
    if (room.messages.length > 100) room.messages.shift();
    room.updatedAt = Date.now();
    io.to(code!).emit("chat:message", message);
    callback?.({ ok: true });
  });

  socket.on("music:permissions", (payload: { participantIds?: unknown } = {}, callback?: (result: { ok: boolean; error?: string; participantIds?: string[] }) => void) => {
    if (!allowEvent(socket, "music:permissions", 10)) return callback?.({ ok: false, error: "Please wait before changing music permissions." });
    const code = socketRoom.get(socket.id);
    const room = code ? rooms.get(code) : undefined;
    if (!room || room.ownerId !== socket.id) return callback?.({ ok: false, error: "Only the host can assign music controls." });
    if (!Array.isArray(payload.participantIds)) return callback?.({ ok: false, error: "Invalid music permission list." });
    const requested = [...new Set(payload.participantIds.filter((id): id is string => typeof id === "string"))];
    if (requested.length > MAX_PARTICIPANTS - 1 || requested.some(id => !room.participants.has(id) || id === room.ownerId)) {
      return callback?.({ ok: false, error: "Choose only current members of this room." });
    }
    room.musicControllerIds = new Set(requested);
    room.updatedAt = Date.now();
    const participantIds = [...room.musicControllerIds];
    io.to(code!).emit("room:state", roomSnapshot(room));
    callback?.({ ok: true, participantIds });
  });

  socket.on("video:share", (payload: { videoId?: string } = {}, callback?: (result: { ok: boolean; error?: string }) => void) => {
    if (!allowEvent(socket, "video:share", 3)) return callback?.({ ok: false, error: "Please wait before sharing another video." });
    const code = socketRoom.get(socket.id);
    const room = code ? rooms.get(code) : undefined;
    const videoId = String(payload.videoId ?? "");
    if (!room || !room.participants.has(socket.id)) return callback?.({ ok: false, error: "Join a room before sharing a video." });
    if (room.ownerId !== socket.id && !room.musicControllerIds.has(socket.id)) return callback?.({ ok: false, error: "Only the host or a person chosen by the host can play music." });
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return callback?.({ ok: false, error: "Invalid YouTube video ID." });
    room.videoId = videoId;
    room.videoPlayback = { action: "pause", currentTime: 0, updatedAt: Date.now() };
    room.updatedAt = Date.now();
    io.to(code!).emit("video:state", { videoId, playback: room.videoPlayback });
    callback?.({ ok: true });
  });

  socket.on("video:control", (payload: { action?: string; currentTime?: number } = {}, callback?: (result: { ok: boolean; error?: string }) => void) => {
    if (!allowEvent(socket, "video:control", 12)) return callback?.({ ok: false, error: "Please wait before changing playback again." });
    const code = socketRoom.get(socket.id);
    const room = code ? rooms.get(code) : undefined;
    if (!room || !room.participants.has(socket.id)) return callback?.({ ok: false, error: "Join a room before controlling playback." });
    if (room.ownerId !== socket.id && !room.musicControllerIds.has(socket.id)) return callback?.({ ok: false, error: "Only the host or a person chosen by the host can control playback." });
    if (!room.videoId) return callback?.({ ok: false, error: "Share a YouTube video before controlling playback." });
    if (payload.action !== "play" && payload.action !== "pause" && payload.action !== "seek") return callback?.({ ok: false, error: "Invalid playback action." });
    const currentTime = Number(payload.currentTime);
    if (!Number.isFinite(currentTime) || currentTime < 0 || currentTime > 21_600) return callback?.({ ok: false, error: "Playback position must be between 0 and 6 hours." });
    const action = payload.action === "seek" ? (room.videoPlayback?.action ?? "pause") : payload.action;
    room.videoPlayback = { action, currentTime, updatedAt: Date.now() };
    room.updatedAt = Date.now();
    io.to(code!).emit("video:playback", room.videoPlayback);
    callback?.({ ok: true });
  });

  socket.on("room:leave", () => leaveRoom(socket));
  socket.on("disconnect", () => {
    markDisconnected(socket);
    for (const key of rateBuckets.keys()) if (key.startsWith(`${socket.id}:`)) rateBuckets.delete(key);
  });
});

const cleanup = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (room.participants.size === 0 || now - room.updatedAt > ROOM_TTL_MS) {
      for (const participant of room.participants.values()) {
        socketRoom.delete(participant.id);
        const timer = disconnectTimers.get(disconnectTimerKey(code, participant.sessionId));
        if (timer) clearTimeout(timer);
        disconnectTimers.delete(disconnectTimerKey(code, participant.sessionId));
        io.sockets.sockets.get(participant.id)?.leave(code);
      }
      rooms.delete(code);
      io.to(code).emit("room:expired", { code });
    }
  }
  for (const [key, bucket] of rateBuckets) if (now - bucket.startedAt > 60_000) rateBuckets.delete(key);
}, 60_000);
cleanup.unref();

const shutdown = () => {
  clearInterval(cleanup);
  io.close();
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);

httpServer.listen(PORT, () => console.log(`Van Santai 7 server listening on :${PORT}`));
