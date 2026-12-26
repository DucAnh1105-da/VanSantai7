# Van Santai 7 — Roadmap

Capacity is fixed at **7 participants per room, including the room owner**. The product direction is a cozy shared road trip: each person becomes a 3D passenger, sits inside the van, looks around in first-person and shares one journey with friends.

## M0 — Repository and runnable foundation
- [x] Initialize monorepo and documentation.
- [x] React/Vite client and Express/Socket.IO server.
- [x] Private room creation and six-character invite codes.
- [x] Server-authoritative 7-person capacity check.
- [x] Realtime room roster and text chat.
- [x] Shared YouTube video selection and room-wide embed state.
- [x] Verify clean install, typecheck, build and automated tests in CI.

## M1 — Room correctness and reliability
- [x] Integration tests for create/join/full-room and owner handoff.
- [x] Stable browser session identity and 15-second reconnect seat reservation.
- [x] Restore participant seat, host role and music permission after refresh/reconnect.
- [x] Keep seat indices stable and release offline reservations after the reconnect grace period.
- [x] Let passengers switch to an available seat with server-side occupancy validation.
- [x] Per-socket rate limits and basic input validation.
- [x] Browser E2E for shared journey start, chat, host-granted music permission, YouTube sharing and host recovery.
- [ ] Broader abuse, network-loss and mobile-browser tests.

## M2 — Persistence and deployment foundation
- [ ] PostgreSQL persistence for profiles/preferences and moderation records.
- [ ] Redis adapter for horizontal Socket.IO scaling and distributed room capacity.
- [x] HTTP health/readiness endpoints, production static serving and Render Blueprint.
- [ ] Docker Compose, structured logs, backups and production deployment runbook.

## M3 — First-person cozy van experience
- [x] Replace external orbit camera with seat-mounted first-person camera.
- [x] Opposing passenger benches and seven seat positions.
- [x] Cabin materials, panoramic windows, dashboard and warm lighting.
- [x] Furnished cabin pass with overhead lockers, tied-back curtains, a woven aisle runner, under-bench drawers and low-cost ceiling accent strips.
- [x] Pointer/touch look controls, keyboard look controls and camera reset.
- [x] Seated procedural avatars for other participants and first-person body parts for the local passenger.
- [x] Moonlit forest and road scenery with automatic movement.
- [x] Add layered low-poly foothills, instanced roadside grasses and restrained wildflowers while preserving integrated-GPU performance.
- [x] Host-controlled departure and shared server timestamp for journey synchronization.
- [x] Automatic scenic cycle with a moonlit forest drive, lakeside rest stop and gentle passenger-seat motion.
- [x] Basic avatar customization: skin tone, hair color/style and outfit color, with a 3D preview and server-side validation.
- [x] Furnished cabin details: overhead lockers, curtains, woven aisle runner, under-bench drawers and warm ceiling accents.
- [x] Reuse repeated box geometry, reduce decorative point lights and shadow-map resolution, cap render resolution and pace the scene at 45 FPS for integrated GPUs.

- [x] Shared wave gesture with remote avatar arm and local first-person hand animation.
- [ ] More expressive passenger animations, gestures and seat interactions.
- [ ] More routes, rest stops, weather and time-of-day variations.

## M4 — Sharing and social presence
- [x] Integrate the existing room chat into the journey layout.
- [x] Preserve shared YouTube video selection and host-granted music permissions.
- [x] Server-authoritative synchronized YouTube play/pause/seek commands, restricted to host-granted music controllers.
- [ ] Voice chat with explicit device and privacy controls.
- [ ] Screen sharing with explicit user consent and stop controls.
- [ ] Image/PDF uploads with size/type limits and safe object storage.

## M5 — Safety and product polish
- [ ] Host moderation: remove participant, lock room, rotate invite code.
- [ ] Report/block, chat anti-spam, privacy and retention controls.
- [ ] Responsive accessibility, keyboard navigation and localization.
- [ ] Real-device WebGL performance and visual acceptance tests.
- [ ] Reduced-motion and low-power rendering modes.

## M6 — Release
- [ ] End-to-end tests across desktop and mobile browsers.
- [ ] Load test room admission and reconnect race conditions.
- [ ] Production deployment, monitoring, backup and incident runbook.

## Current limitations

The current implementation supports private rooms, a seven-person capacity, room chat, shared YouTube video selection and synchronized playback commands with host-controlled permissions, a first-person Three.js van cabin, customizable procedural passenger avatars, synchronized wave gestures, a shared auto-moving journey and 15-second reconnect recovery. Playback commands synchronize play/pause state and 10-second seek positions; browser autoplay policies can still require a passenger to interact with the player locally. The room registry and journey state are in memory and are lost on server restart. Voice/video, screen sharing, uploads, persistent accounts, Redis-backed multi-instance capacity and a verified live production deployment are not complete.
