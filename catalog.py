from hashlib import sha256
import json
from pathlib import Path
from urllib.parse import quote

site = Path(__file__).resolve().parent / "site"
video_root = site / "videos"
episodes = []

def asset_url(path):
    return "./" + quote(path.relative_to(site).as_posix(), safe="/")

for video in sorted(video_root.rglob("*"), key=lambda item: item.as_posix().casefold()):
    if not video.is_file() or video.suffix.casefold() != ".mp4":
        continue
    local_path = video.relative_to(video_root)
    thumbnail = next((video.with_suffix(ext) for ext in (".webp", ".jpg", ".jpeg", ".png")
                      if video.with_suffix(ext).is_file()), None)
    collection = local_path.parent.as_posix() if local_path.parent.parts else "Выпуски"
    episodes.append({
        "id": sha256(local_path.as_posix().encode()).hexdigest()[:20],
        "title": video.stem,
        "collection": collection,
        "description": "",
        "poster": asset_url(thumbnail) if thumbnail else "./assets/hero.webp",
        "media": asset_url(video),
    })

(site / "episodes.json").write_text(
    json.dumps({"episodes": episodes}, ensure_ascii=False, indent=2) + "\n",
    encoding="utf-8",
)
print(f"Indexed {len(episodes)} MP4 files.")
