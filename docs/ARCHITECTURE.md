# Architecture

## Runtime

The repository is an npm workspaces monorepo:

- `apps/web`: React + TypeScript + Vite browser application.
- `apps/server`: Express health endpoint and Socket.IO room/chat service.

## Room admission invariant

The Socket.IO server owns room membership. For each `room:join` request it looks up the room and checks `participants.size >= 7` before adding the socket. JavaScript event handlers execute serially within the Node.js process, so two join events cannot interleave between the capacity check and insertion in this single-process implementation.

The owner is inserted into the same participant map as every guest, so the limit includes the owner. A full room returns a negative acknowledgement and does not join the socket to the Socket.IO room.

## Current boundaries

- Room state and chat history are in memory and are lost on server restart.
- The capacity invariant is process-local. Multi-instance deployment must use a Redis-backed atomic admission operation (or another shared coordinator) before it is safe to scale horizontally.
- The current YouTube feature embeds a supplied video URL; playback synchronization is not implemented.
- No account system or persistent user profile exists yet.
- Voice/video and screen sharing are planned integrations, not current features.
