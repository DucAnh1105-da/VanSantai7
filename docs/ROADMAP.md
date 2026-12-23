# Van Santai 7 — Roadmap

Capacity is fixed at **7 simultaneous participants per room, including the room owner**.

## M0 — Repository and runnable foundation
- [x] Initialize monorepo and documentation.
- [x] React/Vite client and Express/Socket.IO server.
- [x] Private room creation and six-character invite codes.
- [x] Server-authoritative 7-person capacity check.
- [x] Realtime room roster and text chat.
- [x] Basic shared YouTube embed UI.
- [ ] Verify clean install, typecheck, build, and automated tests in CI.

## M1 — Room correctness and reliability
- [ ] Add automated tests for create/join/full-room/rejoin/owner-disconnect.
- [ ] Add heartbeat and explicit reconnect recovery.
- [ ] Add rate limits, input validation, and room lifecycle tests.
- [ ] Add GitHub Actions CI.

## M2 — Persistence and deployment foundation
- [ ] PostgreSQL persistence for profiles/preferences and moderation records.
- [ ] Redis adapter for horizontal Socket.IO scaling and distributed room capacity.
- [ ] Docker Compose, health/readiness checks, structured logs, deployment guide.

## M3 — Voice and video
- [ ] Integrate LiveKit for room voice/video.
- [ ] Device selection, mute/deafen, camera controls, permissions and reconnect UX.

## M4 — Sharing
- [ ] Screen sharing with explicit user consent and stop controls.
- [ ] Image/PDF upload with size/type limits and safe object storage.
- [ ] Shared media viewer.

## M5 — Social van experience
- [ ] Avatar customization and richer cabin interactions.
- [ ] Radio / music provider integration with rights-aware playback controls.
- [ ] Shared YouTube playback synchronization (seek/play/pause state).

## M6 — Safety and product polish
- [ ] Host moderation: remove participant, lock room, rotate invite code.
- [ ] Report/block, chat anti-spam, privacy and retention controls.
- [ ] Responsive accessibility, keyboard navigation, localization.

## M7 — Release
- [ ] End-to-end tests across desktop/mobile browsers.
- [ ] Load test room admission race conditions and media usage.
- [ ] Production deployment, monitoring, backup and incident runbook.

## Current limitations
The initial version is a development scaffold, not a production-ready public service. Voice/video, screen sharing, file uploads, persistent accounts, Redis-backed multi-instance capacity, and synchronized media playback are not implemented yet. The current in-memory room registry is single-process only.
