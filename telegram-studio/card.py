"""Render a BRAZKA Telegram card and optionally schedule it in the private studio."""
import argparse
import io
import json
import os
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener, urlopen

from PIL import Image, ImageDraw, ImageFont, ImageOps

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
FONT = HERE / "Unbounded-ExtraBold.ttf"
INK = "#101124"
WHITE = "#f8f5ff"
OFFER_COLORS = (
    ("#191f3a", "#88b7ff", "#354c7f"),
    ("#291b35", "#f6a3cf", "#694161"),
    ("#241f3b", "#c9aeff", "#554276"),
)
WIDTH, HEIGHT = 1080, 1350
DEFAULT_POST_TEXT = "Помогу выбрать издание и оформить покупку."
PLATFORM_MARKS = {
    "PS4": ("ps4",),
    "PS5": ("ps5",),
    "PS4 / PS5": ("ps4", "ps5"),
    "PS4 / PS5 (обратная совместимость)": ("ps4",),
}


def load_art(source):
    if urlparse(source).scheme == "https":
        with urlopen(source, timeout=15) as response:
            return Image.open(io.BytesIO(response.read(20_000_001))).convert("RGB")
    path = Path(source)
    if source.startswith("/assets/"):
        path = ROOT / source.lstrip("/")
    return Image.open(path).convert("RGB")


def fitted_font(draw, label, size, width):
    while size >= 18:
        font = ImageFont.truetype(FONT, size)
        if draw.textlength(label, font=font) <= width:
            return font
        size -= 2
    raise ValueError("Text is too long for the card")


