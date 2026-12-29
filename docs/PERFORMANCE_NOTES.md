# VanSantai7 — 3D Rendering Performance Notes

## Current low-power decisions

The first-person scene is designed to remain usable on integrated graphics without changing the visual direction or removing the roadside environment.

- Device pixel ratio is capped at 1.0 on low-power devices and 1.35 on stronger devices to balance clarity and fragment workload.
- Shadow-map resolution scales from 512² on low-power devices to 1024² on stronger devices.
- The directional shadow map is 512 × 512 and is rendered once for the mostly static cabin/world.
- Repeated box dimensions reuse immutable `BoxGeometry` instances, reducing duplicate geometry buffers.
- Static decorative ceiling fixtures, roadside lanterns and rest-stop campfire use emissive/basic materials instead of additional point lights.
- The cabin and two side-window bounce lights remain the only point lights in the scene.
- The render loop is paced at a maximum of 45 frames per second.
- Rain particle positions are uploaded only while the rain event is visible.
- Existing instanced vegetation remains instanced; no texture or runtime dependency was added.

## Validation status

Automated CI validates type safety, integration behavior, production bundling and the Chromium WebGL journey test. These checks do not establish real-device frame time.

A hardware acceptance pass is still required on representative desktop and mobile devices. Record:
- GPU and browser version.
- Viewport size and device pixel ratio.
- Average and 1% low frame rate during the forest, mountain and lakeside phases.
- GPU memory/context stability after entering and leaving rooms repeatedly.
- Visual checks for locker/window clearance, curtain occlusion, aisle width and shadow quality.

## Acceptance targets

- No WebGL fallback on supported Chromium hardware.
- No TypeScript, integration, build or browser E2E regressions.
- Camera drag and keyboard look remain responsive.
- All seven seat positions remain available and unobstructed.
- No new external assets, texture downloads or runtime dependencies.
- PBR surface maps remain legible without visible tiling artifacts at normal first-person viewing distances.
- Real-device frame-time targets must be measured rather than inferred from the render-loop cap.
