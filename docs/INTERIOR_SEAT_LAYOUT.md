# Passenger Seat Layout

## Layout contract

The cabin keeps the existing seven passenger positions so avatar placement and first-person camera placement remain compatible.

| Seat group | Count | World X | World Z |
|---|---:|---:|---|
| Left row | 3 | -2.12 | -1.65, 0, 1.65 |
| Right row | 3 | 2.12 | -1.65, 0, 1.65 |
| Forward passenger | 1 | 1.12 | -3.24 |

The avatar seat anchors remain defined by `SEATS` in `VanScene3D.tsx`; this document describes the visual furniture, not a replacement seating map.

## Seat construction

Each of the six row seats is assembled from low-poly box meshes:

- Separate seat cushion and front bolster.
- Individual padded backrest and headrest.
- A narrow upholstery piping detail.
- Aisle-side armrest with two support brackets.

The front passenger seat remains a separate forward-facing seat and now has a padded headrest, lumbar pad, cushion piping, and armrest caps. Shared cabin materials are reused. No new textures, packages, dynamic lights, or animation loops are introduced.

## Orientation

The left row faces toward positive X and the right row faces toward negative X. Backrests and headrests are placed on the outside edge of each row; armrests face the central aisle.

## Performance and validation

The seat detail pass adds static geometry only. Geometry is built once with the scene and disposed through the existing scene cleanup. Validate visually from all seven first-person seat anchors, especially headrest clearance, window clearance, aisle width, and avatar overlap. CI typecheck/build/E2E results do not replace a real-device frame-time check on Intel UHD graphics.

## Right-click interactions

On desktop, right-click an interactive cabin object to use it. The browser context menu is suppressed only inside the 3D viewport.

- Overhead luggage locker doors toggle open/closed.
- Window curtains toggle between open and gathered states.
- Tea cups toggle a sip/refill feedback state.

The raycaster only tests the registered cabin interactables; roadside scenery is not interactive. Left-click drag remains the camera-look gesture. Locker, curtain, and cup states are now stored by the room server, broadcast to all connected passengers, and included in room snapshots for late joiners. The server validates the interaction ID family and boolean state and rate-limits changes. On touch devices, these right-click actions are not currently exposed.

## Terrain separation

Roadside ground is rendered as two scrolling side strips outside the vehicle footprint rather than one wide plane under the cabin. The road and lane markings sit below the cabin floor slab. The riverside water is split into two bankside strips, and the mountain lookout and footbridge are positioned beside the road. These boundaries prevent route scenery from intersecting the cabin floor and passenger space.
