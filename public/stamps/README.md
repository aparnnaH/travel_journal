# Passport Stamp Assets

Put full-size PNG originals in `artwork/stamps`, then run `npm run stamps`. It writes the small WebP copies the site uses to `public/stamps/countries`. SVG artwork goes straight into `public/stamps/countries`.

Browsers keep stamp images for 30 days. If you replace existing artwork, returning visitors may see the old one until then; use a new file name to show it right away.

Recommended country asset settings:

- File name: `{stampId}.svg` or `{stampId}.png`
- Canvas: 1024 x 1024
- Background: transparent
- Style: imperfect ink, visible wear, strong silhouette, no baked paper rectangle
- Metadata: update `src/data/stamps/countries.ts` if the asset path, prompt hint, or visual treatment changes

Shared overlay textures live in `public/stamps/textures` and are composed by the stamp renderer.

Use `AI_ART_PROMPTS.md` for country-by-country prompts when generating replacement center artwork with an external art model.

Countries without custom artwork use `public/stamps/countries/placeholder.webp` until a matching transparent image is added and referenced in stamp metadata.
