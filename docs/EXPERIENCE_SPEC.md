# VanSantai7 — Experience Specification

## Product promise

VanSantai7 is a shared, cozy night road trip. Each participant becomes a stylized 3D passenger, takes a seat inside the same van, looks around from a first-person perspective, sees the other passengers, and watches the world move outside the windows.

It is a social hangout, not a driving simulator or a conventional chat dashboard.

## Decisions

- Vehicle: one cozy camper van.
- Capacity: seven participants including the host.
- Seating: two opposing benches with three seats each, plus one forward-facing passenger seat.
- Camera: first-person from the participant's assigned seat; look freely within cabin-safe yaw and pitch limits.
- Journey: automatic scenic movement, initiated by the host; all clients derive the same route phase from the server departure timestamp.
- Art direction: cozy stylized low-poly road trip inspired by the warm environmental storytelling of Outbound, the muted sage/cream/terracotta palette and calm composition of Ahead One, and the layered woodland silhouettes of low-poly forest environments. Preserve the moonlit-night identity with amber cabin lights, warm lanterns, mossy foothills, varied roadside foliage, a quiet lakeside stop and reflective riverside road.
- Personal state: camera orientation and interface panels remain local to each browser.
- Shared state: roster, seat assignment, avatar appearance, gestures, journey start timestamp, chat and shared video selection.

## Main experience

1. Welcome: create a private van or join using an invite code.
2. Become a passenger: enter a display name and customize a lightweight 3D avatar.
3. Board: the server assigns an available seat and preserves it during reconnect recovery.
4. Meet friends: remote avatars appear in their assigned seats.
5. Depart: the host starts the shared journey; the scenery scrolls automatically.
6. Hang out: passengers look around, wave, chat and share a YouTube video under the existing host permission rules.

## First-person camera

- Camera origin is the local participant's assigned seat.
- Pointer/touch drag rotates the view; arrow keys provide keyboard fallback.
- Camera translation is locked to the seat. It cannot fly around the cabin or through the vehicle.
- Camera yaw/pitch limits are calibrated per seat direction so a passenger cannot rotate into implausible views through solid bodywork.
- The cabin shell includes a continuous roof and rear bulkhead with a framed rear window; transparent glazing remains depth-safe while the opaque body panels occlude the exterior.
- The local passenger is represented by visible legs, shoes and hands; the head is never rendered in front of the camera.
- Camera orientation is private to the local browser and is never broadcast.

## Cabin and seating

The cabin is the primary visual canvas. Two long benches face each other, with three seats per bench. A seventh passenger seat faces the windshield. Empty seats remain visible. Each occupied seat has one stylized avatar and a name tag. The host is not forced into the driver seat because the vehicle is autonomous.

The furnished cabin adds paired overhead luggage lockers, muted fabric curtains, a woven central aisle runner, six under-bench storage drawers, warm emissive ceiling strips and additional ceiling ribs. These details use original low-poly geometry and shared materials; they do not add downloaded textures, dependencies or decorative point lights. Repeated box dimensions share cached immutable geometry. Decorative ceiling, lantern and campfire glow is represented by emissive/basic materials, retaining only the cabin and side-window point lights. On integrated graphics, the renderer caps device pixel ratio at 1.2, uses a 512px directional shadow map cached after its initial update, and limits scene rendering to 45 FPS. Invisible rain particles do not upload their position buffer outside the weather event.

## Journey and world

