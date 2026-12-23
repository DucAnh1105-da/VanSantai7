# Van Santai 7

A self-hostable social van room for up to **7 participants total**, including the room owner.

## Project status

The initial web client and real-time room server are implemented. GitHub Actions currently verifies clean dependency installation, TypeScript checks, an integration test for the 7-seat limit/host handoff, and production builds. Voice/video, screen sharing, uploads, persistent storage, moderation, and production deployment are planned milestones and are not yet implemented.

## Requirements

- Node.js 20.19+ or 22.12+
- npm 10+

## Development

```bash
npm install
npm run dev
```

The web client runs on `http://localhost:5173`; the API and Socket.IO server runs on `http://localhost:3001`.

## Capacity rule

The server is authoritative. A room can contain at most 7 connected participants, counting its owner. Joining is rejected when the room is full. A client-side display is never used as the capacity enforcement mechanism.

## Workspace

- `apps/server`: Express + Socket.IO room service.
- `apps/web`: React + TypeScript client.
- `docs/ROADMAP.md`: implementation milestones.
- `docs/ARCHITECTURE.md`: room admission and runtime boundaries.

## Verification

```bash
npm install
npm run typecheck
npm test
npm run build
```

The current CI workflow runs all four checks on pushes and pull requests to `main`.

## License

Not specified yet.
