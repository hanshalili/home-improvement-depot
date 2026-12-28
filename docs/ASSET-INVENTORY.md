# Public content and photo inventory

Imported from the ten URLs in the store's public Wix page sitemap on December 27, 2026. This is a sourced redesign preview; the original site and its customer data were not modified.

## Coverage

| Collection | Individual product pages |
| --- | ---: |
| Cabinets | 22 |
| Countertops | 9 |
| Flooring | 16 |
| Handles & Hardware | 18 |
| Fixtures | 57 |
| Outdoor Living | 6 |
| **Total** | **128** |

All 173 distinct image URLs found in the public page HTML were retrieved, including product photos, room/showroom photography, logos and social icons. Three additional source-rendered derivatives provide cropped header/footer logos and a kitchen image alias: **176 local image files**, approximately **86 MB**. Some source URLs contain identical artwork, so the number of distinct file contents is lower than the file count. Exact counts, dimensions, byte sizes and SHA-256 checksums are recorded in `data/assets-manifest.json`.

`data/catalog.json` supplies normalized categories and products. `data/site-content.json` supplies business contact details, brand colors, editorial summaries and source-backed service information. Original HTML snapshots in `data/source-pages/` support repeatable extraction and are build-independent working material.

## Provenance and careful associations

- Each product records its original category URL. Each local asset records its source image URL, referring page URLs, source alt text, dimensions and checksum. Photographer credits present in the original alt text remain in the manifest.
- Duplicate cabinet galleries were merged by source photo identity. The source's `EXPRESSO SHAKER` caption is displayed as `Espresso Shaker`; the original caption is retained as `sourceName`.
- Some hardware captions list two models alongside two shared photos. Each model has its own page and preserves the shared photos. Descriptions disclose that the precise finish and dimensions require showroom confirmation.
- Four basin designs are visible without model captions. They have descriptive names—Oval Vessel Basin, Rectangular Vessel Basin, Rectangular Inset Basin and Deep Rectangular Basin—and `needsOwnerReview: true`. Their model specifications say `Confirm with showroom`. Descriptive grouping follows the source photos and needs owner confirmation.
- Exact repeats, alternate crops and an image with an apparent red cursor dot were preserved in the media archive. The cursor-dot version is not selected as a product image.
- No manufacturer identities, prices, current stock, dimensions absent from the source, customer reviews or opening hours were invented. Source claims about flooring and outdoor products are identified as source descriptions.
- The source About page's placeholder testimonial and historic grand-opening discount are excluded from the redesigned business copy.
- Publicly displayed media provenance is recorded; independent license verification and final owner approval of reused photography remain launch tasks.

## Useful local files

| Local image | Purpose |
| --- | --- |
| `/media/hero-showroom.jpg` | Actual store showroom, warm oak cabinetry and white marble island; 5877 × 3611 landscape original |
| `/media/hero-kitchen.jpg` | Existing homepage kitchen photo by Jason Briscoe; portrait source-rendered derivative |
| `/media/logo.png` | Exact transparent header artwork, using the same crop coordinates as the original Wix page |
| `/media/logo-inverse.png` | Exact transparent footer color variant, using the original Wix crop |
| `/media/logo-header-original.png` | Original unmodified header-logo upload, including transparent margins |
| `/media/logo-footer-original.png` | Original unmodified footer-logo upload, including transparent margins |

Room photography is assigned to collection heroes. Product photos remain linked to their matching product variants; no SpaceX imagery, logos, scripts or brand material were imported.

## Repeat or validate the import

Requirements: Python 3.9 or newer and Pillow (`python3 -m pip install Pillow`). All other dependencies are from Python's standard library.

```sh
python3 scripts/import-site.py --inspect
python3 scripts/import-site.py
```

The importer uses a maximum of three concurrent normal public HTTP requests, retries transient failures, reuses downloaded files, validates image formats, and retains attribution. It accesses no login/admin endpoints and submits no forms. Cached HTML is used when present; move `data/source-pages/` aside deliberately when a fresh source snapshot is needed. Reimporting regenerates catalog files, so review owner-approved editorial changes before running it again.

Original files are retained for handoff. The application should serve responsive optimized image derivatives and lazy-load noncritical images rather than sending the full media archive to visitors.
