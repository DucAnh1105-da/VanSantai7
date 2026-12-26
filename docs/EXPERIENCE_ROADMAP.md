# Van Santai 7 — Experience Roadmap

This roadmap groups the next experience work into seven connected pillars. The goal is to make the van feel like a shared place, not only a 3D background. All realtime state must be room-scoped, server-validated, and safe for a maximum of seven participants.

## 1. Shared cabin interactions
- Synchronize locker, curtain, cup, lighting, window, and radio states for everyone in the room.
- Keep interaction IDs allowlisted on the server; never trust arbitrary client object names.
- Use server acknowledgements and room snapshots so late joiners receive the current state.

## 2. Cabin objects and ambience
- Add interactive reading lights, window shades, ventilation, radio controls, luggage storage, and seat comfort props.
- Prefer lightweight state changes and shared materials over expensive effects.
- Keep every interaction discoverable with a small focus/hover hint.

## 3. Photo Mode and shared memories
- Capture the current 3D view as a PNG without keeping the WebGL drawing buffer enabled during normal play.
- Add camera presets, hideable HUD, portrait/landscape framing, and a group-photo pose flow.
- Offer a local download first; cloud gallery or shared album requires an explicit storage/privacy design.

## 4. Social presence
- Expand gestures from wave to laugh, nod, sleep, cheer, and high-five.
- Add a small reaction wheel and transient emote notifications.
- Keep gestures short-lived and synchronized through the room server.

## 5. Rest-stop activities
- Build a clearly separated lakeside stop with a safe walkable area and return-to-seat action.
- Add campfire ambience, group seating, postcards, and simple shared activities.
- Do not allow free-roam movement to clip through the van or scenery.

## 6. Mini-games
- Start with Road Trip Bingo, trivia, I Spy, and song guessing.
- Use server-authoritative rounds, deterministic question/board state, and anti-spam limits.
- Keep game controls optional so conversation remains the primary activity.

## 7. Dynamic journey
- Add synchronized time-of-day transitions, weather, fog, seasonal scenery, and route-specific ambience.
- Derive environment phase from shared server timestamps so all passengers see the same journey.
- Add reduced-motion and low-quality settings for integrated GPUs.

## Implemented in the current feature branch
- Photo Mode: on-demand PNG export from the current first-person view, using a temporary render target and local download.
- Shared cabin interactions: locker, curtain, and cup states are server-validated, broadcast to room members, and restored from room snapshots for late joiners.
- Regression coverage: browser PNG download test and server integration test for synchronized cabin state.

## Delivery sequence
1. Photo Mode and regression coverage (initial capture flow implemented; camera presets/group framing remain).
2. Server-authoritative cabin interaction synchronization (locker/curtain/cup state implemented; more object types remain).
3. Cabin lighting/window/radio controls.
4. Social gestures and reaction wheel.
5. Rest-stop activity loop.
6. One complete mini-game, then additional game modes.
7. Dynamic weather/day-night and performance presets.

## Performance and privacy constraints
- Keep the scene capped to a modest frame rate and device pixel ratio on integrated graphics.
- Avoid continuous GPU readback; capture pixels only when the user explicitly takes a photo.
- Photos are downloaded locally by default. Do not upload or share an image without a clear user action.
- Test the seven-seat layout, reconnection, late join, and low-end WebGL behavior before calling a feature complete.