The route is a repeating 240-second shared itinerary. The server stores one departure timestamp; every client derives the same route phase, weather window and scenery offset locally. Late joiners and reconnecting passengers therefore catch up without per-frame movement broadcasts. A continuous terrain surface and distinct road shoulders ground the roadside scenery. Near roadside props pass faster than distant ridgelines to create parallax. Repeating reflectors beside both side windows and faster lane markers make forward travel legible from side-facing and forward-facing seats. The scenery advances from the shared departure timestamp at fixed world-space speeds; a restrained suspension sway adds motion without nausea. The roadside environment now layers repeating timber guardrails, sparse warm lanterns, mixed broadleaf silhouettes beyond the pines, instanced low-poly grasses and restrained cream/ochre wildflowers near the verge, plus slow-moving foothills between the road and distant ridgelines. These elements use shared low-poly materials and deterministic looping offsets, with lantern glow represented by emissive geometry rather than extra dynamic lights. Window panes use depth-writing transparent surfaces so exterior geometry cannot incorrectly composite over nearer cabin geometry. The cabin uses segmented upholstered seat cushions and subtle cool window-bounce lighting to contrast its warm amber lamps. The furnished interior adds paired overhead luggage lockers, muted fabric curtains, a woven central runner, under-bench storage drawers and emissive ceiling accent strips. These details use static low-poly geometry and shared materials, avoiding extra dynamic lights and external texture downloads. Low-poly cloud banks drift slowly behind the faster roadside layers, while small expanding lake ripples add quiet motion during the shared rest stop. These accents use reused and instanced simple geometry, deterministic transforms and muted natural colors; they do not add downloaded assets, textures, dependencies or network updates.

| Route phase | Timeline | Experience |
|---|---:|---|
| Moonlit forest road | 0–80 s | Quiet pine forest, layered distant ridgelines, roadside shrubs, stones, reflector posts, road markings, stars and drifting fireflies. |
| Mountain pass | 80–150 s | Layered mountain silhouettes, pale snow accents and a timber lookout bridge. |
| Lakeside rest stop | 150–175 s | The van pauses beside a calm lake, with tents, lanterns and small campfires. |
| Riverside road | 175–240 s | The journey resumes beside reflective water, grassy banks and a timber footbridge. |

A light rain event fades in during the mountain pass (route time 112–120 s), remains visible through the later pass, then fades out by 154 s. The full cycle contains 215 seconds of automatic travel and a 25-second lakeside pause. Weather and scenery are calculated from the shared departure time rather than sent as continuous network updates.

## Interface principles

- Visual language: warm editorial typography, deep forest-green surroundings, parchment surfaces and restrained amber accents; avoid neon, dense HUD elements and dashboard-like chrome.
- Landing page: spacious scenic introduction paired with a focused boarding card; avatar customization remains visible but visually secondary to the name and boarding actions.
- Controls: consistent rounded surfaces, readable labels, visible keyboard focus, comfortable hit targets and clear disabled states.
- Room overlays: translucent forest-glass controls with the cabin remaining the dominant canvas; chat and trip tools use distinct, compact drawers.
- Responsive behavior: preserve hierarchy on narrow screens, prevent controls from colliding with the camera view and keep drawers reachable by touch.
- The 3D cabin fills the room view.
- Room metadata and host actions float above the scene.
- Chat opens as a compact floating drawer instead of occupying a permanent sidebar.
- Music/video and invite controls are tucked into a separate bottom drawer.
- Panels can be opened when needed and kept out of the way while looking around.
- Mobile layouts preserve the same first-person experience and place drawers where they do not obscure the primary view.

## Existing features to preserve

- Private room creation and six-character invite codes.
- Seven-person server-enforced capacity.
- Host ownership and handoff.
- Stable session reconnect and seat reservation.
- Text chat and rate limits.
- Shared YouTube video selection and host-granted music permissions.
- Room state and journey timestamp synchronization.

## MVP acceptance

- A participant can enter a room and see the cabin from their own seat.
- Camera rotation stays inside the cabin and works with mouse, touch and keyboard.
- Two participants can see each other's seated avatars in the same room.
- Seat assignment remains unique and is released when a participant leaves or expires.
- The host can start one shared automatic journey with a repeating forest → mountain → lakeside rest → riverside itinerary.
- Roadside props pass at a faster parallax rate than distant terrain, and cabin sway remains subtle and settles during the lakeside stop.
- Clients joining after departure derive the same route phase and weather window.
- Remote passengers have subtle idle breathing, occasional head turns and blinking; the existing wave gesture temporarily overrides the resting arm pose.
- Chat and video sharing still work without forcing a permanent sidebar over the 3D scene.
- Desktop and mobile layouts remain usable.
- Typecheck, integration tests, production build and browser E2E tests pass before release.
