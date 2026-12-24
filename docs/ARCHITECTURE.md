# Architecture

## Runtime

The repository is an npm workspaces monorepo:

- `apps/web`: React + TypeScript + Vite browser application.
- `apps/server`: Express health endpoint and Socket.IO room/chat service.
- Three.js renders the shared cabin, seated passengers and exterior environment in each browser.

## First-person van scene

- The default camera is mounted at the local participant's assigned passenger seat. Each client owns its camera orientation; camera movement is not broadcast.
- The cabin has two opposing passenger benches (three places each) and one forward-facing passenger seat, for seven seats total. The server assigns stable seat indices; room snapshots are sorted by seat index and reconnect restores the same position.
- Other participants are rendered as seated avatars. Basic appearance (skin tone, hair color/style and outfit color) is selected before joining and validated by the server. The local passenger is represented by first-person legs and hands rather than a third-person body covering the camera.
- Any passenger can send a rate-limited wave gesture. The server broadcasts the sender identity and timestamp; clients animate the remote avatar arm and local first-person hand.
- Pointer/touch drag and arrow keys rotate the camera within the cabin. The camera cannot fly outside the van.
- The road and forest are client-rendered. When the host starts the journey, the server broadcasts one `journeyStartedAt` timestamp. Each client derives the exterior scenery offset from that timestamp so late joiners and reconnecting clients catch up to the same journey position.

## Room admission and reconnect invariant

The Socket.IO server owns room membership. A room can hold at most seven participant records, including the owner. Admission is checked before a socket joins the Socket.IO room.

Each browser stores a random stable session ID. If a socket disconnects, its participant record is marked offline and its seat is reserved for 15 seconds. A new socket presenting the same session ID replaces that record and preserves its name, color, music permission and host role. If the grace period expires, the offline participant is removed and host handoff occurs to a connected member.

This is process-local state. The reconnect timer and room registry are not shared across server instances.

## Shared journey authority

- Only the room owner may start the journey.
- The server stores the first departure timestamp and broadcasts room state.
- Clients use the timestamp to calculate scenery movement and route phase; the current route cycles through 80 seconds of moonlit forest travel and a 20-second lakeside rest stop. Gentle camera sway is local to the passenger; camera direction remains local.
- The journey timestamp survives browser refresh while the in-memory room remains alive.

## Current boundaries

- Room state, reconnect reservations, journey state and chat history are in memory and are lost on server restart.
- The capacity invariant and reconnect grace period are process-local. Multi-instance deployment must use a shared coordinator and Redis-backed Socket.IO adapter before horizontal scaling.
- The current YouTube feature embeds a supplied video URL and enforces host-granted selection permissions; synchronized play/pause/seek is not implemented.
- No account system or server-side persistent user profile exists yet. Basic passenger appearance is selected in the browser and stored in the room state; the browser also keeps the local selection in localStorage.
- Voice/video and screen sharing are planned integrations, not current features.
- Real-device WebGL performance and visual quality still require manual testing on desktop and mobile browsers.