def draw_platform_badges(canvas, draw, platform):
    marks = PLATFORM_MARKS.get(platform)
    if not marks:
        font = fitted_font(draw, platform, 32, 250)
        width = round(draw.textlength(platform, font=font)) + 46
        draw.rounded_rectangle((1026 - width, 49, 1026, 106), radius=15,
                               fill=INK, outline="#6f7295", width=2)
        draw.text((1026 - width / 2, 77), platform, font=font, fill=WHITE, anchor="mm")
        return

    right = 1026
    for mark in reversed(marks):
        with Image.open(HERE / f"{mark}-mark.png") as source:
            logo = source.convert("RGBA")
        logo.thumbnail((146, 29), Image.Resampling.LANCZOS)
        left = right - logo.width - 36
        draw.rounded_rectangle((left, 49, right, 106), radius=15,
                               fill=INK, outline="#6f7295", width=2)
        canvas.paste(logo, (left + 18, 77 - logo.height // 2), logo)
        right = left - 12


def draw_card(art, name, platform, offers, destination, focus_x, title_logo=None):
    art_height = 1040
    crop = ImageOps.fit(art, (WIDTH, art_height), Image.Resampling.LANCZOS, centering=(focus_x, 0.38))
    canvas = Image.new("RGB", (WIDTH, HEIGHT), INK)
    canvas.paste(crop, (0, 0))
    mask = Image.new("L", (1, art_height))
    opacity = [
        round(255 * max(0.72 * max(0, 1 - y / 208), max(0, (y - 620) / (art_height - 621)) ** 1.35))
        for y in range(art_height)
    ]
    mask.putdata(opacity)
    canvas.paste(INK, (0, 0, WIDTH, art_height), mask.resize((WIDTH, art_height)))

    draw = ImageDraw.Draw(canvas)
    logo = Image.open(ROOT / "assets/brazka-logo.png").convert("RGBA")
    visible_logo = logo.getchannel("A").point(lambda alpha: 255 if alpha > 80 else 0).getbbox()
    logo = logo.crop(visible_logo)
    logo.thumbnail((245, 54), Image.Resampling.LANCZOS)
    canvas.paste(logo, (54, 77 - logo.height // 2), logo)
    draw_platform_badges(canvas, draw, platform)

    if title_logo is None:
        draw.text((WIDTH // 2, 990), name, font=fitted_font(draw, name, 122, 940),
                  fill=WHITE, anchor="ms")
    else:
        title_logo.thumbnail((386, 278), Image.Resampling.LANCZOS)
        canvas.paste(title_logo, ((WIDTH - title_logo.width) // 2, 998 - title_logo.height), title_logo)

    gap = 24
    card_width = (WIDTH - 108 - gap * (len(offers) - 1)) // len(offers)
    for index, (label, price) in enumerate(offers):
        left = 54 + index * (card_width + gap)
        background, accent, border = OFFER_COLORS[index]
        draw.rounded_rectangle((left, 1044, left + card_width, 1293), radius=26,
                               fill=background, outline=border, width=2)
        center = left + card_width / 2
        label = label.upper()
        amount = f"{price:,}".replace(",", " ") + " ₽"
        draw.text((center, 1132), label, fill=accent,
                  font=fitted_font(draw, label, 34, card_width - 22), anchor="ms")
        draw.text((center, 1237), amount, fill=WHITE,
                  font=fitted_font(draw, amount, 76, card_width - 40), anchor="ms")

    for quality in (92, 86, 78):
        canvas.save(destination, quality=quality, optimize=True)
        if destination.stat().st_size <= 900_000:
            return
    raise ValueError("JPEG exceeds the studio upload limit")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def schedule(manifest, image):
    url = urlparse(os.environ.get("STUDIO_URL", "").strip())
    if url.scheme != "https" or not re.fullmatch(
        r"brazka-telegram-studio[.][a-z0-9-]+[.]workers[.]dev", url.netloc
    ) or url.path.rstrip("/") != "/telegram-studio" or url.query or url.fragment:
        raise ValueError("Set STUDIO_URL to the Worker URL ending in /telegram-studio/")

    key = os.environ.get("STUDIO_EDITOR_KEY")
    if not key or len(key) < 32:
        raise ValueError("Set STUDIO_EDITOR_KEY in the environment before uploading")
    boundary = uuid.uuid4().hex
    body = b"".join([
        f'--{boundary}\r\nContent-Disposition: form-data; name="post"\r\n\r\n'.encode(),
        json.dumps(manifest, ensure_ascii=False).encode(), b"\r\n",
        f'--{boundary}\r\nContent-Disposition: form-data; name="image"; filename="card.jpg"\r\n'
        'Content-Type: image/jpeg\r\n\r\n'.encode(),
        image.read_bytes(), f"\r\n--{boundary}--\r\n".encode(),
    ])
    request = Request(url.geturl().rstrip("/") + "/posts", data=body, headers={
        "Authorization": "Bearer " + key, "User-Agent": "BRAZKA-Telegram-Studio/1.0",
        "Content-Type": "multipart/form-data; boundary=" + boundary})
    with build_opener(NoRedirect()).open(request, timeout=25) as response:
        print(response.read().decode())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("game", help="Game ID from games.json")
    parser.add_argument("--title", help="Short title for the artwork")
    parser.add_argument("--text", help="Optional short introduction below the title")
    parser.add_argument("--art", help="Optional approved artwork path or HTTPS URL")
    parser.add_argument("--title-logo", type=Path, help="Optional local title logo with transparency")
    parser.add_argument("--focus-x", type=float, default=0.5, help="Horizontal crop position from 0 to 1")
    parser.add_argument("--offer", nargs=2, action="append", metavar=("EDITION", "PRICE"),
                        help="Explicit verified offer, repeat once per edition")
    parser.add_argument("--edition-detail", nargs=2, action="append", metavar=("EDITION", "DETAIL"),
                        help="Verified contents for an edition shown on the card")
    parser.add_argument("--when", required=True, help="Publication timestamp including UTC offset")
    parser.add_argument("--id", required=True, help="Unique slug for this publication")
    parser.add_argument("--output", type=Path, required=True, help="Output JPEG path")
    parser.add_argument("--upload", action="store_true", help="Add the rendered card to the private queue")
    args = parser.parse_args()
    if not 0 <= args.focus_x <= 1:
        parser.error("--focus-x must be between 0 and 1")
    publish_at = datetime.fromisoformat(args.when)
    if publish_at.utcoffset() is None:
        parser.error("--when must include a UTC offset")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,79}", args.id):
        parser.error("--id must be a lowercase slug, at most 80 characters")

    catalog = json.loads((ROOT / "games.json").read_text(encoding="utf-8"))
    game = catalog["titles"][args.game]
    name = args.title or game["title"]
    platform = game.get("platform", "PlayStation")
    if args.offer:
        offers = [(label, int(price)) for label, price in args.offer]
    else:
        offers = []
        for group in catalog["groups"]:
            for edition in group["games"]:
                if edition["gameId"] != args.game or edition.get("availability", {}).get("turkey") == "unavailable":
                    continue
                price = edition.get("prices", {}).get("turkey")
                expires = edition.get("discounts", {}).get("turkey", {}).get("endsAt")
                if type(price) is int and price > 0 and (
                    not expires or datetime.fromisoformat(expires) > max(publish_at, datetime.now(timezone.utc))
                ):
                    label = edition.get("editionLabel") or edition["editionId"].replace("-", " ").title()
                    offers.append((label, price))
    if not 1 <= len(offers) <= 3 or any(price <= 0 for _, price in offers):
        parser.error("Provide one to three verified offers with positive prices")

    sections = [f"{name} · {platform}"]
    intro = (args.text or "").strip()
    if intro:
        sections.append(intro)
    if args.edition_detail:
        details = {label.casefold(): detail.strip() for label, detail in args.edition_detail}
        if len(details) != len(args.edition_detail) or set(details) != {label.casefold() for label, _ in offers}:
            parser.error("Provide one --edition-detail for each edition shown on the card")
        if not all(details.values()):
            parser.error("Edition details must not be empty")
        sections.append("\n".join(f"{label} — {details[label.casefold()]}" for label, _ in offers))
    elif not intro:
        sections.append(DEFAULT_POST_TEXT)
    caption = "\n\n".join(sections)
    if len(caption.encode("utf-16-le")) // 2 > 1024:
        parser.error("Telegram caption must fit within 1024 characters")
    manifest = {"id": args.id, "publishAt": publish_at.isoformat(), "caption": caption}
    title_logo = None
    if args.title_logo:
        with Image.open(args.title_logo) as image:
            title_logo = image.convert("RGBA")
    draw_card(load_art(args.art or game["image"]), name, platform, offers, args.output, args.focus_x, title_logo)
    args.output.with_suffix(".json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.upload:
        schedule(manifest, args.output)


if __name__ == "__main__":
    main()
