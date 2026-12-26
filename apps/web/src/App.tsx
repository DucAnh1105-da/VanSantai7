import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { io, Socket } from "socket.io-client";
import VanScene3D from "./VanScene3D";
import CharacterPreview3D, { type AvatarAppearance } from "./CharacterPreview3D";

type Person = { id: string; seatIndex?: number; name: string; color: string; avatar?: AvatarAppearance; isOwner: boolean; connected?: boolean };
type Message = { id: string; participantId: string; name: string; text: string; sentAt: number };
type GestureName = "wave" | "laugh" | "nod" | "sleep" | "cheer" | "highfive";
type GestureEvent = { gesture: GestureName; startedAt: number };
type CabinAmbience = { lights: boolean; windowShades: boolean; ventilation: "off" | "low" | "high"; radio: "off" | "ambient" | "lofi" };
type JourneyEnvironment = { weather: "auto" | "clear" | "rain" | "fog"; timeOfDay: "auto" | "day" | "dusk" | "night" };
type MiniGame = { kind: "road-trip-trivia"; questionIndex: number; question: string; options: string[]; scores: Record<string, number>; answeredBy: string[]; startedAt: number };
type VideoPlayback = { action: "play" | "pause"; currentTime: number; updatedAt: number };
type RoomState = { code: string; capacity: number; count: number; participants: Person[]; musicControllerIds: string[]; cabinInteractions?: Record<string, boolean>; ambience: CabinAmbience; environment: JourneyEnvironment; restStopOpen: boolean; restStopOpenedAt: number | null; journeyPausedDurationMs: number; restStopActivity: { participantId: string; activity: "campfire" | "stretch" | "postcard"; createdAt: number } | null; miniGame: MiniGame | null; messages: Message[]; videoId?: string; videoPlayback?: VideoPlayback; journeyStartedAt?: number };
type Ack = { ok: boolean; error?: string; room?: RoomState; participantIds?: string[]; miniGame?: MiniGame; correct?: boolean };
const SERVER_URL = import.meta.env.VITE_SERVER_URL || (import.meta.env.DEV ? `${window.location.protocol}//${window.location.hostname}:3001` : window.location.origin);
function getClientSessionId() {
  const key = "van-session-id";
  const saved = localStorage.getItem(key);
  if (saved) return saved;
  const value = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `van-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  localStorage.setItem(key, value);
  return value;
}
const DEFAULT_AVATAR: AvatarAppearance = { skinTone: "#d8b99a", hairColor: "#30251f", outfitColor: "#536b57", hairStyle: "short", accessory: "none" };
const SKIN_OPTIONS = [
  { value: "#f2c9a5", label: "Light" }, { value: "#d8b99a", label: "Warm" },
  { value: "#b9815d", label: "Tan" }, { value: "#754c38", label: "Deep" },
];
const HAIR_OPTIONS = [
  { value: "#30251f", label: "Espresso" }, { value: "#6b4936", label: "Chestnut" },
  { value: "#b98b4b", label: "Honey" }, { value: "#202d37", label: "Midnight" },
];
const OUTFIT_OPTIONS = [
  { value: "#536b57", label: "Forest" }, { value: "#ad775e", label: "Terracotta" },
  { value: "#5c7180", label: "Ocean" }, { value: "#b49a70", label: "Sand" },
  { value: "#7d6a9f", label: "Lavender" }, { value: "#d17c65", label: "Coral" },
];
function loadSavedAvatar(): AvatarAppearance {
  try {
    const value = JSON.parse(localStorage.getItem("van-avatar") ?? "{}") as Partial<AvatarAppearance>;
    return {
      skinTone: SKIN_OPTIONS.some(option => option.value === value.skinTone) ? value.skinTone! : DEFAULT_AVATAR.skinTone,
      hairColor: HAIR_OPTIONS.some(option => option.value === value.hairColor) ? value.hairColor! : DEFAULT_AVATAR.hairColor,
      outfitColor: OUTFIT_OPTIONS.some(option => option.value === value.outfitColor) ? value.outfitColor! : DEFAULT_AVATAR.outfitColor,
      hairStyle: value.hairStyle === "curly" || value.hairStyle === "long" ? value.hairStyle : "short",
      accessory: value.accessory === "glasses" || value.accessory === "cap" || value.accessory === "headphones" ? value.accessory : "none",
    };
  } catch {
    return DEFAULT_AVATAR;
  }
}

export default function App() {
  const socket = useMemo<Socket>(() => io(SERVER_URL, { autoConnect: false }), []);
  const sessionId = useMemo(getClientSessionId, []);
  const [name, setName] = useState(localStorage.getItem("van-name") ?? "");
  const [avatar, setAvatar] = useState<AvatarAppearance>(loadSavedAvatar);
  const [code, setCode] = useState("");
  const [room, setRoom] = useState<RoomState | null>(null);
  const roomRef = useRef<RoomState | null>(null);
  const savedRoomCode = useRef(localStorage.getItem("van-room-code") ?? "");
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);
  const [youtube, setYoutube] = useState("");
  const [videoId, setVideoId] = useState("");
  const [videoPlayback, setVideoPlayback] = useState<VideoPlayback>({ action: "pause", currentTime: 0, updatedAt: 0 });
  const videoFrameRef = useRef<HTMLIFrameElement | null>(null);
  const [gestures, setGestures] = useState<Record<string, GestureEvent>>({});
  const [gestureNotice, setGestureNotice] = useState("");
  const [experienceNotice, setExperienceNotice] = useState("");
  const [gameNotice, setGameNotice] = useState("");
  const [lastGameResult, setLastGameResult] = useState<boolean | null>(null);

  useEffect(() => {
    socket.on("connect", () => {
      setConnected(true);
      const previousRoomCode = roomRef.current?.code ?? savedRoomCode.current;
      if (previousRoomCode) {
        socket.emit("room:join", { code: previousRoomCode, name: localStorage.getItem("van-name") || "Guest", sessionId, avatar: loadSavedAvatar() }, (result: Ack) => {
          if (result.ok && result.room) {
            roomRef.current = result.room;
            savedRoomCode.current = result.room.code;
            localStorage.setItem("van-room-code", result.room.code);
            setRoom(result.room);
            setMessages(result.room.messages);
            setVideoId(result.room.videoId ?? "");
            setVideoPlayback(result.room.videoPlayback ?? { action: "pause", currentTime: 0, updatedAt: 0 });
            setError("");
          } else {
            roomRef.current = null;
            savedRoomCode.current = "";
            localStorage.removeItem("van-room-code");
            setRoom(null);
            setMessages([]);
            setError(result.error ?? "Your previous room is no longer available.");
          }
        });
      }
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("room:state", (state: RoomState) => {
      roomRef.current = state;
      setRoom(state);
      setMessages(state.messages);
      setVideoId(state.videoId ?? "");
      setVideoPlayback(state.videoPlayback ?? { action: "pause", currentTime: 0, updatedAt: 0 });
    });
    socket.on("chat:message", (message: Message) => setMessages((current) => [...current.slice(-59), message]));
    socket.on("video:state", ({ videoId, playback }: { videoId: string; playback?: VideoPlayback }) => {
      setVideoId(videoId);
      setVideoPlayback(playback ?? { action: "pause", currentTime: 0, updatedAt: Date.now() });
    });
    socket.on("video:playback", (playback: VideoPlayback) => setVideoPlayback(playback));
    socket.on("experience:state", (event: { ambience: CabinAmbience; environment: JourneyEnvironment; restStopOpen: boolean; restStopOpenedAt: number | null; journeyPausedDurationMs: number; restStopActivity: RoomState["restStopActivity"] }) => {
      const current = roomRef.current;
      if (!current) return;
      const next = { ...current, ambience: event.ambience, environment: event.environment, restStopOpen: event.restStopOpen, restStopOpenedAt: event.restStopOpenedAt, journeyPausedDurationMs: event.journeyPausedDurationMs, restStopActivity: event.restStopActivity };
      roomRef.current = next;
      setRoom(next);
    });
    socket.on("rest-stop:activity", (event: { participantId: string; activity: "campfire" | "stretch" | "postcard"; participantName: string }) => {
      const current = roomRef.current;
      if (current) {
        const next = { ...current, restStopActivity: { participantId: event.participantId, activity: event.activity, createdAt: Date.now() } };
        roomRef.current = next;
        setRoom(next);
      }
      setExperienceNotice(`${event.participantName} shared a ${event.activity === "campfire" ? "campfire moment" : event.activity === "stretch" ? "stretch break" : "postcard"}.`);
    });
    socket.on("game:state", (miniGame: MiniGame) => {
      const current = roomRef.current;
      if (current) {
        const next = { ...current, miniGame };
        roomRef.current = next;
        setRoom(next);
      }
      setLastGameResult(null);
      setGameNotice("A new trivia question is ready!");
    });
    socket.on("game:answer-result", (event: { participantId: string; correct: boolean; scores: Record<string, number> }) => {
      const current = roomRef.current;
      if (current?.miniGame) {
        const next = { ...current, miniGame: { ...current.miniGame, scores: event.scores, answeredBy: [...current.miniGame.answeredBy, event.participantId] } };
        roomRef.current = next;
        setRoom(next);
      }
      if (event.participantId === socket.id) setLastGameResult(event.correct);
    });
    socket.on("cabin:interaction", (event: { interactionId: string; active: boolean }) => {
      const current = roomRef.current;
      if (!current) return;
      const nextRoom = {
        ...current,
        cabinInteractions: { ...(current.cabinInteractions ?? {}), [event.interactionId]: event.active },
      };
      roomRef.current = nextRoom;
      setRoom(nextRoom);
    });
    socket.on("avatar:gesture", (event: { participantId: string; gesture: GestureName; startedAt: number }) => {
      setGestures(current => ({ ...current, [event.participantId]: { gesture: event.gesture, startedAt: event.startedAt } }));
      const person = roomRef.current?.participants.find(item => item.id === event.participantId);
      const gestureLabels: Record<GestureName, string> = { wave: "waved hello", laugh: "shared a laugh", nod: "nodded", sleep: "is taking a nap", cheer: "is cheering", highfive: "sent a high-five" };
      setGestureNotice(`${person?.name ?? "A passenger"} ${gestureLabels[event.gesture]}`);
    });
    socket.connect();
    return () => { socket.removeAllListeners(); socket.disconnect(); };
  }, [socket]);

  function changeAvatar<K extends keyof AvatarAppearance>(key: K, value: AvatarAppearance[K]) {
    const next = { ...avatar, [key]: value };
    setAvatar(next);
    localStorage.setItem("van-avatar", JSON.stringify(next));
    if (roomRef.current) {
      socket.emit("avatar:update", { avatar: next }, (result: Ack) => {
        if (!result.ok) setError(result.error ?? "Could not update your avatar.");
      });
    }
  }
  function applyAvatarPreset(preset: "traveler" | "photographer" | "nightowl") {
    const presets: Record<typeof preset, AvatarAppearance> = {
      traveler: { skinTone: "#d8b99a", hairColor: "#6b4936", outfitColor: "#536b57", hairStyle: "short", accessory: "cap" },
      photographer: { skinTone: "#b9815d", hairColor: "#30251f", outfitColor: "#5c7180", hairStyle: "long", accessory: "glasses" },
      nightowl: { skinTone: "#f2c9a5", hairColor: "#202d37", outfitColor: "#7d6a9f", hairStyle: "curly", accessory: "headphones" },
    };
    const next = presets[preset];
    setAvatar(next);
    localStorage.setItem("van-avatar", JSON.stringify(next));
    if (roomRef.current) {
      socket.emit("avatar:update", { avatar: next }, (result: Ack) => {
        if (!result.ok) setError(result.error ?? "Could not update your avatar.");
      });
    }
  }
  function validName() {
    const clean = name.trim().slice(0, 24);
    if (!clean) { setError("Please enter a display name."); return false; }
    localStorage.setItem("van-name", clean); setError(""); return true;
  }
  function createRoom() {
    if (!validName()) return;
    socket.emit("room:create", { name: name.trim(), sessionId, avatar }, (result: Ack) => {
      if (result.ok && result.room) { roomRef.current = result.room; savedRoomCode.current = result.room.code; localStorage.setItem("van-room-code", result.room.code); setRoom(result.room); setMessages(result.room.messages); setVideoId(result.room.videoId ?? ""); setError(""); }
      else setError(result.error ?? "Could not create a room.");
    });
  }
  function joinRoom(event?: FormEvent) {
    event?.preventDefault();
    if (!validName()) return;
    socket.emit("room:join", { code, name: name.trim(), sessionId, avatar }, (result: Ack) => {
      if (result.ok && result.room) { roomRef.current = result.room; savedRoomCode.current = result.room.code; localStorage.setItem("van-room-code", result.room.code); setRoom(result.room); setMessages(result.room.messages); setError(""); }
      else setError(result.error ?? "Could not join this room.");
    });
  }
  function leaveRoom() {
    roomRef.current = null; savedRoomCode.current = ""; localStorage.removeItem("van-room-code"); socket.emit("room:leave"); setRoom(null); setMessages([]); setVideoId("");
  }
  function sendMessage(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim(); if (!text) return;
    socket.emit("chat:send", { text }, (result: Ack) => {
      if (!result.ok) setError(result.error ?? "Message could not be sent.");
      else setDraft("");
    });
  }
  function setMusicPermission(participantId: string, allowed: boolean) {
    if (!room) return;
    const current = room.musicControllerIds ?? [];
    const participantIds = allowed ? [...new Set([...current, participantId])] : current.filter(id => id !== participantId);
    socket.emit("music:permissions", { participantIds }, (result: Ack) => {
      if (!result.ok) {
        setError(result.error ?? "Could not update music permissions.");
        return;
      }
      const latest = roomRef.current;
      if (latest) {
        const nextRoom = { ...latest, musicControllerIds: result.participantIds ?? participantIds };
        roomRef.current = nextRoom;
        setRoom(nextRoom);
      }
      setError("");
    });
  }
  function shareVideo(event: FormEvent) {
    event.preventDefault();
    const match = youtube.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
    if (match) {
      socket.emit("video:share", { videoId: match[1] }, (result: Ack) => {
        if (!result.ok) setError(result.error ?? "Could not share this video.");
        else setError("");
      });
    } else setError("Paste a valid YouTube video link.");
  }
  function applyVideoPlayback(playback: VideoPlayback) {
    const target = "https://www.youtube-nocookie.com";
    const frame = videoFrameRef.current?.contentWindow;
    if (!frame) return;
    frame.postMessage(JSON.stringify({ event: "command", func: "seekTo", args: [playback.currentTime, true] }), target);
    frame.postMessage(JSON.stringify({ event: "command", func: playback.action === "play" ? "playVideo" : "pauseVideo", args: [] }), target);
  }
  function controlVideo(action: "play" | "pause" | "seek", offset = 0) {
    if (!canControlMusic || !videoId) return;
    const now = Date.now();
    const elapsed = videoPlayback.action === "play" ? Math.max(0, now - videoPlayback.updatedAt) / 1000 : 0;
    const current = videoPlayback.currentTime + elapsed;
    const currentTime = action === "seek" ? Math.max(0, current + offset) : current;
    const nextPlayback: VideoPlayback = {
      action: action === "seek" ? videoPlayback.action : action,
      currentTime,
      updatedAt: now,
    };
    applyVideoPlayback(nextPlayback);
    socket.emit("video:control", { action, currentTime }, (result: Ack) => {
      if (!result.ok) setError(result.error ?? "Playback control failed.");
      else setError("");
    });
  }
  useEffect(() => {
    if (videoId) applyVideoPlayback(videoPlayback);
  }, [videoId, videoPlayback]);
  function startJourney() {
    socket.emit("journey:start", {}, (result: Ack) => {
      if (!result.ok) setError(result.error ?? "The host could not start the journey.");
      else setError("");
    });
  }
  function updateCabinInteraction(interactionId: string, active: boolean) {
    socket.emit("cabin:interaction", { interactionId, active }, (result: Ack) => {
      if (!result.ok) setError(result.error ?? "Could not update that cabin object.");
      else setError("");
    });
  }
  function sendGesture(gesture: GestureName) {
    socket.emit("avatar:gesture", { gesture }, (result: Ack) => {
      if (!result.ok) setError(result.error ?? "Could not send the gesture.");
      else setError("");
    });
  }
  function updateExperience(payload: { ambience?: Partial<CabinAmbience>; environment?: Partial<JourneyEnvironment>; restStopOpen?: boolean }) {
    socket.emit("experience:update", payload, (result: Ack) => {
      if (!result.ok) setError(result.error ?? "Could not update the shared experience.");
      else if (result.room) {
        roomRef.current = result.room;
        setRoom(result.room);
        setError("");
      }
    });
  }
  function shareRestStopActivity(activity: "campfire" | "stretch" | "postcard") {
    socket.emit("rest-stop:activity", { activity }, (result: Ack) => {
      if (!result.ok) setError(result.error ?? "Could not share this activity.");
      else setError("");
    });
  }
  function startTrivia() {
    socket.emit("game:start", {}, (result: Ack) => {
      if (!result.ok) setError(result.error ?? "Could not start trivia.");
      else setError("");
    });
  }
  function answerTrivia(choice: number) {
    socket.emit("game:answer", { choice }, (result: Ack) => {
      if (!result.ok) setError(result.error ?? "Could not submit your answer.");
      else {
        setLastGameResult(Boolean(result.correct));
        setError("");
      }
    });
  }
  function changeSeat(value: string) {
    socket.emit("seat:change", { seatIndex: Number(value) }, (result: Ack) => {
      if (!result.ok) {
        setError(result.error ?? "Could not change seats.");
        return;
      }
      if (result.room) {
        roomRef.current = result.room;
        setRoom(result.room);
      }
      setError("");
    });
  }
  const shareUrl = room ? `${window.location.origin}/?room=${room.code}` : "";
  const isHost = Boolean(room?.participants.some(person => person.id === socket.id && person.isOwner));
  const myPerson = room?.participants.find(person => person.id === socket.id);
  const canControlMusic = Boolean(room && (isHost || (room.musicControllerIds ?? []).includes(socket.id ?? "")));
  useEffect(() => {
    const invite = new URLSearchParams(window.location.search).get("room");
    if (invite) setCode(invite.toUpperCase());
  }, []);

  return <main className={`app-shell ${room ? "app-shell-room" : ""}`}>
    <header className="topbar"><a className="brand" href="#"><span className="brand-mark">✳</span> van santai <b>7</b></a><div className="status"><i className={connected ? "online" : ""}/>{connected ? "Connected" : "Connecting…"}</div></header>
    {!room ? <section className="landing">
      <div className="hero-copy"><p className="eyebrow">YOUR LITTLE PLACE ON THE INTERNET</p><h1>Good vibes.<br/><em>Seven seats.</em></h1><p className="intro">A cozy little van for your favorite people. Drop in, catch up, share a song, and stay awhile.</p>
        <div className="seat-note"><span>✦</span> Just 7 people per van, including the host.</div></div>
      <div className="entry-card"><div className="card-icon">⌂</div><h2>Hop in the van</h2><p className="muted">Choose a name before you hit the road.</p>
        <label>Your name<input value={name} onChange={e => setName(e.target.value)} maxLength={24} placeholder="What should we call you?" /></label>
        <div className="avatar-customizer">
          <div className="avatar-customizer-heading"><div><b>Make your passenger</b><small>A little look that feels like you.</small></div><span>3D AVATAR</span></div>
          <CharacterPreview3D appearance={avatar} />
          <div className="avatar-presets" aria-label="Avatar presets">
            <button type="button" onClick={() => applyAvatarPreset("traveler")} aria-label="Traveler avatar preset">✦ Traveler</button>
            <button type="button" onClick={() => applyAvatarPreset("photographer")} aria-label="Photographer avatar preset">◎ Creator</button>
            <button type="button" onClick={() => applyAvatarPreset("nightowl")} aria-label="Night owl avatar preset">♫ Night owl</button>
          </div>
          <div className="avatar-selects">
            <label>Skin tone<select value={avatar.skinTone} onChange={e => changeAvatar("skinTone", e.target.value)}>{SKIN_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
            <label>Hair color<select value={avatar.hairColor} onChange={e => changeAvatar("hairColor", e.target.value)}>{HAIR_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
            <label>Hair style<select value={avatar.hairStyle} onChange={e => changeAvatar("hairStyle", e.target.value as AvatarAppearance["hairStyle"])}><option value="short">Short</option><option value="curly">Curly</option><option value="long">Long</option></select></label>
            <label>Outfit<select value={avatar.outfitColor} onChange={e => changeAvatar("outfitColor", e.target.value)}>{OUTFIT_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
            <label>Accessory<select aria-label="Avatar accessory" value={avatar.accessory} onChange={e => changeAvatar("accessory", e.target.value as AvatarAppearance["accessory"])}><option value="none">None</option><option value="glasses">Glasses</option><option value="cap">Cap</option><option value="headphones">Headphones</option></select></label>
          </div>
        </div>
        <button className="primary" onClick={createRoom} disabled={!connected}>Create a private van <span>↗</span></button>
        <div className="or"><span/>or join a friend<span/></div>
        <form onSubmit={joinRoom} className="join-form"><input aria-label="Room code" value={code} onChange={e => setCode(e.target.value.toUpperCase().slice(0,6))} placeholder="ENTER 6-DIGIT CODE" maxLength={6}/><button className="secondary" disabled={!connected || code.trim().length !== 6}>Join</button></form>
        {error && <p className="error">{error}</p>}
      </div>
      <div className="landing-art" aria-hidden="true"><div className="moon"/> <div className="hill hill-back"/><div className="hill hill-front"/><div className="van"><div className="van-window"/><div className="van-body"/><div className="wheel wheel-one"/><div className="wheel wheel-two"/><div className="van-light"/></div><span className="spark spark-one">✦</span><span className="spark spark-two">✧</span></div>
      <footer>MADE FOR THE MOMENTS IN BETWEEN <span>✳</span></footer>
    </section> : <section className="room-layout">
      <div className="room-main"><div className="room-heading"><div><p className="eyebrow">YOUR SHARED JOURNEY · {room.code}</p><h1>You’re on the road.</h1><p className="room-subtitle">Look around, find your friends, and enjoy the ride.</p></div><div className="room-heading-actions">{!room.journeyStartedAt && isHost ? <button className="start-journey" onClick={startJourney}>Start journey <span>↗</span></button> : <span className="journey-status">{room.journeyStartedAt ? "Journey underway" : "Waiting for host"}</span>}<label className="seat-picker">Your seat<select value={String(myPerson?.seatIndex ?? 0)} onChange={event => changeSeat(event.target.value)}>{Array.from({ length: room.capacity }, (_value, seatIndex) => { const occupant = room.participants.find(person => person.seatIndex === seatIndex); return <option key={seatIndex} value={seatIndex} disabled={Boolean(occupant && occupant.id !== socket.id)}>{occupant && occupant.id !== socket.id ? `Seat ${seatIndex + 1} · ${occupant.name}` : occupant ? `Seat ${seatIndex + 1} · You` : `Seat ${seatIndex + 1} · Available`}</option>; })}</select></label><div className="gesture-actions"><button className="wave-hello" onClick={() => sendGesture("wave")}>Wave <span>✋</span></button><button className="gesture-quick" onClick={() => sendGesture("cheer")} aria-label="Cheer">🎉</button><button className="gesture-quick" onClick={() => sendGesture("laugh")} aria-label="Laugh">😄</button><button className="gesture-quick" onClick={() => sendGesture("highfive")} aria-label="High five">🙌</button></div><button className="leave" onClick={leaveRoom}>Leave journey ↗</button></div></div>
        <VanScene3D participants={room.participants} capacity={room.capacity} count={room.count} currentParticipantId={socket.id ?? ""} journeyStartedAt={room.journeyStartedAt ?? null} gestures={gestures} cabinInteractions={room.cabinInteractions ?? {}} onCabinInteraction={updateCabinInteraction} ambience={room.ambience} environment={room.environment} restStopOpen={room.restStopOpen} restStopOpenedAt={room.restStopOpenedAt} journeyPausedDurationMs={room.journeyPausedDurationMs} />
        <details className="room-tools avatar-room-tools"><summary className="journey-tools-toggle">Your avatar · customize appearance</summary><div className="room-tools-content"><section className="tool-card"><div className="tool-title"><span>✦</span><div><b>Your passenger profile</b><small>Changes appear to everyone in the van.</small></div></div><div className="avatar-presets" aria-label="In-room avatar presets"><button type="button" onClick={() => applyAvatarPreset("traveler")} aria-label="Traveler avatar preset">✦ Traveler</button><button type="button" onClick={() => applyAvatarPreset("photographer")} aria-label="Photographer avatar preset">◎ Creator</button><button type="button" onClick={() => applyAvatarPreset("nightowl")} aria-label="Night owl avatar preset">♫ Night owl</button></div><div className="avatar-selects"><label>Skin tone<select aria-label="Room avatar skin tone" value={avatar.skinTone} onChange={e => changeAvatar("skinTone", e.target.value)}>{SKIN_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label><label>Hair color<select aria-label="Room avatar hair color" value={avatar.hairColor} onChange={e => changeAvatar("hairColor", e.target.value)}>{HAIR_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label><label>Hair style<select aria-label="Room avatar hair style" value={avatar.hairStyle} onChange={e => changeAvatar("hairStyle", e.target.value as AvatarAppearance["hairStyle"])}><option value="short">Short</option><option value="curly">Curly</option><option value="long">Long</option></select></label><label>Outfit<select aria-label="Room avatar outfit" value={avatar.outfitColor} onChange={e => changeAvatar("outfitColor", e.target.value)}>{OUTFIT_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label><label>Accessory<select aria-label="Room avatar accessory" value={avatar.accessory} onChange={e => changeAvatar("accessory", e.target.value as AvatarAppearance["accessory"])}><option value="none">None</option><option value="glasses">Glasses</option><option value="cap">Cap</option><option value="headphones">Headphones</option></select></label></div></section></div></details>
        {gestureNotice && <div className="gesture-notice" role="status">{gestureNotice}</div>}

        <details className="room-tools journey-tools"><summary className="journey-tools-toggle">Trip controls · music · invite</summary><div className="room-tools-content"><section className="tool-card"><div className="tool-title"><span>♫</span><div><b>Watch together</b><small>Share a YouTube video</small></div></div><form className="video-form" onSubmit={shareVideo}><input value={youtube} onChange={e=>setYoutube(e.target.value)} placeholder="Paste a YouTube link" disabled={!canControlMusic}/><button className="secondary" disabled={!canControlMusic}>Share</button></form>{videoId && <><div className="video-frame"><iframe ref={videoFrameRef} src={`https://www.youtube-nocookie.com/embed/${videoId}?enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}&playsinline=1&controls=0&rel=0`} title="Shared YouTube video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; autoplay" allowFullScreen onLoad={() => applyVideoPlayback(videoPlayback)}/></div><div className="video-sync-controls"><button className="secondary" onClick={() => controlVideo("seek", -10)} disabled={!canControlMusic} aria-label="Seek backward 10 seconds">−10s</button><button className="secondary playback-toggle" onClick={() => controlVideo(videoPlayback.action === "play" ? "pause" : "play")} disabled={!canControlMusic}>{videoPlayback.action === "play" ? "Pause" : "Play"}</button><button className="secondary" onClick={() => controlVideo("seek", 10)} disabled={!canControlMusic} aria-label="Seek forward 10 seconds">+10s</button><small>Playback controls are shared with everyone in the van.</small></div></>}
          {!canControlMusic && <p className="music-note">Only the host and people chosen by the host can change the music.</p>}
          {isHost && <div className="music-permissions"><b>Who can change the music?</b><small>You are the host. Choose who gets music controls.</small>{room.participants.filter(person => !person.isOwner).map(person => <label className="music-person" key={person.id}><span>{person.name}</span><input type="checkbox" checked={(room.musicControllerIds ?? []).includes(person.id)} onChange={event => setMusicPermission(person.id, event.target.checked)} /></label>)}
          </div>}
        </section><section className="tool-card experience-card"><div className="tool-title"><span>✧</span><div><b>Make the van yours</b><small>Shared cabin mood and journey settings</small></div></div>
          <div className="experience-control-grid">
            <label>Cabin lights<select value={room.ambience.lights ? "on" : "off"} onChange={e=>updateExperience({ambience:{lights:e.target.value==="on"}})}><option value="on">Warm lights on</option><option value="off">Lights dimmed</option></select></label>
            <label>Window shades<select value={room.ambience.windowShades ? "closed" : "open"} onChange={e=>updateExperience({ambience:{windowShades:e.target.value==="closed"}})}><option value="open">Open view</option><option value="closed">Shades closed</option></select></label>
            <label>Ventilation<select value={room.ambience.ventilation} onChange={e=>updateExperience({ambience:{ventilation:e.target.value as CabinAmbience["ventilation"]}})}><option value="off">Off</option><option value="low">Gentle breeze</option><option value="high">Fresh air</option></select></label>
            <label>Radio mood<select value={room.ambience.radio} onChange={e=>updateExperience({ambience:{radio:e.target.value as CabinAmbience["radio"]}})}><option value="off">Quiet</option><option value="ambient">Ambient</option><option value="lofi">Lo-fi mood</option></select></label>
            {isHost && <label>Weather<select value={room.environment.weather} onChange={e=>updateExperience({environment:{weather:e.target.value as JourneyEnvironment["weather"]}})}><option value="auto">Automatic</option><option value="clear">Clear</option><option value="rain">Rain</option><option value="fog">Fog</option></select></label>}
            {isHost && <label>Time of day<select value={room.environment.timeOfDay} onChange={e=>updateExperience({environment:{timeOfDay:e.target.value as JourneyEnvironment["timeOfDay"]}})}><option value="auto">Automatic route</option><option value="day">Day</option><option value="dusk">Dusk</option><option value="night">Night</option></select></label>}
          </div>
          {isHost && <button className="secondary" onClick={()=>updateExperience({restStopOpen:!room.restStopOpen})}>{room.restStopOpen ? "Close shared rest stop" : "Open shared rest stop"}</button>}
          {room.restStopOpen && <div className="rest-stop-actions"><b>At the lakeside stop</b><div><button className="secondary" onClick={()=>shareRestStopActivity("campfire")}>🔥 Campfire</button><button className="secondary" onClick={()=>shareRestStopActivity("stretch")}>🧘 Stretch</button><button className="secondary" onClick={()=>shareRestStopActivity("postcard")}>💌 Postcard</button></div></div>}
          {experienceNotice && <p className="experience-feedback" role="status">{experienceNotice}</p>}
        </section>
        <section className="tool-card game-card"><div className="tool-title"><span>✦</span><div><b>Road-trip trivia</b><small>A quick game for the whole van</small></div></div>
          {room.miniGame ? <><p className="trivia-question">{room.miniGame.question}</p><div className="trivia-options">{room.miniGame.options.map((option,index)=><button className="secondary" key={option} disabled={room.miniGame!.answeredBy.includes(socket.id ?? "")} onClick={()=>answerTrivia(index)}>{option}</button>)}</div><p className="game-feedback">{lastGameResult===null ? (room.miniGame.answeredBy.includes(socket.id ?? "") ? "Answer received. Waiting for the next question." : "Choose your answer.") : lastGameResult ? "Correct! +1 point." : "Not quite — try the next round."}</p><div className="trivia-scores">{Object.entries(room.miniGame.scores).map(([id,score])=><span key={id}>{room.participants.find(p=>p.id===id)?.name ?? "Passenger"}: {score}</span>)}</div></> : <p className="muted">The host can start a round whenever everyone is ready.</p>}
          {isHost && <button className="secondary" onClick={startTrivia}> {room.miniGame ? "Next question" : "Start trivia"} </button>}
          {gameNotice && <p className="experience-feedback" role="status">{gameNotice}</p>}
        </section><section className="tool-card invite-card"><div className="tool-title"><span>↗</span><div><b>Bring your people</b><small>One link, seven seats total</small></div></div><div className="invite-code">{room.code}</div><button className="secondary copy" onClick={()=>navigator.clipboard.writeText(shareUrl).then(()=>setError("Invite link copied!")).catch(()=>setError("Copy failed — share code "+room.code))}>Copy invite link</button></section></div></details>
      </div>
      <details className="chat-panel chat-drawer"><summary className="chat-head chat-drawer-toggle"><div><p className="eyebrow">THE GROUP CHAT</p><h2>Little messages</h2></div><span className="member-count">{room.count}/{room.capacity}</span></summary><div className="people-list">{room.participants.map(p=><span key={p.id} title={p.name}><i style={{background:p.avatar?.outfitColor ?? p.color}}/>{p.name}{p.isOwner && " · host"}{p.connected === false && " · reconnecting"}</span>)}</div><div className="messages">{messages.length===0 ? <div className="chat-empty"><span>☁</span><b>It’s quiet in here.</b><small>Say hi and get things rolling.</small></div> : messages.map(m=><article className={m.participantId===socket.id ? "message mine" : "message"} key={m.id}><b>{m.name}</b><p>{m.text}</p><time>{new Date(m.sentAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</time></article>)}</div><form className="message-form" onSubmit={sendMessage}><input value={draft} onChange={e=>setDraft(e.target.value)} maxLength={500} placeholder="Send a little something…"/><button aria-label="Send message" disabled={!draft.trim()}>↑</button></form>{error && <p className="error chat-error">{error}</p>}</details>
    </section>}
  </main>;
}
