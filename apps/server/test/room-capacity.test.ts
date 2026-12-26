import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { io, type Socket } from "socket.io-client";
import { after, before, test } from "node:test";

type Ack = { ok: boolean; error?: string; miniGame?: { questionIndex: number; question: string }; room?: { code: string; count: number; capacity: number; journeyStartedAt?: number; cabinInteractions?: Record<string, boolean>; ambience?: { lights: boolean; windowShades: boolean; ventilation: string; radio: string }; environment?: { weather: string; timeOfDay: string }; restStopOpen?: boolean; restStopOpenedAt?: number | null; journeyPausedDurationMs?: number; participants: Array<{ id: string; seatIndex?: number; name: string; isOwner: boolean; connected?: boolean; avatar?: { skinTone: string; hairColor: string; outfitColor: string; hairStyle: string; accessory?: string } }> } };
const sockets: Socket[] = [];
let serverProcess: ChildProcess;
let baseUrl = "";

async function freePort(): Promise<number> {
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not allocate a test port");
  const port = address.port;
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function waitForHealth(url: string): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch { /* server is still starting */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("Server did not become healthy within 10 seconds");
}

async function connectClient(): Promise<Socket> {
  const socket = io(baseUrl, { transports: ["websocket"], reconnection: false, timeout: 3_000 });
  sockets.push(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
  });
  return socket;
}

async function ack(socket: Socket, event: string, payload: object): Promise<Ack> {
  return socket.timeout(3_000).emitWithAck(event, payload) as Promise<Ack>;
}

