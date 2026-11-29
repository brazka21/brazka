"""Render and optionally submit an editorial request using the current catalog."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.error import HTTPError

from card import HERE, ROOT, schedule


def queue_post(request_path, upload):
    request = json.loads(request_path.read_text(encoding="utf-8"))
    post_id = request_path.stem
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,79}", post_id):
        raise ValueError("Invalid publication ID")
    due = datetime.fromisoformat(request["publishAt"])
    if due.utcoffset() is None:
        raise ValueError("Publication time must include an explicit time offset")
    price_at = max(due, datetime.now(timezone.utc))
    details = request["editions"]
    if not isinstance(details, dict) or not 1 <= len(details) <= 3:
        raise ValueError("Provide verified descriptions for one to three editions")
    if any(not isinstance(detail, str) or not detail.strip() for detail in details.values()):
        raise ValueError("Each edition description must contain text")

    game_id = request["gameId"]
    catalog = json.loads((ROOT / "games.json").read_text(encoding="utf-8"))
    editions = {
        edition["editionId"]: edition
        for group in catalog["groups"]
        for edition in group["games"]
        if edition["gameId"] == game_id
    }
    args = []
    for edition_id, detail in details.items():
        edition = editions.get(edition_id)
        if not edition:
            raise ValueError(f"Edition is absent from the catalog: {edition_id}")
        price = edition.get("prices", {}).get("turkey")
        expires = edition.get("discounts", {}).get("turkey", {}).get("endsAt")
        if (edition.get("availability", {}).get("turkey") != "available" or
                type(price) is not int or price <= 0 or
                (expires and datetime.fromisoformat(expires) <= price_at)):
            raise ValueError(f"No valid BRAZKA Turkey price at publication time: {edition_id}")
        label = edition.get("editionLabel") or edition_id.replace("-", " ").title()
        args.extend(["--offer", label, str(price), "--edition-detail", label, detail])

    with TemporaryDirectory() as directory:
        output = Path(directory) / "post.jpg"
        command = [
            sys.executable, str(HERE / "card.py"), game_id, "--id", post_id,
            "--when", due.isoformat(), "--output", str(output), *args,
        ]
        subprocess.run(command, cwd=ROOT, check=True)
        manifest = output.with_suffix(".json").read_text(encoding="utf-8")
        if not upload:
            print(manifest, end="")
            return
        try:
            schedule(json.loads(manifest), output)
        except HTTPError as error:
            if error.code != 409:
                raise
            print(f"Publication is already recorded: {post_id}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("request", type=Path)
    parser.add_argument("--upload", action="store_true")
    options = parser.parse_args()
    queue_post(options.request, options.upload)
