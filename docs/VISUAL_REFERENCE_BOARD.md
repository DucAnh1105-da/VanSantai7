# VanSantai7 — Visual Reference Board

## Chosen direction: Cozy Scenic Road Trip

The visual target combines three references rather than copying any single game's assets:

1. **Road Trip: Ahead One — primary mood and palette.** Calm, warm low-poly landscapes; muted sage, cream, terracotta and mist blue; simple silhouettes and readable depth. Reference: https://www.vegabeyond.com/projects/procedural-road-trip
2. **Outbound — road-trip storytelling and lighting.** A recognizable camper-van journey, warm directional light, forest trails, layered terrain and memorable roadside moments. Reference: https://store.playstation.com/en-ca/concept/10016008/
3. **Low-poly woodland environments — foliage language.** Faceted pine silhouettes, timber fences, irregular rocks, layered grass and soft atmospheric depth. References: https://www.unrealengine.com/blog/featured-free-unreal-engine-marketplace-content-september-2024 and https://www.fab.com/pt-br/listings/04ac6aef-1a38-4d8f-9f20-2365bf0c5e3d

## Palette

| Role | Target colors |
|---|---|
| Deep forest | #263D32, #354B3B |
| Sage foliage | #82916A, #657058 |
| Warm earth | #8B795E, #B99A70 |
| Cabin wood | #8D6D4D, #BD9B70 |
| Wildflowers | #E4D5B3, #D8A879, #C4CDA0 |
| Water | muted teal, kept low saturation |
| Lighting | amber lanterns against cool moonlit fill |

## Application decisions

- Keep the existing first-person seven-seat van cabin and moonlit shared journey.
- Use geometry generated in Three.js; do not make the world a static image or add large external asset downloads.
- Add a middle-distance foothill layer and instanced verge vegetation for visual depth at low draw-call cost.
- Keep roadside details deterministic and derive their motion from the shared journey clock.
- Preserve the distinct forest, mountain, lakeside and riverside route phases.
- Avoid copying proprietary game models, textures, logos or screenshots into the repository. These links are visual inspiration only; all in-app geometry remains original procedural work.

## Reference images and source notes

- Outbound autumn forest road: https://image.api.playstation.com/vulcan/ap/rnd/202512/2209/b773502c55acf76ad96ca006554c719543a11a253e645439.jpg
- Outbound sunset van: https://cdn.mos.cms.futurecdn.net/68tbYm5YgyYcMMp5ejpH5c.jpg
- Low-poly woodland path: https://cdn2.unrealengine.com/unreal-engine-free-marketplace-september-2024-low-poly-nature-1920x1080-326e9af76fa9.jpg?resize=1&w=1920
- Soft-shaded forest path: https://media.fab.com/image_previews/gallery_images/fbbb0462-7e5c-454a-a5df-4a2dfb590954/d4d34b9b-ea1c-4aa9-ac05-cae064fbaae9.png
- Coastal low-poly road: https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1316440/page_bg_raw.jpg?t=1712897256

Images are linked as research references, not redistributed as project assets. Check each source's license before downloading or embedding any third-party asset.

## Material fidelity update

The renderer now uses deterministic procedural surface maps for wood grain, woven upholstery, leather grain and brushed metal. These are shared across material families and provide subtle color/bump variation without remote assets. Glass uses a restrained physical-material response and the renderer scales shadow resolution and pixel ratio by device capability. The art direction remains stylized-realistic rather than photorealistic: preserve the muted forest palette, warm cabin practicals and readable silhouettes while ensuring each surface has a distinct roughness and reflectance response.