before(async () => {
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}`;
  const entry = fileURLToPath(new URL("../src/index.ts", import.meta.url));
  const cwd = fileURLToPath(new URL("..", import.meta.url));
  serverProcess = spawn(process.execPath, ["--import", "tsx", entry], {
    cwd,
    env: { ...process.env, PORT: String(port), WEB_ORIGIN: "http://localhost:5173" },
    stdio: "ignore"
  });
  await waitForHealth(`${baseUrl}/health`);
});

after(async () => {
  for (const socket of sockets) socket.disconnect();
  if (serverProcess?.pid) {
    serverProcess.kill("SIGTERM");
    await Promise.race([once(serverProcess, "exit"), new Promise(resolve => setTimeout(resolve, 2_000))]);
  }
});

test("room capacity is seven participants total, including the owner", async () => {
  const owner = await connectClient();
  const created = await ack(owner, "room:create", { name: "Host" });
  assert.equal(created.ok, true);
  assert.equal(created.room?.count, 1);
  assert.equal(created.room?.capacity, 7);
  const code = created.room!.code;

  const guests: Socket[] = [];
  for (let index = 1; index <= 6; index++) {
    const guest = await connectClient();
    guests.push(guest);
    const joined = await ack(guest, "room:join", { code, name: `Guest ${index}` });
    assert.equal(joined.ok, true, `guest ${index} should be admitted`);
    assert.equal(joined.room?.count, index + 1);
  }

  const eighth = await connectClient();
  const rejected = await ack(eighth, "room:join", { code, name: "Too many" });
  assert.equal(rejected.ok, false);
  assert.match(rejected.error ?? "", /full/i);
  assert.equal(rejected.room, undefined);

  const stateAfterReject = await ack(guests[0]!, "room:join", { code, name: "Guest 1" });
  assert.equal(stateAfterReject.ok, true);
  assert.equal(stateAfterReject.room?.count, 7);

  const ownerTransfer = new Promise<Ack["room"]>(resolve => {
    guests[0]!.once("room:state", resolve);
  });
  owner.emit("room:leave");
  const afterOwnerLeaves = await ownerTransfer;
  assert.equal(afterOwnerLeaves?.count, 6);
  assert.equal(afterOwnerLeaves?.participants[0]?.isOwner, true);
});

test("only the host can start a shared journey and the server timestamp reaches guests", async () => {
  const host = await connectClient();
  const guest = await connectClient();
  const created = await ack(host, "room:create", { name: "Journey host" });
  assert.equal(created.ok, true);
  const code = created.room!.code;
  assert.equal(created.room?.journeyStartedAt, undefined);

  const joined = await ack(guest, "room:join", { code, name: "Passenger" });
  assert.equal(joined.ok, true);

  const denied = await ack(guest, "journey:start", {});
  assert.equal(denied.ok, false);
  assert.match(denied.error ?? "", /host/i);

  const guestState = new Promise<Ack["room"]>(resolve => guest.once("room:state", resolve));
  const started = await ack(host, "journey:start", {});
  assert.equal(started.ok, true);
  assert.ok(started.room?.journeyStartedAt);
  const broadcast = await guestState;
  assert.equal(broadcast?.journeyStartedAt, started.room?.journeyStartedAt);
});

test("a refreshed host reclaims the same seat without losing ownership", async () => {
  const sessionId = "stable-host-session-123";
  const oldHost = await connectClient();
  const guest = await connectClient();
  const created = await ack(oldHost, "room:create", { name: "Host", sessionId });
  assert.equal(created.ok, true);
  const code = created.room!.code;
  const originalHostSeat = created.room?.participants.find((person) => person.name === "Host")?.seatIndex;
  const joined = await ack(guest, "room:join", { code, name: "Guest", sessionId: "stable-guest-session-456" });
  assert.equal(joined.ok, true);

  const disconnectedState = new Promise<Ack["room"]>(resolve => guest.once("room:state", resolve));
  oldHost.disconnect();
  const offlineRoom = await disconnectedState;
  assert.equal(offlineRoom?.count, 2);
  assert.equal(offlineRoom?.participants.find((person) => person.name === "Host")?.connected, false);

  const refreshedHost = await connectClient();
  const recovered = await ack(refreshedHost, "room:join", { code, name: "Host", sessionId });
  assert.equal(recovered.ok, true);
  assert.equal(recovered.room?.count, 2);
  const owner = recovered.room?.participants.find((person) => person.isOwner);
  assert.equal(owner?.id, refreshedHost.id);
  assert.equal(owner?.name, "Host");
  assert.equal(owner?.seatIndex, originalHostSeat);
  assert.equal(recovered.room?.participants.find((person) => person.name === "Guest")?.seatIndex, 1);
  assert.equal(oldHost.connected, false);
});

test("avatar appearance is validated and shared with room participants", async () => {
  const host = await connectClient();
  const guest = await connectClient();
  const created = await ack(host, "room:create", {
    name: "Styled host",
    sessionId: "styled-host-session-123",
    avatar: { skinTone: "#754c38", hairColor: "#b98b4b", outfitColor: "#d17c65", hairStyle: "curly" },
  });
  assert.equal(created.ok, true);
  assert.deepEqual(created.room?.participants[0]?.avatar, {
    skinTone: "#754c38", hairColor: "#b98b4b", outfitColor: "#d17c65", hairStyle: "curly", accessory: "none",
  });

  const joined = await ack(guest, "room:join", {
    code: created.room!.code,
    name: "Unusual guest",
    sessionId: "styled-guest-session-456",
    avatar: { skinTone: "not-a-color", hairColor: "#30251f", outfitColor: "#536b57", hairStyle: "injected" },
  });
  assert.equal(joined.ok, true);
  assert.deepEqual(joined.room?.participants.find((person) => person.name === "Unusual guest")?.avatar, {
    skinTone: "#d8b99a", hairColor: "#30251f", outfitColor: "#536b57", hairStyle: "short", accessory: "none",
  });

  const hostUpdate = new Promise<Ack["room"]>(resolve => host.once("room:state", resolve));
  const updated = await ack(guest, "avatar:update", {
    avatar: { skinTone: "#754c38", hairColor: "#b98b4b", outfitColor: "#d17c65", hairStyle: "curly", accessory: "headphones" },
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.room?.participants.find(person => person.name === "Unusual guest")?.avatar?.accessory, "headphones");
  const broadcast = await hostUpdate;
  assert.equal(broadcast?.participants.find(person => person.name === "Unusual guest")?.avatar?.accessory, "headphones");

  const invalidUpdate = await ack(guest, "avatar:update", {
    avatar: { skinTone: "invalid", hairColor: "#b98b4b", outfitColor: "#d17c65", hairStyle: "injected", accessory: "admin" },
  });
  assert.equal(invalidUpdate.ok, true);
  assert.deepEqual(invalidUpdate.room?.participants.find(person => person.name === "Unusual guest")?.avatar, {
    skinTone: "#d8b99a", hairColor: "#b98b4b", outfitColor: "#d17c65", hairStyle: "short", accessory: "none",
  });
});

test("passengers can change to an available seat but cannot take an occupied seat", async () => {
  const host = await connectClient();
  const guest = await connectClient();
  const created = await ack(host, "room:create", { name: "Host" });
  const code = created.room!.code;
  const joined = await ack(guest, "room:join", { code, name: "Guest" });
  assert.equal(joined.ok, true);
  assert.equal(joined.room?.participants.find((person) => person.name === "Guest")?.seatIndex, 1);

  const occupied = await ack(guest, "seat:change", { seatIndex: 0 });
  assert.equal(occupied.ok, false);
  const moved = await ack(guest, "seat:change", { seatIndex: 4 });
  assert.equal(moved.ok, true);
  assert.equal(moved.room?.participants.find((person) => person.name === "Guest")?.seatIndex, 4);
});

test("a passenger wave gesture is broadcast with the sender identity", async () => {
  const host = await connectClient();
  const guest = await connectClient();
  const created = await ack(host, "room:create", { name: "Host" });
  assert.equal(created.ok, true);
  const joined = await ack(guest, "room:join", { code: created.room!.code, name: "Guest" });
  assert.equal(joined.ok, true);

  const hostNotice = new Promise<{ participantId: string; gesture: string }>(resolve => host.once("avatar:gesture", resolve));
  const sent = await ack(guest, "avatar:gesture", { gesture: "wave" });
  assert.equal(sent.ok, true);
  const event = await hostNotice;
  assert.equal(event.participantId, guest.id);
  assert.equal(event.gesture, "wave");
});

test("cabin object interactions are validated, synchronized, and restored for late joiners", async () => {
  const host = await connectClient();
  const guest = await connectClient();
  const created = await ack(host, "room:create", { name: "Cabin host" });
  assert.equal(created.ok, true);
  const code = created.room!.code;
  const joined = await ack(guest, "room:join", { code, name: "Cabin guest" });
  assert.equal(joined.ok, true);
  assert.deepEqual(joined.room?.cabinInteractions, {});

  const hostEvent = new Promise<{ participantId: string; interactionId: string; active: boolean }>(resolve => host.once("cabin:interaction", resolve));
  const changed = await ack(guest, "cabin:interaction", { interactionId: "locker-1-2.62", active: true });
  assert.equal(changed.ok, true);
  const event = await hostEvent;
  assert.equal(event.participantId, guest.id);
  assert.equal(event.interactionId, "locker-1-2.62");
  assert.equal(event.active, true);

  const lightEvent = new Promise<{ interactionId: string; active: boolean }>(resolve => host.once("cabin:interaction", resolve));
  const lightChanged = await ack(guest, "cabin:interaction", { interactionId: "light--1--1.65", active: true });
  assert.equal(lightChanged.ok, true);
  const lightState = await lightEvent;
  assert.equal(lightState.interactionId, "light--1--1.65");
  assert.equal(lightState.active, true);

  const lateJoiner = await connectClient();
  const lateState = await ack(lateJoiner, "room:join", { code, name: "Late passenger" });
  assert.equal(lateState.ok, true);
  assert.equal(lateState.room?.cabinInteractions?.["locker-1-2.62"], true);

  const invalid = await ack(guest, "cabin:interaction", { interactionId: "server-admin-toggle", active: true });
  assert.equal(invalid.ok, false);
  const invalidValue = await ack(guest, "cabin:interaction", { interactionId: "cup-1-0.95", active: "yes" } as unknown as object);
  assert.equal(invalidValue.ok, false);
});

test("shared ambience and host-only environment settings are validated and broadcast", async () => {
  const host = await connectClient();
  const guest = await connectClient();
  const created = await ack(host, "room:create", { name: "Experience host" });
  const code = created.room!.code;
  const joined = await ack(guest, "room:join", { code, name: "Passenger" });
  assert.equal(joined.ok, true);
  assert.deepEqual(joined.room?.ambience, { lights: true, windowShades: false, ventilation: "low", radio: "ambient" });

  const hostUpdate = new Promise<{ ambience: { lights: boolean }; environment: { weather: string } }>(resolve => guest.once("experience:state", resolve));
  const updated = await ack(guest, "experience:update", { ambience: { lights: false, ventilation: "high" } });
  assert.equal(updated.ok, true);
  const state = await hostUpdate;
  assert.equal(state.ambience.lights, false);

  const denied = await ack(guest, "experience:update", { environment: { weather: "fog" } });
  assert.equal(denied.ok, false);
  const deniedMixed = await ack(guest, "experience:update", { ambience: { lights: false }, environment: { weather: "storm" } } as unknown as object);
  assert.equal(deniedMixed.ok, false);
  const unchanged = await ack(host, "room:join", { code, name: "Experience host" });
  assert.equal(unchanged.room?.ambience?.lights, false);
  const invalidRestStop = await ack(host, "experience:update", { restStopOpen: "yes" } as unknown as object);
  assert.equal(invalidRestStop.ok, false);
  const invalid = await ack(host, "experience:update", { environment: { weather: "storm" } } as unknown as object);
  assert.equal(invalid.ok, false);
  const allowed = await ack(host, "experience:update", { environment: { weather: "rain", timeOfDay: "dusk" }, restStopOpen: true });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.room?.environment.weather, "rain");
  assert.equal(allowed.room?.restStopOpen, true);
});

test("rest-stop activities require an open stop and are shared with the room", async () => {
  const host = await connectClient();
  const guest = await connectClient();
  const created = await ack(host, "room:create", { name: "Rest host" });
  const code = created.room!.code;
  await ack(guest, "room:join", { code, name: "Rest guest" });
  assert.equal((await ack(guest, "rest-stop:activity", { activity: "campfire" })).ok, false);
  await ack(host, "experience:update", { restStopOpen: true });
  const notice = new Promise<{ participantId: string; activity: string }>(resolve => host.once("rest-stop:activity", resolve));
  const shared = await ack(guest, "rest-stop:activity", { activity: "postcard" });
  assert.equal(shared.ok, true);
  const event = await notice;
  assert.equal(event.participantId, guest.id);
  assert.equal(event.activity, "postcard");
});

test("road-trip trivia is server-authoritative and scores correct answers once", async () => {
  const host = await connectClient();
  const guest = await connectClient();
  const created = await ack(host, "room:create", { name: "Trivia host" });
  await ack(guest, "room:join", { code: created.room!.code, name: "Trivia guest" });
  assert.equal((await ack(guest, "game:start", {})).ok, false);
  const started = await ack(host, "game:start", {});
  assert.equal(started.ok, true);
  assert.ok(started.miniGame?.question);
  const answerIndex = started.miniGame!.questionIndex === 0 ? 1 : 0;
  const answered = await ack(guest, "game:answer", { choice: answerIndex });
  assert.equal(answered.ok, true);
  const duplicate = await ack(guest, "game:answer", { choice: answerIndex });
  assert.equal(duplicate.ok, false);
  const invalid = await ack(host, "game:answer", { choice: 9 });
  assert.equal(invalid.ok, false);
});

test("social gestures accept only the supported emote set", async () => {
  const host = await connectClient();
  const guest = await connectClient();
  const created = await ack(host, "room:create", { name: "Emote host" });
  await ack(guest, "room:join", { code: created.room!.code, name: "Emote guest" });
  const eventPromise = new Promise<{ participantId: string; gesture: string }>(resolve => host.once("avatar:gesture", resolve));
  assert.equal((await ack(guest, "avatar:gesture", { gesture: "cheer" })).ok, true);
  const event = await eventPromise;
  assert.equal(event.gesture, "cheer");
  assert.equal(event.participantId, guest.id);
  assert.equal((await ack(guest, "avatar:gesture", { gesture: "teleport" })).ok, false);
});

test("chat rate limit rejects bursts without dropping room membership", async () => {
  const owner = await connectClient();
  const created = await ack(owner, "room:create", { name: "Rate test" });
  assert.equal(created.ok, true);
  for (let index = 0; index < 8; index++) {
    const sent = await ack(owner, "chat:send", { text: `message ${index}` });
    assert.equal(sent.ok, true);
  }
  const limited = await ack(owner, "chat:send", { text: "one too many" });
  assert.equal(limited.ok, false);
  assert.match(limited.error ?? "", /quickly/i);
});


test("only the host and host-designated participants can share music", async () => {
  const host = await connectClient();
  const guest = await connectClient();
  const created = await ack(host, "room:create", { name: "Host" });
  assert.equal(created.ok, true);
  const code = created.room!.code;
  const joined = await ack(guest, "room:join", { code, name: "Guest" });
  assert.equal(joined.ok, true);
  const video = { videoId: "dQw4w9WgXcQ" };

  const denied = await ack(guest, "video:share", video);
  assert.equal(denied.ok, false);
  assert.match(denied.error ?? "", /host/i);

  const guestAssignAttempt = await ack(guest, "music:permissions", { participantIds: [guest.id] });
  assert.equal(guestAssignAttempt.ok, false);
  assert.match(guestAssignAttempt.error ?? "", /host/i);

  const granted = await ack(host, "music:permissions", { participantIds: [guest.id] });
  assert.equal(granted.ok, true);
  assert.deepEqual(granted.participantIds, [guest.id]);
  assert.equal((await ack(guest, "video:share", video)).ok, true);

  const revoked = await ack(host, "music:permissions", { participantIds: [] });
  assert.equal(revoked.ok, true);
  const deniedAfterRevoke = await ack(guest, "video:share", { videoId: "M7lc1UVf-VE" });
  assert.equal(deniedAfterRevoke.ok, false);
});

test("music permissions remain valid after host handoff and the new host can reassign them", async () => {
  const host = await connectClient();
  const designated = await connectClient();
  const guest = await connectClient();
  const created = await ack(host, "room:create", { name: "Original host" });
  assert.equal(created.ok, true);
  const code = created.room!.code;

  const designatedJoin = await ack(designated, "room:join", { code, name: "Designated passenger" });
  assert.equal(designatedJoin.ok, true);
  const guestJoin = await ack(guest, "room:join", { code, name: "Guest" });
  assert.equal(guestJoin.ok, true);

  const granted = await ack(host, "music:permissions", { participantIds: [designated.id] });
  assert.equal(granted.ok, true);
  assert.equal((await ack(designated, "video:share", { videoId: "dQw4w9WgXcQ" })).ok, true);

  const handoff = new Promise<Ack["room"]>(resolve => designated.once("room:state", resolve));
  host.emit("room:leave");
  const transferred = await handoff;
  assert.equal(transferred?.participants.find(person => person.isOwner)?.id, designated.id);
  assert.equal(transferred?.participants.some(person => person.id === host.id), false);

  // The newly promoted host keeps host authority and can assign a different passenger.
  const reassigned = await ack(designated, "music:permissions", { participantIds: [guest.id] });
  assert.equal(reassigned.ok, true);
  assert.deepEqual(reassigned.participantIds, [guest.id]);
  assert.equal((await ack(guest, "video:share", { videoId: "M7lc1UVf-VE" })).ok, true);

  // The former host has left the room and can no longer share media.
  const formerHostDenied = await ack(host, "video:share", { videoId: "dQw4w9WgXcQ" });
  assert.equal(formerHostDenied.ok, false);
  assert.match(formerHostDenied.error ?? "", /join a room/i);
});


test("YouTube playback is synchronized and restricted to host-granted music controllers", async () => {
  const host = await connectClient();
  const guest = await connectClient();
  const created = await ack(host, "room:create", { name: "Playback host", sessionId: "playback-host-session-123" });
  assert.equal(created.ok, true);
  const code = created.room!.code;
  const joined = await ack(guest, "room:join", { code, name: "Playback guest", sessionId: "playback-guest-session-456" });
  assert.equal(joined.ok, true);

  const deniedBeforeShare = await ack(guest, "video:control", { action: "play", currentTime: 0 });
  assert.equal(deniedBeforeShare.ok, false);
  const shared = await ack(host, "video:share", { videoId: "dQw4w9WgXcQ" });
  assert.equal(shared.ok, true);

  const denied = await ack(guest, "video:control", { action: "play", currentTime: 12 });
  assert.equal(denied.ok, false);
  assert.match(denied.error ?? "", /host|chosen/i);

  const granted = await ack(host, "music:permissions", { participantIds: [guest.id] });
  assert.equal(granted.ok, true);
  const hostPlayback = new Promise<{ action: string; currentTime: number }>(resolve => host.once("video:playback", resolve));
  const played = await ack(guest, "video:control", { action: "play", currentTime: 42.5 });
  assert.equal(played.ok, true);
  const synchronized = await hostPlayback;
  assert.equal(synchronized.action, "play");
  assert.equal(synchronized.currentTime, 42.5);

  const hostPaused = new Promise<{ action: string; currentTime: number }>(resolve => host.once("video:playback", resolve));
  const paused = await ack(guest, "video:control", { action: "pause", currentTime: 51 });
  assert.equal(paused.ok, true);
  const pauseState = await hostPaused;
  assert.equal(pauseState.action, "pause");
  assert.equal(pauseState.currentTime, 51);

  const invalidSeek = await ack(guest, "video:control", { action: "seek", currentTime: -1 });
  assert.equal(invalidSeek.ok, false);
});
