#!/usr/bin/env python3
"""Reproducibly import public HID showroom content, with source provenance.

Only normal public sitemap/page/media URLs are requested, at most three at once.
No account endpoints, forms, or administration surfaces are accessed.
"""
import concurrent.futures
import datetime
import hashlib
import html
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

try:
    from PIL import Image
except ImportError:
    raise SystemExit("The public-media importer requires Pillow: python3 -m pip install Pillow")

ROOT = Path(__file__).resolve().parents[1]
PAGES = ROOT / "data" / "source-pages"
MEDIA = ROOT / "public" / "media"
BASE = "https://www.hidepot.net"
ROUTES = {
    "cabinets": ("cabinets", "Cabinets"),
    "countertops": ("countertops", "Countertops"),
    "copy-of-outdoor-living": ("flooring", "Flooring"),
    "copy-of-flooring": ("hardware", "Handles & Hardware"),
    "copy-of-countertops-1": ("fixtures", "Fixtures"),
    "copy-of-countertops": ("outdoor-living", "Outdoor Living"),
}
NS = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}


def request(url):
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "HID-OwnerPreview-ContentImport/1.0", "Accept": "*/*"})
            with urllib.request.urlopen(req, timeout=40) as response:
                return response.read()
        except Exception:
            if attempt == 2:
                raise
            time.sleep(attempt + 1)


def clean(text):
    return re.sub(r"\s+", " ", html.unescape(text).replace("\u200b", "")).strip()


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def original(url):
    return url.split("/v1/")[0] if "static.wixstatic.com/media/" in url else url


class PageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.depth = 0
        self.capture_depth = 0
        self.text_parts = []
        self.events = []
        self.images = []
        self.links = []

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag == "div":
            self.depth += 1
            if "wixui-rich-text" in attrs.get("class", ""):
                self.capture_depth = self.depth
                self.text_parts = []
        if tag == "a" and attrs.get("href"):
            self.links.append(attrs["href"])
        if tag == "img" and attrs.get("src"):
            item = {"url": original(attrs["src"]), "alt": clean(attrs.get("alt", "")), "id": attrs.get("id"), "width": attrs.get("width"), "height": attrs.get("height"), "displayUrl": attrs["src"]}
            self.images.append(item)
            self.events.append({"type": "image", **item})

    def handle_endtag(self, tag):
        if tag == "div":
            if self.capture_depth == self.depth:
                self.events.append({"type": "text", "text": clean(" ".join(self.text_parts))})
                self.capture_depth = 0
            self.depth -= 1

    def handle_data(self, value):
        if self.capture_depth:
            self.text_parts.append(value)


def fetch_page(url):
    name = urllib.parse.urlparse(url).path.strip("/") or "home"
    path = PAGES / (slug(name) + ".html")
    if not path.exists():
        path.write_bytes(request(url))
    parser = PageParser()
    parser.feed(path.read_text())
    return name, url, parser


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--inspect", action="store_true", help="Fetch pages and print candidate image/caption rows before generating the catalog.")
    args = ap.parse_args()
    PAGES.mkdir(parents=True, exist_ok=True)
    MEDIA.mkdir(parents=True, exist_ok=True)
    sitemap = PAGES / "pages-sitemap.xml"
    if not sitemap.exists():
        sitemap.write_bytes(request(BASE + "/pages-sitemap.xml"))
    urls = [loc.text for loc in ET.fromstring(sitemap.read_bytes()).findall("s:url/s:loc", NS)]
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        pages = list(pool.map(fetch_page, urls))
    if args.inspect:
        for name, url, page in pages:
            print("\nPAGE", name, url, flush=True)
            for event in page.events:
                if event["type"] == "text":
                    print("TEXT", event["text"], flush=True)
                else:
                    print("IMAGE", event["id"], event["alt"], event["url"], flush=True)
        return
    build(pages)


