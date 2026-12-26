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
- Add camera presets, hideable HUD, and a group-photo pose flow for up to seven passengers.
- Keep a local photo album; do not add a photo editor or journey timeline.

## 4. Avatar system and graphics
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


## Implemented in the current experience branch

### Cabin ambience
- Shared warm cabin light toggle, window tint/shade state, ventilation level, and radio mood preset.
- The 3D scene applies light, glass, and window-bounce changes without rebuilding the scene.
- The radio mood is currently a synchronized preset/state; actual generated or streamed radio audio is a separate follow-up.

### Social presence
- Add synchronized wave, laugh, nod, sleep, cheer, and high-five gestures.
- Gesture events are allowlisted and rate-limited by the room server.
- 3D passenger avatars animate the corresponding arm/head reactions.

### Rest-stop activities
- Host can open or close the shared lakeside rest stop at any point in the route.
- Passengers can share campfire, stretch-break, and postcard moments.
- Activities are broadcast to the room; the current rest-stop scene remains a scenic stop rather than free-roam walking.

### Mini-games
- Add a server-authoritative Road Trip Trivia round.
- The host starts/advances questions; each passenger can answer once per question.
- Correct answers increment server-side scores; clients cannot submit arbitrary score values.

### Dynamic journey
- Add shared automatic/manual weather modes (clear, rain, fog) and time-of-day modes (automatic, day, dusk, night).
- Host-only route settings are validated before any state mutation and broadcast to all passengers.
- Automatic mode retains route-driven day/night and rain transitions.

## Delivery sequence
1. Photo Mode and regression coverage (initial capture flow implemented; camera presets/group framing remain).
2. Server-authoritative cabin interaction synchronization (locker/curtain/cup plus cabin ambience settings implemented; storage and radio audio remain).
3. Finish cabin radio audio and richer object-specific controls.
4. Add reaction wheel, emote cooldown UX, and more social animations.
5. Expand the scenic rest stop into a navigable group activity area.
6. Expand trivia into Bingo, I Spy, and song guessing.
7. Add weather particle polish, environmental audio, and performance presets.

## Performance and privacy constraints
- Keep the scene capped to a modest frame rate and device pixel ratio on integrated graphics.
- Avoid continuous GPU readback; capture pixels only when the user explicitly takes a photo.
- Photos are downloaded locally by default. Do not upload or share an image without a clear user action.
- Test the seven-seat layout, reconnection, late join, and low-end WebGL behavior before calling a feature complete.


## Avatar and graphics milestone (updated scope)
- Avatar customization includes skin tone, hair color/style, outfit color, and accessories (none, glasses, cap, headphones).
- Validate every appearance field on the server and include it in room snapshots for consistent multiplayer rendering.
- Improve character preview and passenger models with low-poly accessories and better material detail.
- Improve cabin presentation through restrained emissive trim, warm fill lighting, and adaptive render resolution.
- Do not implement Photo Editor (filters/frames/color grading) or Journey Timeline.
- Preserve the local Memories album; a cross-user shared album requires a separate storage/privacy design.
- Prioritize stable frame pacing and integrated-GPU compatibility over expensive post-processing.
