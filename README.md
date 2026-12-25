# Van Santai 7

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/DucAnh1105-da/VanSantai7)

A self-hostable social van room for up to **7 simultaneous participants total**, including the room owner.

## Current implementation

- React + TypeScript + Vite web client.
- Express + Socket.IO real-time room server.
- Private room creation and six-character invite codes.
- Server-authoritative seven-seat admission limit and host handoff.
- Real-time text chat and room-wide shared YouTube video selection/embed, with synchronized play/pause and 10-second seeking controlled by the host or host-authorized passengers.
- Host-controlled music permissions: the host can grant or revoke music selection rights for individual room members; the server enforces the permission.
- Immersive Three.js cabin with a first-person passenger camera, opposing seat rows, panoramic windows, warm wood-and-lamp lighting, seated passenger avatars, and a moonlit forest road that moves during the shared journey.
- Stable browser session identity with a 15-second reconnect seat reservation; returning passengers recover their seat and host role.
- Host-controlled shared journey start; all clients derive the moving scenery from the same server timestamp, including an automatic lakeside rest stop and gentle passenger-seat motion.
- Customizable passenger appearance (skin tone, hair color/style and outfit color), validated by the server and retained across reconnects.
- Stable server-assigned seats that are restored after reconnect, seat switching into unoccupied positions, plus a shared wave gesture with first-person hand animation.
- First-person look controls via pointer/touch drag, keyboard arrows and a view reset control.
- Per-socket rate limits for room creation, joining and chat.
- Production mode serves the built web client and Socket.IO API from one origin.

Voice/video calling, screen sharing, image/PDF uploads, accounts, persistent storage and production operations are **not implemented yet**. The project is not yet feature-equivalent to the full Van Santai product.

## Requirements

- Node.js 20.19+ or 22.12+
- npm 10+

## Local development

```bash
npm install
npm run dev
```

The web client runs at `http://localhost:5173`; the API and Socket.IO server runs at `http://localhost:3001`.

## Production build and start

```bash
npm install
npm run build
npm start
```

The server serves `apps/web/dist` when that directory exists. Set `PORT` for the HTTP listener and `WEB_ORIGIN` to a comma-separated allowlist when the browser client is hosted on a different origin. Same-origin production hosting does not require a CORS override.

A Render Blueprint is provided in `render.yaml`. Review the selected plan and environment settings in your Render account before creating a service. The Blueprint does not create an account or deploy itself.

## Capacity invariant

The server is authoritative. A room can contain at most 7 participants, counting its owner. A disconnected participant temporarily retains their seat for 15 seconds to allow a refresh or network reconnect; that reservation counts toward capacity. After the grace period, the seat is released and host handoff occurs if needed.

The room registry and chat history are in memory. Restarting the server clears active rooms; this single-process implementation must not be horizontally scaled until shared atomic room admission and a shared Socket.IO adapter are implemented.

## Verification

```bash
npm install
npm run typecheck
npm test
npm run build
npm audit --audit-level=high
```

GitHub Actions runs dependency audit, typechecking, integration tests, production builds and a two-client browser E2E flow covering shared journey start, chat, music permissions, YouTube sharing and host recovery. CI passing does not replace real-device WebGL testing or production monitoring.

## Deployment notes

The included Render configuration is a starting point, not proof of a live deployment. A continuously available public service requires an appropriately configured hosting plan, persistent/shared infrastructure, monitoring and an actual deployed URL.

## License

Not specified yet.