def build(pages):
    timestamp = datetime.datetime.now(datetime.timezone.utc).isoformat()
    assets = {}
    page_map = {}
    for name, url, page in pages:
        page_map[name] = (url, page)
        for item in page.images:
            if item["url"] not in assets:
                assets[item["url"]] = {"sourceUrl": item["url"], "sourcePages": [], "alt": item["alt"], "displayUrl": item["displayUrl"]}
            if url not in assets[item["url"]]["sourcePages"]:
                assets[item["url"]]["sourcePages"].append(url)

    aliases = {
        "37bc82_aadb9e705c724777af0ffc20ec16e089~mv2.png": "logo-header-original.png",
        "37bc82_3a3c89f482e3443fb12d8cb26b71055a~mv2.png": "logo-footer-original.png",
        "37bc82_b43ec15498c34436ab6e81f5f5898d16~mv2.jpg": "hero-showroom.jpg",
        "nsplsh_15bf8954065343879ddc8fec3b3052e1~mv2.jpg": "hero-kitchen-original.jpg",
    }
    for url, item in assets.items():
        basename = urllib.parse.unquote(url.rsplit("/", 1)[-1])
        item["localPath"] = "/media/" + aliases.get(basename, basename)

    def local(url):
        return assets[url]["localPath"]

    def asset_by_prefix(prefix):
        return next(local(url) for url in assets if url.rsplit("/", 1)[-1].startswith(prefix))

    products = []
    seen_images = set()
    descriptions = {
        "cabinets": "Explore cabinet finishes and styles for a kitchen or bathroom designed around your home.",
        "countertops": "Discover countertop surfaces and patterns to bring your kitchen or bathroom together.",
        "flooring": "Luxury vinyl plank flooring with waterproof, scratch-resistant and low-maintenance qualities described in the source catalog.",
        "hardware": "Explore handles and hardware to complete your cabinetry and coordinate the details of your space.",
        "fixtures": "Explore kitchen and bathroom fixtures from the Home Improvement Depot showroom collection.",
        "outdoor-living": "Furniture and shade for gathering outdoors, from seating collections to modern gazebos.",
    }

    def product(name, category, category_name, image_urls, source_url, style=None, specs=None, description=None, source_name=None):
        key = (category, image_urls[-1])
        if key in seen_images:
            return None
        seen_images.add(key)
        identifier = category + "-" + slug(name)
        item = {
            "id": identifier,
            "slug": identifier,
            "name": name,
            "category": category,
            "categoryName": category_name,
            "description": description or descriptions[category],
            "images": [local(url) for url in image_urls],
            "specifications": specs or [],
            "sourceUrl": source_url,
        }
        if style:
            item["style"] = style
        if source_name and source_name != name:
            item["sourceName"] = source_name
        products.append(item)
        return item

    categories = []
    for route, (category, category_name) in ROUTES.items():
        url, page = page_map[route]
        hero = next(image for image in page.images if image["id"] is None)
        categories.append({"slug": category, "name": category_name, "description": descriptions[category], "image": local(hero["url"]), "sourceUrl": url})
        if category == "outdoor-living":
            continue
        pending = []
        style = None
        current = None
        for event in page.events:
            if event["type"] == "image":
                if event["id"] in ["img_comp-mohv498z", "img_comp-mohz3ndv"] or event["id"] is None or (event["id"] or "").startswith("img_") and "comp-mohn9duh" in event["id"]:
                    pending = []
                    continue
                pending.append(event["url"])
                current = None
                continue
            text = event["text"]
            if category == "cabinets" and text in ["SHAKER STYLES", "MODERN STYLES", "SLIM SHAKER STYLES"]:
                style = {"SHAKER STYLES": "Shaker", "MODERN STYLES": "Modern", "SLIM SHAKER STYLES": "Slim Shaker"}[text]
                continue
            if category == "flooring" and current and "WEAR LAYER" in text:
                pad = "2.0 mm" if "2.0mm" in text else "1.5 mm"
                wear = "12–20 mil" if "12 MIL to 20 MIL" in text else "20 mil"
                current["specifications"] = [{"label": "Plank dimensions", "value": '9" × 60"'}, {"label": "Plank thickness", "value": "5.5 mm"}, {"label": "Wear layer", "value": wear}, {"label": "Attached pad", "value": pad}]
                current["description"] = "Luxury vinyl plank flooring, model " + current["name"].split()[0] + ". The source collection describes waterproof, scratch-resistant, stain- and dent-resistant flooring with a real-wood look."
                current["sourceSpecifications"] = text
                continue
            valid = bool(pending)
            if category == "flooring":
                valid = valid and bool(re.fullmatch(r"[ACK]\d{3}", text))
            elif category == "fixtures":
                valid = valid and bool(re.match(r"^(?:F-|FT-|MT-)", text))
            elif category == "hardware":
                valid = valid and text.startswith("SRZ")
            elif category == "cabinets":
                valid = valid and len(text) < 60 and text not in ["Follow Us", "CABINETS"]
            elif category == "countertops":
                valid = valid and len(text) < 60 and text not in ["Follow Us", "COUNTERTOPS"]
            if not valid:
                continue
            if category == "hardware":
                models = re.findall(r"SRZ\d+", text)
                for model in models:
                    # Source groups some models with two shared images, so preserve
                    # that association without pretending to identify their finishes.
                    seen_images.discard((category, pending[-1]))
                    product(model + " Cabinet Handle", category, category_name, pending[-2:], url, specs=[{"label": "Model", "value": model}, {"label": "Source listing", "value": text}], description="Cabinet hardware model " + model + ". " + ("The source groups this model with " + ", ".join(m for m in models if m != model) + "; the shared source photos show the listed range. Confirm the exact finish and dimensions with the showroom." if len(models) > 1 else "Confirm available finishes and dimensions with the showroom."), source_name=text)
            else:
                name = text if category == "fixtures" else text.title()
                if category == "flooring":
                    name = text + " Luxury Vinyl Plank"
                if text == "EXPRESSO SHAKER":
                    name = "Espresso Shaker"
                specs = [{"label": "Model", "value": text}] if category == "fixtures" else []
                current = product(name, category, category_name, [pending[-1]], url, style=style, specs=specs, source_name=text)
            pending = []

    outdoor_url, outdoor_page = page_map["copy-of-countertops"]
    outdoor_rows = [
        ("Outdoor Set", ["37bc82_55b1dc828e814aab9d0f8c5e2882fdab"], "Outdoor seating set. The source lists beige or gray color options. Confirm current availability with the showroom.", [{"label": "Source color options", "value": "Beige or gray"}]),
        ("Outdoor Swivel Set", ["37bc82_ec02b16ab9fc47ab95edcbf7d3a63caf"], "Outdoor swivel seating set from the showroom's outdoor collection. Confirm dimensions, included pieces and finishes with the showroom.", []),
        ("Outdoor Couch Set", ["37bc82_212feac002cd42589af90646faeafa02"], "Outdoor couch set from the Home Improvement Depot collection, designed for gathering outdoors. Confirm included pieces and dimensions with the showroom.", []),
        ("Outdoor Sectional Couch Set (6 Piece)", ["37bc82_f9cef504b987414ca34a962ba5358b2d"], "A six-piece outdoor sectional couch set. The source describes a modern, waterproof seating collection for hosting family outdoors.", [{"label": "Set size", "value": "6 pieces"}]),
        ("Modern Gazebo", ["37bc82_b4f7846df5d04e5e88edc8e8dd6d7b3d"], "A modern gazebo for shade and comfort outdoors. The source specifies a black finish and iron structure; confirm dimensions and installation requirements with the showroom.", [{"label": "Source finish", "value": "Black"}, {"label": "Source material", "value": "Iron"}]),
        ("Outdoor Table with Self-Standing Shade", ["37bc82_4a5d889bb0fc49109e42290f3863ea0c"], "An outdoor dining table and self-standing shade set designed for gathering and dining outdoors. Confirm included pieces and dimensions with the showroom.", []),
    ]
    for name, prefixes, description, specs in outdoor_rows:
        urls = [next(url for url in assets if prefix in url) for prefix in prefixes]
        product(name, "outdoor-living", "Outdoor Living", urls, outdoor_url, specs=specs, description=description)

    # Four basin designs are pictured without a model caption. Descriptive page
    # names make those visible products discoverable, while explicitly avoiding
    # invented manufacturer identities, sizes, materials, or availability.
    basin_groups = [
        ("Oval Vessel Basin", ["37bc82_ff6f39a55acb4ce5b5e2abf20d13b6c7", "37bc82_df3785277a6740099291332982424209"]),
        ("Rectangular Vessel Basin", ["37bc82_704f1f27864f42e6a972b913ba9796df", "37bc82_7251388e722a44c4a3a2d2d7a879b203"]),
        ("Rectangular Inset Basin", ["37bc82_29d69de4c3e5435490a72568121d1146", "37bc82_4524083d18a84ae7b2d5434f7f6e8978"]),
        ("Deep Rectangular Basin", ["37bc82_11241f1137724cb6838c88a9c0e07e6d", "37bc82_09297fc1a48b47f2906d33ca4a78b127"]),
    ]
    for name, prefixes in basin_groups:
        image_urls = [next(url for url in assets if prefix in url) for prefix in prefixes]
        item = product(name, "fixtures", "Fixtures", image_urls, BASE + "/copy-of-countertops-1", specs=[{"label": "Model", "value": "Confirm with showroom"}], description="A " + name.lower() + " pictured in the showroom's fixtures collection. Ask the team to confirm the model, dimensions and compatibility for your project.", source_name="Uncaptioned fixture photo")
        item["needsOwnerReview"] = True

    hero_images = {category["slug"]: category["image"] for category in categories}
    hero_images.update({
        "home": "/media/hero-showroom.jpg",
        "showroom": "/media/hero-showroom.jpg",
        "kitchen": asset_by_prefix("nsplsh_b6a5714395ae40fa92745a57868f2840"),
        "about": asset_by_prefix("37bc82_0d9eeed01513448ca9e1154834772beb"),
        "design": asset_by_prefix("nsplsh_a043fc4ca8f242ae860a9b584a813bb5"),
        "cabinetRoom": asset_by_prefix("nsplsh_3b50ccdbc8c746e39d6c85579317ece7"),
        "countertopRoom": asset_by_prefix("nsplsh_f58faaa89451470299ea0298fd2f1de2"),
    })
    site_content = {
        "business": {"name": "Home Improvement Depot", "shortName": "HID", "address": "3751 S Dogwood Rd", "city": "El Centro", "region": "CA", "postalCode": "92243", "fullAddress": "3751 S Dogwood Rd, El Centro, CA 92243", "phone": "(760) 688-4868", "phoneHref": "tel:+17606884868", "email": "info@hidepot.net", "serviceArea": "Imperial Valley", "hours": None, "mapUrl": "https://www.google.com/maps/search/?api=1&query=3751+S+Dogwood+Rd+El+Centro+CA+92243"},
        "brand": {"logo": "/media/logo.png", "logoInverse": "/media/logo-inverse.png", "originalLogo": "/media/logo-header-original.png", "colors": {"primary": "#273825", "logoGreen": "#203621", "secondary": "#FFBD77", "background": "#F3F0EA", "text": "#273825", "accent": "#ED5829", "sage": "#939C92", "white": "#FFFFFF"}},
        "heroImages": hero_images,
        "about": {"headline": "Luxury should be for everyone.", "description": "Home Improvement Depot is a home improvement showroom based in El Centro, California, specializing in affordable luxury kitchens, bathrooms, vanities, and home upgrades.", "audience": "Homeowners, families, and property investors in the Imperial Valley surrounding El Centro.", "designServices": "Free design services help you plan your kitchen, bathroom, or home upgrade. The team works with you to create a layout, select materials, and bring your vision to life.", "sourceUrl": BASE + "/about"},
        "services": [{"title": "Free design guidance", "description": "Plan layouts, materials and finishes with the showroom team."}, {"title": "Factory-direct selection", "description": "Explore kitchen, bathroom and home products selected for value."}, {"title": "Visit the showroom", "description": "See finishes and materials in person in El Centro."}],
        "contentNotes": ["No prices, live inventory, business hours or customer testimonials were invented.", "The source About page contains a placeholder testimonial; it is deliberately excluded.", "Historic grand-opening discount copy is not carried forward without owner confirmation.", "Product descriptions are editorial summaries of source category text; unlisted specifications require showroom confirmation.", "Four uncaptioned basin designs have descriptive page names and needsOwnerReview=true; their manufacturer/model identities require owner confirmation."],
        "sourceSite": BASE,
        "collectedAt": timestamp,
    }
    catalog = {"categories": categories, "products": products, "collectedAt": timestamp, "sourceSite": BASE}
    (ROOT / "data" / "catalog.json").write_text(json.dumps(catalog, indent=2) + "\n")
    (ROOT / "data" / "site-content.json").write_text(json.dumps(site_content, indent=2) + "\n")
    print("Catalog ready:", len(categories), "categories,", len(products), "products; downloading", len(assets), "unique source images.", flush=True)

    def download(item):
        path = ROOT / "public" / item["localPath"].lstrip("/")
        try:
            if not path.exists() or path.stat().st_size < 100:
                path.write_bytes(request(item["sourceUrl"]))
            try:
                image = Image.open(path)
                image.verify()
            except Exception:
                path.write_bytes(request(item["displayUrl"]))
                image = Image.open(path)
                image.verify()
                item["downloadedFrom"] = item["displayUrl"]
                item["note"] = "Original unavailable; retrieved exact public page image derivative."
            image = Image.open(path)
            item.update({"status": "downloaded", "width": image.width, "height": image.height, "bytes": path.stat().st_size, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
        except Exception as error:
            item.update({"status": "unavailable", "error": str(error)})
        return item

    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        manifest = list(pool.map(download, assets.values()))
    # The logo crops are the exact variants served on the source website. Retain
    # originals and record both crop URLs rather than silently altering the mark.
    for filename, url, source_name in [
        ("logo.png", "https://static.wixstatic.com/media/37bc82_aadb9e705c724777af0ffc20ec16e089~mv2.png/v1/crop/x_245,y_329,w_561,h_363/fill/w_561,h_363,al_c,q_100/logo.png", "Header logo crop"),
        ("logo-inverse.png", "https://static.wixstatic.com/media/37bc82_3a3c89f482e3443fb12d8cb26b71055a~mv2.png/v1/crop/x_223,y_282,w_574,h_433/fill/w_574,h_433,al_c,q_100/logo.png", "Footer logo crop"),
    ]:
        path = MEDIA / filename
        if not path.exists():
            path.write_bytes(request(url))
        image = Image.open(path)
        manifest.append({"sourceUrl": url, "sourcePages": [BASE], "localPath": "/media/" + filename, "alt": source_name, "status": "downloaded", "width": image.width, "height": image.height, "bytes": path.stat().st_size, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
    kitchen_alias = MEDIA / "hero-kitchen.jpg"
    kitchen_url = "https://static.wixstatic.com/media/nsplsh_15bf8954065343879ddc8fec3b3052e1~mv2.jpg/v1/fit/w_2400,h_1600,q_88/hero-kitchen.jpg"
    if not kitchen_alias.exists():
        kitchen_alias.write_bytes(request(kitchen_url))
    image = Image.open(kitchen_alias)
    manifest.append({"sourceUrl": kitchen_url, "sourcePages": [BASE], "localPath": "/media/hero-kitchen.jpg", "alt": "Kitchen photo by Jason Briscoe, existing homepage image derivative", "status": "downloaded", "width": image.width, "height": image.height, "bytes": kitchen_alias.stat().st_size, "sha256": hashlib.sha256(kitchen_alias.read_bytes()).hexdigest()})
    used_product_images = {path for item in products for path in item["images"]}
    for asset in manifest:
        if "logo" in asset["localPath"]:
            asset["role"] = "brand-logo"
        elif asset["localPath"] in used_product_images:
            asset["role"] = "product-photo"
        elif asset["alt"].strip() in ["Instagram", "Facebook", "Youtube", "LinkedIn", "TikTok", "Reddit"]:
            asset["role"] = "social-icon"
        else:
            asset["role"] = "source-photo"
    manifest_object = {"sourceSite": BASE, "collectedAt": timestamp, "pages": [url for _, url, _ in pages], "assets": manifest, "summary": {"originalImageUrls": len(assets), "downloadedFiles": len(manifest), "distinctFileContents": len({asset.get("sha256") for asset in manifest if asset.get("sha256")}), "productPages": len(products), "categoryPages": len(categories), "bytes": sum(asset.get("bytes", 0) for asset in manifest)}, "notes": site_content["contentNotes"]}
    (ROOT / "data" / "assets-manifest.json").write_text(json.dumps(manifest_object, indent=2) + "\n")
    print("Downloaded", sum(a["status"] == "downloaded" for a in manifest), "assets; failures", [a["sourceUrl"] for a in manifest if a["status"] != "downloaded"], flush=True)


if __name__ == "__main__":
    main()
