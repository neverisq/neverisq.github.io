from hashlib import sha256
import json
from pathlib import Path
import re
from shutil import copy2
from urllib.parse import parse_qs, quote, urlencode, urlsplit

project = Path(__file__).resolve().parent
site = project / "site"
video_roots = [project / "videos", site / "videos"]
episodes = []


def asset_url(path, root):
    if root == project / "videos":
        published = site / "video-uploads" / path.relative_to(root)
        published.parent.mkdir(parents=True, exist_ok=True)
        copy2(path, published)
        path = published
    return "./" + quote(path.relative_to(site).as_posix(), safe="/")


def parse_rutube_link(path):
    name = path.relative_to(project)
    text = path.read_text(encoding="utf-8-sig").strip()
    if text.startswith("[InternetShortcut]"):
        text = next((line[4:].strip() for line in text.splitlines() if line.startswith("URL=")), "")
    if any(character.isspace() for character in text):
        raise ValueError(f"{name}: оставь одну ссылку на ролик RUTUBE.")
    url = urlsplit(text)
    if url.scheme != "https" or url.netloc.lower() not in {"rutube.ru", "www.rutube.ru"}:
        raise ValueError(f"{name}: нужна HTTPS-ссылка на ролик RUTUBE.")

    segments = url.path.strip("/").split("/")
    private = len(segments) == 3 and segments[:2] == ["video", "private"]
    embed_link = len(segments) == 3 and segments[:2] == ["play", "embed"]
    public = len(segments) == 2 and segments[0] in {"video", "shorts"}
    if not (private or embed_link or public) or not re.fullmatch(r"[a-fA-F0-9]{32}", segments[-1]):
        raise ValueError(f"{name}: скопируй ссылку через «Поделиться» на странице видео.")

    video_id = segments[-1].lower()
    query = parse_qs(url.query, keep_blank_values=True)
    keys = query.get("p", [])
    if (private or keys) and (len(keys) != 1 or not re.fullmatch(r"[A-Za-z0-9_-]{1,256}", keys[0])):
        raise ValueError(f"{name}: скопируй полную ссылку, включая ключ после ?p=.")

    embed = f"https://rutube.ru/play/embed/{video_id}"
    watch = f"https://rutube.ru/video/{video_id}/"
    if keys:
        access = urlencode({"p": keys[0]})
        embed = f"{embed}/?{access}"
        watch = f"https://rutube.ru/video/private/{video_id}/?{access}"
    return {"provider": "RUTUBE", "embed": embed, "watch": watch}


files = {}
for root in video_roots:
    for path in root.rglob("*"):
        if path.is_file() and path.suffix.casefold() in {".mp4", ".url"}:
            files[path.relative_to(root)] = (path, root)

for local_path, (video, root) in sorted(files.items(), key=lambda item: item[0].as_posix().casefold()):
    thumbnail = next((video.with_suffix(ext) for ext in (".webp", ".jpg", ".jpeg", ".png")
                      if video.with_suffix(ext).is_file()), None)
    collection = local_path.parent.as_posix() if local_path.parent.parts else "Выпуски"
    playback = parse_rutube_link(video) if video.suffix.casefold() == ".url" else {"media": asset_url(video, root)}
    episodes.append({
        "id": sha256(local_path.as_posix().encode()).hexdigest()[:20],
        "title": video.stem,
        "collection": collection,
        "description": "",
        "poster": asset_url(thumbnail, root) if thumbnail else "./assets/hero.webp",
        **playback,
    })

(site / "episodes.json").write_text(
    json.dumps({"episodes": episodes}, ensure_ascii=False, indent=2) + "\n",
    encoding="utf-8",
)
print(f"Indexed {len(episodes)} episodes.")
