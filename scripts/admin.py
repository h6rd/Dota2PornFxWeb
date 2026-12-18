import argparse
import json
import os
import re
import secrets
import shlex
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import traceback
import urllib.request
import uuid
import webbrowser
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, urlparse

if sys.stdout.encoding != "utf-8":
    sys.stdout.reconfigure(encoding="utf-8")

HERE = Path(__file__).resolve().parent
ADD_MOD = HERE / "add_mod.py"
MIGRATE = HERE / "migrate_to_releases.py"
VALIDATE = HERE / "validate_data.py"
MODS_REL = "assets/data/mods.json"
CONSTS_REL = "assets/data/constants.json"
TAG_KEY_RE = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
IMG_TYPES = {
    ".webp": "image/webp",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
}
APP = None


# helpers


_TR = dict(
    zip(
        "абвгдеёжзийклмнопрстуфхцчшщъыьэюя",
        [
            "a",
            "b",
            "v",
            "g",
            "d",
            "e",
            "e",
            "zh",
            "z",
            "i",
            "y",
            "k",
            "l",
            "m",
            "n",
            "o",
            "p",
            "r",
            "s",
            "t",
            "u",
            "f",
            "h",
            "ts",
            "ch",
            "sh",
            "sch",
            "",
            "y",
            "",
            "e",
            "yu",
            "ya",
        ],
    )
)


def translit(s):
    out = []
    for ch in str(s):
        t = _TR.get(ch.lower())
        out.append(ch if t is None else (t.capitalize() if ch.isupper() else t))
    return "".join(out)


def slug(s, fallback="mod"):
    s = re.sub(r"[^A-Za-z0-9._-]+", "-", translit(str(s).strip())).strip("-._")
    return s or fallback


def roman(n):
    out = ""
    for v, r in ((10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")):
        while n >= v:
            out += r
            n -= v
    return out or "I"


def mods_base(s):
    """file/preview name as it is written in mods.json and on disk: made from the MOD NAME, spaces are kept,
    Cyrillic is transliterated, characters a file name can't carry are dropped"""
    s = translit(str(s))
    s = re.sub(r"[^A-Za-z0-9 ._-]+", " ", s)
    s = re.sub(
        r"(?<!\d)\.|\.(?!\d)", " ", s
    )  # 'Naga.Siren' -> 'Naga Siren' (mods.json has no dots), 'v1.2' stays
    s = re.sub(r"\s+", " ", s).strip(" ._-")
    return s or "mod"


def asset_name(fname):
    """how the file is called inside a GitHub release: spaces (and odd characters) become dots"""
    p = Path(str(fname))
    stem, ext = (
        (str(fname)[: -len(p.suffix)], p.suffix) if p.suffix else (str(fname), "")
    )
    stem = re.sub(r"[^A-Za-z0-9_.-]+", ".", translit(stem))
    stem = re.sub(r"\.{2,}", ".", stem).strip(".")
    return (stem or "mod") + ext


def fkey(fname):
    """identity of a file in the releases repo (so 'A B.zip' and 'A.B.zip' count as the same file)"""
    return asset_name(fname).lower()


def sha256_file(path):
    import hashlib

    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def now_ts():
    return int(time.time())


def category_lists(content):
    """-> [(group_or_None, list_of_mods)] for a category (plain list or {groups:[...]})"""
    if isinstance(content, list):
        return [(None, content)]
    if isinstance(content, dict) and isinstance(content.get("groups"), list):
        return [
            (g, g["mods"])
            for g in content["groups"]
            if isinstance(g, dict) and isinstance(g.get("mods"), list)
        ]
    return []


def find_mod(data, category, name):
    for g, lst in category_lists((data.get("modsData") or {}).get(category)):
        for i, m in enumerate(lst):
            if isinstance(m, dict) and m.get("name") == name:
                return g, lst, i
    return None


def name_taken(data, category, name):
    low = name.strip().lower()
    for _g, lst in category_lists((data.get("modsData") or {}).get(category)):
        for m in lst:
            if isinstance(m, dict) and str(m.get("name", "")).strip().lower() == low:
                return True
    return False


def file_refs(entry):
    """[(target, value)] for every zip reference of a mod entry"""
    out = []
    for k in ("file", "fileWin", "fileLinux"):
        if isinstance(entry.get(k), str) and entry[k]:
            out.append((k, entry[k]))
    for i, st in enumerate(entry.get("styles") or []):
        if isinstance(st, dict):
            for k in ("file", "fileWin", "fileLinux"):
                if isinstance(st.get(k), str) and st[k]:
                    out.append((f"styles.{i}.{k}", st[k]))
    return out


def preview_refs(entry):
    out = []
    if isinstance(entry.get("preview"), str) and entry["preview"]:
        out.append(("preview", entry["preview"]))
    for i, st in enumerate(entry.get("styles") or []):
        if (
            isinstance(st, dict)
            and isinstance(st.get("preview"), str)
            and st["preview"]
        ):
            out.append((f"styles.{i}.preview", st["preview"]))
    return out


def path_get(entry, target):
    cur = entry
    for part in target.split("."):
        cur = cur[int(part)] if isinstance(cur, list) else cur[part]
    return cur


def path_set(entry, target, value):
    parts = target.split(".")
    cur = entry
    for part in parts[:-1]:
        cur = cur[int(part)] if isinstance(cur, list) else cur[part]
    last = parts[-1]
    if isinstance(cur, list):
        cur[int(last)] = value
    else:
        cur[last] = value


def simple_name(value):
    return (
        isinstance(value, str)
        and value
        and "/" not in value
        and "\\" not in value
        and ".." not in value
        and not value.startswith(("http://", "https://"))
    )


def touch_recent(data, category, name):
    rec = data.get("recentlyAddedMods")
    if not isinstance(rec, list):
        rec = data["recentlyAddedMods"] = []
    rec[:] = [
        r
        for r in rec
        if not (
            isinstance(r, dict)
            and r.get("name") == name
            and r.get("category") == category
        )
    ]
    rec.insert(0, {"name": name, "category": category})


# app state
class Job:
    def __init__(self):
        self.id = uuid.uuid4().hex[:10]
        self.lines = []
        self.status = "running"
        self.error = None
        self.lock = threading.Lock()

    def log(self, line):
        with self.lock:
            self.lines.append(str(line))


class ConsoleJob(Job):
    def log(self, line):
        print(line, flush=True)


class App:
    def __init__(self, a):
        self.root = Path.cwd()
        self.mods_path = self.root / MODS_REL
        self.consts_path = self.root / CONSTS_REL
        self.previews = self.root / "assets" / "previews"
        self.releases = Path(a.releases_dir).resolve()
        self.repo = a.repo
        self.dry = a.dry_run
        self.dota_maps = Path(a.dota_maps_dir).expanduser()
        self.terrain_busy = threading.Lock()
        self.token = secrets.token_urlsafe(24)
        self.work = Path(
            os.environ.get("D2PFX_ADMIN_HOME") or (Path.home() / ".d2pfx-admin")
        )
        (self.work / "uploads").mkdir(parents=True, exist_ok=True)
        (self.work / "backups").mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.bg_busy = threading.Lock()
        self.temp_dir = (
            Path(a.temp_dir).expanduser().resolve() if a.temp_dir else self.work / "temp"
        )
        self.panorama_dir = (
            Path(a.panorama_dir).expanduser().resolve()
            if a.panorama_dir
            else self.work / "panorama"
        )
        self.jobs = {}
        self.trailing_nl = True
        self.state_path = self.work / "state.json"
        # uploads (and extracted bundle files) older than 3 days are not needed any more
        try:
            cutoff = time.time() - 3 * 86400
            for d in (self.work / "uploads").iterdir():
                if d.is_dir() and d.stat().st_mtime < cutoff:
                    shutil.rmtree(d, ignore_errors=True)
        except OSError:
            pass

    # -- mods.json
    def load(self):
        text = self.mods_path.read_text(encoding="utf-8")
        self.trailing_nl = text.endswith("\n")
        return json.loads(text), text

    def dump(self, data):
        return json.dumps(data, indent=2, ensure_ascii=False) + (
            "\n" if self.trailing_nl else ""
        )

    def save(self, data):
        with self.lock:
            if self.mods_path.exists():
                ts = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
                shutil.copy2(self.mods_path, self.work / "backups" / f"mods-{ts}.json")
                old = sorted((self.work / "backups").glob("mods-*.json"))
                for p in old[:-100]:
                    p.unlink(missing_ok=True)
            tmp = self.mods_path.with_name("mods.json.tmp")
            with open(tmp, "w", encoding="utf-8", newline="") as f:
                f.write(self.dump(data))
            os.replace(tmp, self.mods_path)

    # constants.json (authors, tag names)
    def load_consts(self):
        try:
            text = self.consts_path.read_text(encoding="utf-8")
            return json.loads(text), text
        except Exception:  # noqa: BLE001
            return None, ""

    @staticmethod
    def dump_consts(data):
        return json.dumps(data, indent=2, ensure_ascii=False) + "\n"

    def save_consts(self, data):
        with self.lock:
            if self.consts_path.exists():
                ts = datetime.now().strftime("%Y%m%d-%H%M%S-%f")
                shutil.copy2(
                    self.consts_path, self.work / "backups" / f"consts-{ts}.json"
                )
                old = sorted((self.work / "backups").glob("consts-*.json"))
                for p in old[:-30]:
                    p.unlink(missing_ok=True)
            tmp = self.consts_path.with_name("constants.json.tmp")
            with open(tmp, "w", encoding="utf-8", newline="") as f:
                f.write(self.dump_consts(data))
            os.replace(tmp, self.consts_path)

    def undo(self):
        with self.lock:
            backs = sorted((self.work / "backups").glob("mods-*.json"))
            if not backs:
                raise ValueError("nothing to undo")
            last = backs[-1]
            shutil.copy2(last, self.mods_path)
            last.unlink()
            return len(backs) - 1

    # pending release removals (executed on Publish, after the site stopped referencing the files)
    def get_state(self):
        try:
            return json.loads(self.state_path.read_text(encoding="utf-8"))
        except Exception:
            return {"pending_remove": []}

    def set_state(self, st):
        self.state_path.write_text(json.dumps(st, indent=2), encoding="utf-8")

    # manifest
    def manifest_index(self):
        """lower-case 'category/name' -> manifest entry (cached until manifest.json / state.json change).
        Files renamed locally but not yet published are visible under their new name too."""
        p = self.releases / "manifest.json"
        try:
            ms = p.stat()
            try:
                ss = self.state_path.stat().st_mtime_ns
            except OSError:
                ss = 0
            sig = (ms.st_mtime_ns, ms.st_size, ss)
        except OSError:
            return {}
        c = getattr(self, "_mi", None)
        if c and c[0] == sig:
            return c[1]
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            return {}
        idx = {f"{f['category']}/{f['name']}".lower(): f for f in data.get("files", [])}
        for r in self.get_state().get("pending_rename") or []:
            o = f"{r.get('category')}/{r.get('old')}".lower()
            n = f"{r.get('category')}/{r.get('new')}".lower()
            if o in idx and n not in idx:
                idx[n] = idx[o]
        for r in (
            self.get_state().get("pending_recat") or []
        ):  # moved to another category, not yet published
            o = f"{r.get('category')}/{r.get('name')}".lower()
            n = f"{r.get('newCategory')}/{r.get('name')}".lower()
            if o in idx and n not in idx:
                idx[n] = idx[o]
        self._mi = (sig, idx)
        return idx

    def manifest_keys(self):
        return set(self.manifest_index())

    def in_manifest(self, cat, fname):
        k = self.manifest_keys()
        return (
            f"{cat}/{fname}".lower() in k or f"{cat}/{asset_name(fname)}".lower() in k
        )

    # uploads
    def upload_path(self, uid):
        d = self.work / "uploads" / re.sub(r"[^0-9a-f]", "", str(uid))
        files = list(d.iterdir()) if d.is_dir() else []
        if len(files) != 1:
            raise ValueError("uploaded file not found (upload it again)")
        return files[0]


def start_job(fn, *args):
    job = Job()
    APP.jobs[job.id] = job

    def run():
        try:
            fn(job, *args)
            job.status = "ok"
        except Exception as e:
            job.error = str(e)
            job.log("ERROR: " + str(e))
            if os.environ.get("D2PFX_ADMIN_DEBUG"):
                job.log(traceback.format_exc())
            job.status = "error"

    threading.Thread(target=run, daemon=True).start()
    return job.id


def run_cmd(job, cmd, cwd=None, check=True, env_extra=None):
    job.log("$ " + " ".join(shlex.quote(str(c)) for c in cmd))
    env = {
        **os.environ,
        "PYTHONIOENCODING": "utf-8",
        "PYTHONUNBUFFERED": "1",
        **(env_extra or {}),
    }
    p = subprocess.Popen(
        [str(c) for c in cmd],
        cwd=str(cwd or APP.root),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    for line in p.stdout:
        job.log(line.rstrip())
    rc = p.wait()
    if check and rc != 0:
        raise RuntimeError(f"command failed with exit code {rc}")
    return rc


def git_out(*args, cwd=None):
    r = subprocess.run(
        ["git", *args],
        cwd=str(cwd or APP.root),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    return r.returncode, r.stdout.strip(), r.stderr.strip()


# previews


def place_preview(src, category, stem):
    """copy/convert an uploaded image into assets/previews/<category>/, return the file name"""
    ext = src.suffix.lower()
    if ext not in IMG_TYPES:
        raise ValueError(f"unsupported image type: {src.name}")
    convert = False
    if ext != ".webp":
        try:
            import PIL  # noqa: F401

            convert = True
        except ImportError:
            convert = False
    final_ext = ".webp" if convert else ext
    name = f"{stem}{final_ext}"
    dest_dir = APP.previews / category
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / name
    if convert:
        from PIL import Image

        try:
            with Image.open(src) as im:
                im.save(dest, "WEBP", quality=88)
        except Exception as e:  # noqa: BLE001
            dest.unlink(missing_ok=True)
            raise ValueError(f"cannot read the image {src.name}: {e}") from None
    else:
        shutil.copy2(src, dest)
    return name


def delete_preview(category, name):
    if simple_name(name):
        (APP.previews / category / name).unlink(missing_ok=True)


# jobs


def stage_and_upload(job, category, items, update):
    """items: [(final_file_name, source_path)] -> add_mod.py (uploads to releases, updates manifest)"""
    stage = Path(tempfile.mkdtemp(prefix="admin-stage-", dir=APP.work))
    try:
        cmd = [
            sys.executable,
            ADD_MOD,
            "--category",
            category,
            "--releases-dir",
            APP.releases,
            "--repo",
            APP.repo,
        ]
        for fname, src in items:
            dst = stage / fname
            shutil.copy2(src, dst)
            cmd += ["--zip", dst]
        if update:
            cmd.append("--update")
        if APP.dry:
            cmd.append("--dry-run")
        run_cmd(job, cmd)
    finally:
        shutil.rmtree(stage, ignore_errors=True)


def category_used_files(content):
    """lower-case names of every zip already referenced inside a category"""
    return {
        fkey(v)
        for _g, lst in category_lists(content)
        for m in lst
        if isinstance(m, dict)
        for _t, v in file_refs(m)
        if isinstance(v, str)
    }


def check_file_name(cat, fname, zp, used, index):
    """-> True when the identical file is already in the releases repo (reuse), raises when the name is taken"""
    if fkey(fname) in used:
        raise ValueError(
            f"file name is already taken: {fname} (change the mod name or the 'file name' field)"
        )
    entry_m = index.get(f"{cat}/{fname}".lower()) or index.get(
        f"{cat}/{asset_name(fname)}".lower()
    )
    if entry_m:
        # in the manifest but not in mods.json = leftover of an interrupted run; identical content is reused
        if entry_m.get("sha256") and entry_m["sha256"] == sha256_file(zp):
            return True
        raise ValueError(
            f"file name is already taken: {fname} (change the 'file name' field)"
        )
    return False


# manifest.json: 'name' = catalog file name (spaces), the asset keeps the dots


def catalog_file_refs(data):
    """{(category lower, fkey): {exact 'file' values}} for every zip referenced by mods.json"""
    out = {}
    for cat, content in (data.get("modsData") or {}).items():
        for _g, lst in category_lists(content):
            for m in lst:
                if isinstance(m, dict):
                    for _t, v in file_refs(m):
                        if simple_name(v):
                            out.setdefault((cat.lower(), fkey(v)), set()).add(v)
    return out


def plan_manifest_name_fixes(data, manifest, only=None, extra=None):
    """-> (fixes [(entry, old_name, new_name)], skipped [(category, name, reason)]).
    An entry is wrong when its name equals a catalog name only after turning spaces into dots."""
    refs = catalog_file_refs(data)
    for k, v in (extra or {}).items():
        refs.setdefault(k, set()).update(v)
    files = [
        f
        for f in manifest.get("files", [])
        if isinstance(f, dict) and isinstance(f.get("name"), str) and "category" in f
    ]
    have = {(str(f["category"]).lower(), f["name"].lower()) for f in files}
    exact = {(c, v.lower()) for (c, _k), vs in refs.items() for v in vs}
    fixes, skipped = [], []
    for f in files:
        cat, name = str(f["category"]), f["name"]
        key = (cat.lower(), name.lower())
        if key in exact or (only is not None and (cat.lower(), fkey(name)) not in only):
            continue
        cands = refs.get((cat.lower(), fkey(name)))
        if not cands:
            continue  # not in the catalog: not ours to rename
        if len(cands) > 1:
            skipped.append((cat, name, "ambiguous: " + ", ".join(sorted(cands))))
            continue
        new = next(iter(cands))
        if (cat.lower(), new.lower()) in have:
            skipped.append((cat, name, f"'{new}' already exists in the manifest"))
            continue
        fixes.append((f, name, new))
    return fixes, skipped


def rename_in_manifest_text(text, fixes):
    """rename the 'name' values inside the manifest TEXT (the file is not reformatted).
    -> (new_text, applied, failed). Verified by parsing the result: only those names may differ."""
    expected = json.loads(text)
    new_text, applied, failed = text, [], []
    for f, old, new in fixes:
        done = False
        for ea in (False, True):
            rx = re.compile(
                r'("name"\s*:\s*)' + re.escape(json.dumps(old, ensure_ascii=ea))
            )
            if len(rx.findall(new_text)) == 1:
                new_text = rx.sub(
                    lambda m, n=new, e=ea: m.group(1) + json.dumps(n, ensure_ascii=e),
                    new_text,
                    count=1,
                )
                done = True
                break
        (applied if done else failed).append((f, old, new))
    for f, old, new in applied:
        for e in expected.get("files", []):
            if e.get("category") == f.get("category") and e.get("name") == old:
                e["name"] = new
                break
    if json.loads(new_text) != expected:
        raise RuntimeError(
            "renaming would change something else in manifest.json; nothing written"
        )
    return new_text, applied, failed


def repair_manifest_names(job, apply=True, only=None, extra=None, pull=False):
    """-> number of entries that needed a fix"""
    rel = APP.releases
    mf = rel / "manifest.json"
    if not mf.exists():
        job.log(f"manifest.json not found in {rel}")
        return 0
    if pull and apply and not APP.dry:
        run_cmd(job, ["git", "-C", rel, "pull", "--ff-only"])
    with open(
        mf, encoding="utf-8", newline=""
    ) as fh:  # newline="": keep CRLF/LF as it is
        text = fh.read()
    data, _ = APP.load()
    fixes, skipped = plan_manifest_name_fixes(data, json.loads(text), only, extra)
    for cat, name, why in skipped:
        job.log(f"  skipped {cat}/{name}: {why}")
    if not fixes:
        job.log("Manifest names are fine.")
        return 0
    for f, old, new in fixes:
        keep = f" (asset stays {f['asset']})" if f.get("asset") else ""
        job.log(f"  {f['category']}: {old}  ->  {new}{keep}")
    if not apply or APP.dry:
        job.log(
            f"{len(fixes)} manifest entr{'y' if len(fixes) == 1 else 'ies'} would be renamed. "
            + ("[dry-run]" if APP.dry else "Nothing written; add --apply to fix them.")
        )
        return len(fixes)
    new_text, applied, failed = rename_in_manifest_text(text, fixes)
    for f, old, _new in failed:
        job.log(
            f"  could not rename {f['category']}/{old} (name occurs more than once), edit by hand"
        )
    if not applied:
        return len(fixes)
    tmp = mf.with_name("manifest.json.tmp")
    with open(tmp, "w", encoding="utf-8", newline="") as fh:
        fh.write(new_text)
    os.replace(tmp, mf)
    run_cmd(job, ["git", "-C", rel, "add", "manifest.json"])
    rc, _, _ = git_out("diff", "--cached", "--quiet", cwd=rel)
    if rc != 0:
        run_cmd(
            job,
            [
                "git",
                "-C",
                rel,
                "commit",
                "-m",
                f"fix: manifest names with spaces ({len(applied)})",
            ],
        )
        run_cmd(job, ["git", "-C", rel, "push"])
        job.log(
            f"Fixed and pushed {len(applied)} manifest entr{'y' if len(applied) == 1 else 'ies'}."
        )
    return len(fixes)


def ensure_manifest_names(job, cat, names):
    """after an upload: each uploaded file must be in the manifest under its spaced catalog name"""
    if APP.dry:
        return
    extra = {(cat.lower(), fkey(n)): {n} for n in names}
    try:
        n = repair_manifest_names(job, apply=True, only=set(extra), extra=extra)
        if n:
            job.log("Manifest names corrected after the upload.")
    except Exception as e:  # noqa: BLE001
        job.log(
            f"WARNING: could not check/fix manifest names automatically: {e}\n"
            "  fix later with:  python admin.py --fix-manifest --apply"
        )


def place_previews(job, cat, plan):
    """place all previews; a broken image must fail BEFORE anything is uploaded. Returns the placed names."""
    placed = []
    try:
        for x in plan:
            x["previewName"] = (
                place_preview(x["preview"], cat, x["stem"])
                if x.get("preview")
                else None
            )
            if x["previewName"]:
                placed.append(x["previewName"])
                job.log(f"preview: assets/previews/{cat}/{x['previewName']}")
    except Exception:
        for nm in placed:
            delete_preview(cat, nm)
        raise
    return placed


def upload_plan(job, cat, plan):
    # The file is staged under the CATALOG name (spaces, exactly the 'file' value of mods.json):
    # add_mod.py writes this name into manifest.json, and the manager asks for exactly that name.
    # The dotted name ("A.B.C.zip") is only the GitHub asset name and is made by GitHub / add_mod.py.
    todo = [(x["file"], x["zip"]) for x in plan if not x["reuse"]]
    for x in plan:
        if x["reuse"]:
            job.log(
                f"{x['file']}: already in the releases repo with identical content, not uploaded again"
            )
    if todo:
        job.log(
            f"Uploading {len(todo)} file(s) to the releases repo: "
            + ", ".join(n for n, _p in todo[:3])
            + (" ..." if len(todo) > 3 else "")
        )
        stage_and_upload(job, cat, todo, update=False)
    # safety net: whatever add_mod.py wrote, manifest 'name' must be the spaced catalog name
    ensure_manifest_names(job, cat, [x["file"] for x in plan])


def insert_entry(data, cat, p, entry):
    """append entry to the category (plain list or the chosen/new group)"""
    content = data["modsData"][cat]
    if isinstance(content, dict) and isinstance(content.get("groups"), list):
        gid = str(p.get("groupId") or "").strip()
        gname = str(p.get("groupName") or "").strip()
        grp = next(
            (
                g
                for g in content["groups"]
                if isinstance(g, dict) and gid and g.get("id") == gid
            ),
            None,
        )
        if not grp and gname:
            grp = next(
                (
                    g
                    for g in content["groups"]
                    if isinstance(g, dict)
                    and str(g.get("name", "")).strip().lower() == gname.lower()
                ),
                None,
            )
            if not grp:
                grp = {"id": slug(gname, "group").lower(), "name": gname, "mods": []}
                content["groups"].append(grp)
        if not grp:
            raise ValueError(
                "this category has groups: choose one or type a new group name"
            )
        grp["mods"].append(entry)
    elif isinstance(content, list):
        content.append(entry)
    else:
        raise ValueError(f"unsupported structure of category '{cat}'")


def build_plan(cat, used, index, base, zips, used_prev=None):
    """zips: [{uploadId, previewUploadId?, label?, color?}] -> (styled, plan). Raises on any name clash."""
    styled = len(zips) > 1 or bool(zips[0].get("label"))
    plan = []
    for i, z in enumerate(zips):
        label = str(z.get("label") or "").strip() or f"Style {roman(i + 1)}"
        stem = mods_base(f"{base} {label}") if styled else base
        fname = f"{stem}.zip"
        zp = APP.upload_path(z["uploadId"])
        if not zipfile.is_zipfile(zp):
            raise ValueError(f"not a valid zip: {zp.name}")
        reuse = check_file_name(cat, fname, zp, used, index)
        pv = APP.upload_path(z["previewUploadId"]) if z.get("previewUploadId") else None
        if pv and used_prev and stem.lower() in used_prev:
            raise ValueError(
                f"the preview name '{stem}' is already used by another mod (change the file name)"
            )
        plan.append(
            {
                "file": fname,
                "zip": zp,
                "preview": pv,
                "label": label,
                "color": z.get("color") or "#888888",
                "stem": stem,
                "reuse": reuse,
            }
        )
    if len({fkey(x["file"]) for x in plan}) != len(plan):
        raise ValueError(
            "two styles produce the same file name (give every style a different label)"
        )
    return styled, plan


def make_entry(name, styled, plan, tags, links):
    entry = {"name": name}
    if styled:
        entry["styles"] = []
        for x in plan:
            st = {"label": x["label"], "color": x["color"]}
            if x["previewName"]:
                st["preview"] = x["previewName"]
            st["file"] = x["file"]
            entry["styles"].append(st)
    else:
        if plan[0]["previewName"]:
            entry["preview"] = plan[0]["previewName"]
        entry["file"] = plan[0]["file"]
    if tags:
        entry["tags"] = dict(tags)
    if links:
        entry["links"] = json.loads(json.dumps(links))
    entry["meta"] = {"date": now_ts(), "commit-sha": ""}
    return entry


def category_used_previews(content):
    return {
        Path(v).stem.lower()
        for _g, lst in category_lists(content)
        for m in lst
        if isinstance(m, dict)
        for _t, v in preview_refs(m)
        if isinstance(v, str)
    }


# authors / tags (picked from assets/data/constants.json)


def clean_authors(p):
    raw = list(p.get("authors") or [])
    if p.get("author"):  # legacy single string
        raw.append(p["author"])
    consts, _t = APP.load_consts()
    canon = {k.lower(): k for k in ((consts or {}).get("MOD_AUTHOR") or {})}
    out, seen = [], set()
    for a in raw:
        a = re.sub(r"\s+", " ", str(a)).strip()
        a = canon.get(a.lower(), a)
        if not a or a.lower() in seen:
            continue
        if len(a) > 80 or re.search(r"[\x00-\x1f]", a):
            raise ValueError(f"bad author name: {a[:30]}")
        seen.add(a.lower())
        out.append(a)
    return out


def clean_tags(raw):
    if not raw:
        return None
    if not isinstance(raw, dict):
        raise ValueError("tags must be an object")
    out = {}
    for k, v in raw.items():
        if not TAG_KEY_RE.match(str(k)):
            raise ValueError(f"bad tag name: {k}")
        if not isinstance(v, bool):
            raise ValueError(f"tag '{k}' must be true/false")
        out[str(k)] = v
    return out or None


def build_meta(p):
    authors = clean_authors(p)
    extra = p.get("links") or []
    if not isinstance(extra, list) or any(not isinstance(l, dict) for l in extra):
        raise ValueError("extra links must be a JSON list of objects")
    links = [{"type": "author", "url": a} for a in authors] + extra
    return authors, links, clean_tags(p.get("tags"))


def register_authors(names, urls):
    """add unknown authors to MOD_AUTHOR in constants.json -> (added, warning)"""
    names = [n for n in names if n]
    if not names:
        return [], None
    with APP.lock:
        consts, text = APP.load_consts()
        if consts is None:
            return (
                [],
                "constants.json not found: new authors were not added to MOD_AUTHOR.",
            )
        known = {k.lower() for k in (consts.get("MOD_AUTHOR") or {})}
        new, seen = [], set()
        for n in names:
            if n.lower() not in known and n.lower() not in seen:
                seen.add(n.lower())
                new.append(n)
        if not new:
            return [], None
        if APP.dump_consts(consts) != text:
            return [], (
                "constants.json has custom formatting, so it was not rewritten. "
                "Add to MOD_AUTHOR by hand: " + ", ".join(new)
            )
        ma = consts.setdefault("MOD_AUTHOR", {})
        for n in new:
            ma[n] = str((urls or {}).get(n, "") or "").strip()
        APP.save_consts(consts)
        return new, None


def log_authors(job, authors, urls):
    added, warn = register_authors(authors, urls)
    if added:
        job.log(
            "New author(s) added to MOD_AUTHOR in constants.json: " + ", ".join(added)
        )
    if warn:
        job.log("WARNING: " + warn)


def job_add(job, p):
    data, _ = APP.load()
    cat = p["category"]
    name = str(p["name"]).strip()
    if not name:
        raise ValueError("name is empty")
    content = (data.get("modsData") or {}).get(cat)
    if content is None:
        raise ValueError(
            f"category '{cat}' does not exist in mods.json (add it to constants.json / mods.json first)"
        )
    if name_taken(data, cat, name):
        raise ValueError("a mod with this name already exists in this category")
    zips = p.get("zips") or []
    if not zips:
        raise ValueError("add at least one zip")
    authors, links, tags = build_meta(p)
    base = mods_base(p.get("fileBase") or name)
    styled, plan = build_plan(
        cat,
        category_used_files(content),
        APP.manifest_index(),
        base,
        zips,
        category_used_previews(content),
    )

    placed = place_previews(job, cat, plan)
    try:
        upload_plan(job, cat, plan)
    except Exception:
        for nm in placed:
            delete_preview(cat, nm)
        raise

    entry = make_entry(name, styled, plan, tags, links)
    with APP.lock:
        data, _ = APP.load()
        if name_taken(data, cat, name):
            raise ValueError("a mod with this name appeared in the meantime")
        insert_entry(data, cat, p, entry)
        if p.get("recent", True):
            touch_recent(data, cat, name)
        APP.save(data)
    log_authors(job, authors, p.get("newAuthors"))
    job.log("")
    job.log("Added to mods.json (locally). Press 'Publish' to commit and push.")


def job_bulk_add(job, p):
    """many mods at once: shared category/group/authors/tags; each item = one mod (1 zip, or several styles)"""
    data, _ = APP.load()
    cat = p["category"]
    content = (data.get("modsData") or {}).get(cat)
    if content is None:
        raise ValueError(f"category '{cat}' does not exist in mods.json")
    items = p.get("items") or []
    if not items:
        raise ValueError("add at least one mod")
    authors, links, tags = build_meta(p)

    index = APP.manifest_index()
    used = category_used_files(content)
    used_prev = category_used_previews(content)
    seen_names, plan, errors = set(), [], []
    for n, it in enumerate(items, 1):
        name = str(it.get("name") or "").strip()
        label = f"#{n} {name or '(no name)'}"
        try:
            if not name:
                raise ValueError("name is empty")
            if name.lower() in seen_names:
                raise ValueError("duplicate name in this batch")
            if name_taken(data, cat, name):
                raise ValueError("a mod with this name already exists in this category")
            zips = it.get("styles") or [
                {
                    "uploadId": it["uploadId"],
                    "previewUploadId": it.get("previewUploadId"),
                }
            ]
            base = mods_base(it.get("fileBase") or name)
            styled, parts = build_plan(cat, used, index, base, zips, used_prev)
        except Exception as e:  # noqa: BLE001
            errors.append(f"{label}: {e}")
            continue
        it_authors, it_links, it_tags = authors, links, tags
        if "authors" in it or "tags" in it:
            it_authors, it_links, it_tags = build_meta(
                {
                    "authors": it["authors"] if "authors" in it else authors,
                    "links": p.get("links"),
                    "tags": it["tags"] if "tags" in it else p.get("tags"),
                }
            )
        seen_names.add(name.lower())
        used |= {
            fkey(x["file"]) for x in parts
        }  # later items must not reuse these file names
        used_prev |= {x["stem"].lower() for x in parts if x["preview"]}
        plan.append(
            {
                "name": name,
                "styled": styled,
                "parts": parts,
                "authors": it_authors,
                "links": it_links,
                "tags": it_tags,
            }
        )
    if errors:
        raise ValueError("nothing was uploaded, fix these first:\n" + "\n".join(errors))

    flat = [x for it in plan for x in it["parts"]]
    job.log(
        f"Bulk add: {len(plan)} mod(s), {len(flat)} file(s) to {cat}"
        + (f", authors: {', '.join(authors)}" if authors else "")
    )
    placed = place_previews(job, cat, flat)
    try:
        upload_plan(job, cat, flat)
    except Exception:
        for nm in placed:
            delete_preview(cat, nm)
        raise

    with APP.lock:
        data, _ = APP.load()
        for it in plan:
            if name_taken(data, cat, it["name"]):
                raise ValueError(f"a mod named '{it['name']}' appeared in the meantime")
        for it in plan:
            insert_entry(
                data,
                cat,
                p,
                make_entry(
                    it["name"], it["styled"], it["parts"], it["tags"], it["links"]
                ),
            )
            if p.get("recent", True):
                touch_recent(data, cat, it["name"])
        APP.save(data)
    all_authors = list(dict.fromkeys(a for it in plan for a in it["authors"]))
    log_authors(job, all_authors, p.get("newAuthors"))
    job.log("")
    job.log(
        f"Added {len(plan)} mod(s) to mods.json (locally). Press 'Publish' to commit and push."
    )


# bundle archives: ONE zip that contains the preview image(s) and the mod zip(s)

JUNK_FILES = {"thumbs.db", "desktop.ini", ".ds_store"}
GENERIC_STEMS = {
    "mod",
    "mods",
    "file",
    "files",
    "archive",
    "data",
    "download",
    "new",
    "untitled",
    "pak",
    "pak01",
    "vpk",
    "copy",
    "main",
    "release",
}
PALETTE = [
    "#8b5cf6",
    "#ef4444",
    "#3b82f6",
    "#22c55e",
    "#f59e0b",
    "#ec4899",
    "#14b8a6",
    "#a3a3a3",
]
MAX_BUNDLE_IMAGE = 40 * 1024 * 1024


def _zname(zi):
    """member name; repairs names written in cp866 / utf-8 without the utf-8 flag (common for RU archivers)"""
    n = zi.filename
    if zi.flag_bits & 0x800 or n.isascii():
        return n
    try:
        raw = n.encode("cp437")
    except UnicodeEncodeError:
        return n
    for enc in ("utf-8", "cp866"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            pass
    return n


def _norm(s):
    return re.sub(r"[^0-9a-zа-яё]+", "", s.lower())


def _pretty(stem):
    return re.sub(r"\s+", " ", re.sub(r"[_-]+", " ", stem)).strip()


def _natkey(s):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s)]


def _is_generic(stem):
    n = _norm(stem)
    return len(n) < 3 or n in GENERIC_STEMS


def _pick_image(imgs, stem, level):
    """level: strict = by name only; shared = by name, else the only image; any = also 'preview'-like name, else first"""
    if not imgs:
        return None
    ns = _norm(stem)
    for im in imgs:
        if _norm(Path(im["base"]).stem) == ns:
            return im
    cand = [im for im in imgs if len(ns) >= 3 and ns in _norm(Path(im["base"]).stem)]
    if len(cand) == 1:
        return cand[0]
    if level == "strict":
        return None
    if len(imgs) == 1:
        return imgs[0]
    if level == "shared":
        return None
    for im in imgs:
        if re.search(
            r"preview|cover|thumb|screen|main|image|превью|обложка", im["base"], re.I
        ):
            return im
    return sorted(imgs, key=lambda i: _natkey(i["base"]))[0]


def _labels(stems):
    """style labels from zip names: 'Mod Red', 'Mod Blue' -> 'Red', 'Blue'"""
    if len(stems) < 2:
        return [""] * len(stems)
    pre = os.path.commonprefix([s.lower() for s in stems])
    cut = max([pre.rfind(c) for c in " _-."] + [-1]) + 1
    labels = [_pretty(s[cut:]) or _pretty(s) for s in stems]
    if len({x.lower() for x in labels}) != len(labels):
        labels = [_pretty(s) for s in stems]
    return [l or f"Style {roman(i + 1)}" for i, l in enumerate(labels)]


def _read_json(zf, zi):
    if zi is None or zi.file_size > 1_000_000:
        return None
    try:
        d = json.loads(zf.read(zi).decode("utf-8-sig"))
        return d if isinstance(d, dict) else None
    except Exception:  # noqa: BLE001
        return None


def _premod_manifest(zf, zi):
    """mod.json written by the PreMod packer: name, file, preview, tags, links[type=author].name"""
    d = _read_json(zf, zi)
    if not d or not isinstance(d.get("name"), str) or not d["name"].strip():
        return None
    authors = []
    for l in d.get("links") or []:
        if isinstance(l, dict) and l.get("type") == "author":
            a = str(l.get("name") or "").strip()
            if not a:
                u = str(l.get("url") or "").strip()
                if u and "/" not in u and not re.match(r"^(https?:|www\.)", u):
                    a = u
            if a and a not in authors:
                authors.append(a)
    tags = d.get("tags") if isinstance(d.get("tags"), dict) else {}
    return {
        "name": d["name"].strip(),
        "file": str(d.get("file") or ""),
        "preview": str(d.get("preview") or ""),
        "authors": authors,
        "tags": {k: v for k, v in tags.items() if isinstance(v, bool)},
    }


def inspect_bundle(uid, mode="auto", force=False):
    """Look inside an uploaded archive. If it holds image(s) + nested mod zip(s), extract those into fresh
    uploads (so the normal add flow can use them by id) and return the detected mods.
    mode 'auto': root with several zips = several mods, a folder = one mod (several zips = styles)
    mode 'single': everything becomes ONE mod (several zips = styles)
    A PreMod package (mod.json + hash.json next to the zip) is read directly: name, author, tags, file, preview.
    Without force, an archive counts as a bundle when it has a nested zip AND (an image OR mod.json)."""
    src = APP.upload_path(uid)
    if not zipfile.is_zipfile(src):
        return {"bundle": False, "reason": "not a zip archive"}
    arch_stem = Path(src.name).stem
    warnings = []
    with zipfile.ZipFile(src) as zf:
        ents = []
        metas = {}
        for zi in zf.infolist():
            if zi.is_dir():
                continue
            parts = [x for x in _zname(zi).replace("\\", "/").split("/") if x]
            if not parts:
                continue
            base = parts[-1]
            if (
                "__MACOSX" in parts
                or base.startswith(".")
                or base.lower() in JUNK_FILES
            ):
                continue
            if base.lower() in ("mod.json", "hash.json"):
                metas.setdefault(base.lower(), zi)
                continue
            ext = Path(base).suffix.lower()
            kind = "zip" if ext == ".zip" else "img" if ext in IMG_TYPES else None
            if kind:
                ents.append(
                    {"zi": zi, "dir": tuple(parts[:-1]), "base": base, "kind": kind}
                )
        zips = [e for e in ents if e["kind"] == "zip"]
        imgs = [e for e in ents if e["kind"] == "img"]
        pm = _premod_manifest(zf, metas.get("mod.json"))
        hashes = _read_json(zf, metas.get("hash.json")) or {}
        if not zips:
            return {"bundle": False, "reason": "no mod .zip found inside this archive"}
        if not (imgs or pm or force):
            return {
                "bundle": False,
                "reason": "the nested zip has no preview image or mod.json next to it",
            }

        wrapper = tuple(os.path.commonprefix([e["dir"] for e in ents]))
        for e in ents:
            e["dir"] = e["dir"][len(wrapper) :]
        root_name = wrapper[-1] if wrapper else arch_stem

        def mod_name(stem_or_dir, zip_stem=None):
            if zip_stem and not _is_generic(zip_stem):
                return _pretty(zip_stem)
            return _pretty(stem_or_dir)

        def zstem(e):
            return Path(e["base"]).stem

        def plan_auto():
            mods = []
            groups = {}
            for e in ents:
                groups.setdefault(e["dir"], {"zips": [], "imgs": []})[
                    "zips" if e["kind"] == "zip" else "imgs"
                ].append(e)
            for d, g in groups.items():
                gz = sorted(g["zips"], key=lambda e: _natkey(e["base"]))
                if not gz:
                    if g["imgs"]:
                        warnings.append(
                            f"images without a zip were ignored: {'/'.join(d) or '(root)'}"
                        )
                    continue
                if len(gz) == 1:
                    z = gz[0]
                    name = (
                        mod_name(d[-1] if d else root_name, zstem(z))
                        if not d
                        else _pretty(d[-1])
                    )
                    mods.append(
                        {
                            "name": name,
                            "pairs": [(z, _pick_image(g["imgs"], zstem(z), "any"))],
                        }
                    )
                elif not d:
                    left = list(g["imgs"])
                    for z in gz:
                        im = _pick_image(left, zstem(z), "strict")
                        if im:
                            left.remove(im)
                        else:
                            warnings.append(
                                f"no preview matched by name for {z['base']}"
                            )
                        mods.append({"name": _pretty(zstem(z)), "pairs": [(z, im)]})
                else:
                    mods.append(
                        {
                            "name": _pretty(d[-1]),
                            "pairs": [
                                (z, _pick_image(g["imgs"], zstem(z), "shared"))
                                for z in gz
                            ],
                        }
                    )
            return mods

        def plan_single():
            gz = sorted(zips, key=lambda e: _natkey(e["base"]))
            if len(gz) == 1:
                z = gz[0]
                return [
                    {
                        "name": mod_name(root_name, zstem(z)),
                        "pairs": [(z, _pick_image(imgs, zstem(z), "any"))],
                    }
                ]
            return [
                {
                    "name": _pretty(root_name),
                    "pairs": [(z, _pick_image(imgs, zstem(z), "shared")) for z in gz],
                }
            ]

        auto = plan_auto()
        chosen = plan_single() if mode == "single" else auto
        if pm:  # PreMod package: the manifest says exactly which zip and image to use
            z = next(
                (e for e in zips if e["base"].lower() == pm["file"].lower()), None
            ) or (zips[0] if len(zips) == 1 else None)
            if z:
                im = next(
                    (
                        e
                        for e in imgs
                        if pm["preview"] and e["base"].lower() == pm["preview"].lower()
                    ),
                    None,
                ) or _pick_image(imgs, zstem(z), "any")
                auto = chosen = [{"name": pm["name"], "pairs": [(z, im)], "pm": pm}]
            else:
                pm = None

        cache = {}

        def extract(e):
            key = e["zi"].filename
            if key in cache:
                return cache[key]
            if e["kind"] == "img" and e["zi"].file_size > MAX_BUNDLE_IMAGE:
                warnings.append(f"image too large, skipped: {e['base']}")
                cache[key] = (None, e["base"])
                return cache[key]
            d = uuid.uuid4().hex
            dd = APP.work / "uploads" / d
            dd.mkdir(parents=True)
            fname = re.sub(r'[\\/:*?"<>|\x00-\x1f]', "_", e["base"])
            try:
                with zf.open(e["zi"]) as s, open(dd / fname, "wb") as t:
                    shutil.copyfileobj(s, t, 1 << 20)
            except RuntimeError as ex:  # encrypted member
                shutil.rmtree(dd, ignore_errors=True)
                raise ValueError(
                    f"cannot read {e['base']} (password protected?): {ex}"
                ) from None
            cache[key] = (d, fname)
            return cache[key]

        out = []
        for m in chosen:
            stems = [zstem(z) for z, _im in m["pairs"]]
            labels = _labels(stems)
            styles = []
            for i, (z, im) in enumerate(m["pairs"]):
                zid, zname = extract(z)
                pid, pname = extract(im) if im else (None, None)
                styles.append(
                    {
                        "label": labels[i],
                        "color": PALETTE[i % len(PALETTE)],
                        "uploadId": zid,
                        "zipName": zname,
                        "previewUploadId": pid,
                        "previewName": pname if pid else None,
                    }
                )
            if len(styles) == 1:
                base = slug(stems[0]) if not _is_generic(stems[0]) else slug(m["name"])
            else:
                base = slug(m["name"])
            mp = m.get("pm") or {}
            if mp and styles[0]["uploadId"] and hashes.get("vpk_zip_hash"):
                if (
                    sha256_file(APP.upload_path(styles[0]["uploadId"])).lower()
                    != str(hashes["vpk_zip_hash"]).lower()
                ):
                    warnings.append(
                        "the mod zip does not match hash.json (damaged archive?)"
                    )
            out.append(
                {
                    "name": m["name"],
                    "fileBase": base,
                    "styled": len(styles) > 1,
                    "styles": styles,
                    "authors": mp.get("authors") or [],
                    "tags": mp.get("tags") or {},
                    "premod": bool(mp),
                }
            )
    return {
        "bundle": True,
        "mods": out,
        "autoCount": len(auto),
        "warnings": warnings,
        "archive": src.name,
    }


def api_bundle_inspect(p):
    return inspect_bundle(p["uploadId"], p.get("mode") or "auto", bool(p.get("force")))


def api_set_meta(p):
    """replace the author links and the tags of one mod (picked values, no JSON editing)"""
    cat, name = p["category"], p["name"]
    authors = clean_authors(p)
    tags = clean_tags(p.get("tags"))
    with APP.lock:
        data, _ = APP.load()
        found = find_mod(data, cat, name)
        if not found:
            raise ValueError("mod not found")
        _g, lst, i = found
        entry = lst[i]
        old = entry.get("links") if isinstance(entry.get("links"), list) else []
        pos = next(
            (
                k
                for k, l in enumerate(old)
                if isinstance(l, dict) and l.get("type") == "author"
            ),
            0,
        )
        others = [
            l for l in old if not (isinstance(l, dict) and l.get("type") == "author")
        ]
        links = (
            others[:pos]
            + [{"type": "author", "url": a} for a in authors]
            + others[pos:]
        )

        def put(e, key, value):  # keep the usual order: ..., tags, links, meta
            if value in (None, [], {}):
                e.pop(key, None)
                return e
            if key in e:
                e[key] = value
                return e
            out = {}
            for k, v in e.items():
                if k == "meta" and key not in out:
                    out[key] = value
                out[k] = v
            out.setdefault(key, value)
            return out

        entry = put(entry, "tags", tags)
        entry = put(entry, "links", links)
        lst[i] = entry
        APP.save(data)
    added, warn = register_authors(authors, p.get("newAuthors"))
    return {"ok": True, "added": added, "warn": warn}


def job_add_styles(job, p):
    """add one or more styles to an existing mod (a single-file mod is converted to a styled one)"""
    cat, name = p["category"], p["name"]
    new = p.get("styles") or []
    if not new:
        raise ValueError("add at least one style")
    data, _ = APP.load()
    found = find_mod(data, cat, name)
    if not found:
        raise ValueError("mod not found")
    entry = found[1][found[2]]
    existing = [s for s in (entry.get("styles") or []) if isinstance(s, dict)]
    if not existing and not simple_name(entry.get("file")):
        raise ValueError(
            "this mod's main file is a URL or nested path; edit the JSON by hand to add styles"
        )
    content = data["modsData"][cat]
    used = category_used_files(content)
    index = APP.manifest_index()
    base = mods_base(p.get("fileBase") or name)
    plan, taken = [], set()
    for i, z in enumerate(new):
        label = (
            str(z.get("label") or "").strip()
            or f"Style {roman(len(existing) + i + (2 if not existing else 1))}"
        )
        stem = mods_base(f"{base} {label}")
        fname = f"{stem}.zip"
        if fkey(fname) in taken:
            raise ValueError(
                f"two styles produce the same file name: {fname} (use different labels)"
            )
        taken.add(fkey(fname))
        zp = APP.upload_path(z["uploadId"])
        if not zipfile.is_zipfile(zp):
            raise ValueError(f"not a valid zip: {zp.name}")
        reuse = check_file_name(cat, fname, zp, used, index)
        pv = APP.upload_path(z["previewUploadId"]) if z.get("previewUploadId") else None
        plan.append(
            {
                "file": fname,
                "zip": zp,
                "preview": pv,
                "label": label,
                "color": z.get("color") or "#888888",
                "stem": stem,
                "reuse": reuse,
            }
        )
    placed = place_previews(job, cat, plan)
    try:
        upload_plan(job, cat, plan)
    except Exception:
        for nm in placed:
            delete_preview(cat, nm)
        raise

    with APP.lock:
        data, _ = APP.load()
        found = find_mod(data, cat, name)
        if not found:
            raise ValueError("mod disappeared in the meantime")
        entry = found[1][found[2]]
        if not isinstance(entry.get("styles"), list) or not entry["styles"]:
            # single-file mod -> styled: the current file/preview become style 1
            first = {
                "label": str(p.get("firstLabel") or "").strip() or "Style I",
                "color": p.get("firstColor") or "#888888",
            }
            for k in ("preview", "file", "fileWin", "fileLinux"):
                if k in entry:
                    first[k] = entry.pop(k)
            entry["styles"] = [first]
            job.log(
                f"Converted '{name}' to a styled mod (existing file is now '{first['label']}')."
            )
        for x in plan:
            st = {"label": x["label"], "color": x["color"]}
            if x["previewName"]:
                st["preview"] = x["previewName"]
            st["file"] = x["file"]
            entry["styles"].append(st)
        if p.get("markUpdated", True):
            meta = entry.get("meta") if isinstance(entry.get("meta"), dict) else {}
            meta["date"] = now_ts()
            meta["commit-sha"] = ""
            entry["meta"] = meta
            touch_recent(data, cat, name)
        APP.save(data)
    job.log("")
    job.log(f"Added {len(plan)} style(s). Press 'Publish' to commit and push.")


def job_replace_file(job, p):
    cat, name, target = p["category"], p["name"], p["target"]
    data, _ = APP.load()
    found = find_mod(data, cat, name)
    if not found:
        raise ValueError("mod not found")
    entry = found[1][found[2]]
    existing = path_get(entry, target)
    if not simple_name(existing):
        raise ValueError(
            "this reference is a URL or a nested path; replace such files with add_mod.py / migrate_to_releases.py"
        )
    zp = APP.upload_path(p["uploadId"])
    if not zipfile.is_zipfile(zp):
        raise ValueError("the uploaded file is not a valid zip")
    exists = APP.in_manifest(cat, existing)
    job.log(
        ("Replacing" if exists else "Uploading (not in the manifest yet)")
        + f": {cat}/{existing}"
    )
    stage_and_upload(job, cat, [(existing, zp)], update=exists)
    if p.get("markUpdated", True):
        with APP.lock:
            data, _ = APP.load()
            found = find_mod(data, cat, name)
            entry = found[1][found[2]]
            meta = entry.get("meta") if isinstance(entry.get("meta"), dict) else {}
            meta["date"] = now_ts()
            meta["commit-sha"] = ""
            entry["meta"] = meta
            touch_recent(data, cat, name)
            APP.save(data)
        job.log(
            "meta.date updated, mod moved to 'recently added' (this makes the Discord notification say 'Updated')."
        )
    job.log("")
    job.log("Done. Press 'Publish' to push mods.json (that starts the Pipeline).")


# terrains: rebuild the zips from the game's custom map vpks (build_terrains.py) and upload them all at once


# custom map vpk (in the game's maps folder) -> archive name (must equal the 'file' of the mod in mods.json)
TERRAIN_VPK_TO_ZIP = {
    "dota_autumn.vpk": "Autumn.zip",
    "dota_cavern.vpk": "TI8 Emerald Abyss.zip",
    "dota_coloseum.vpk": "TI6 Immortal Gardens.zip",
    "dota_crownfall.vpk": "Crownfall.zip",
    "dota_desert.vpk": "TI5 Desert Terrain.zip",
    "dota_journey.vpk": "The Kings New Journey.zip",
    "dota_jungle.vpk": "TI9 Overgrown Empire.zip",
    "dota_reef.vpk": "TI7 Reefs Edge.zip",
    "dota_spring.vpk": "Spring.zip",
    "dota_summer.vpk": "Summer.zip",
    "dota_ti10.vpk": "TI10 Sanctum of the Divine.zip",
    "dota_winter.vpk": "Winter.zip",
    "dota_carnival.vpk": "Carnival.zip",
}


def terrain_map():
    return dict(TERRAIN_VPK_TO_ZIP)


def venv_python():
    d = APP.work / "venv"
    return d / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


_VPK_OK = False


def venv_has_vpk():
    global _VPK_OK
    if _VPK_OK:
        return True
    py = venv_python()
    if not py.exists():
        return False
    try:
        _VPK_OK = (
            subprocess.run(
                [str(py), "-c", "import vpk"], capture_output=True
            ).returncode
            == 0
        )
        return _VPK_OK
    except OSError:
        return False


def ensure_vpk_venv(job):
    if not venv_has_vpk():
        d = APP.work / "venv"
        if d.exists() and not venv_python().exists():
            shutil.rmtree(d, ignore_errors=True)  # broken venv
        if not venv_python().exists():
            job.log("Creating a Python venv for the terrain tool (first run only)...")
            run_cmd(job, [sys.executable, "-m", "venv", d])
        job.log("Installing the 'vpk' package into it...")
        run_cmd(
            job,
            [
                venv_python(),
                "-m",
                "pip",
                "install",
                "--disable-pip-version-check",
                "vpk",
            ],
        )
        if not venv_has_vpk():
            raise RuntimeError(
                "the 'vpk' package could not be imported after installing it"
            )


def ensure_terrain_env(job):
    """own venv with the 'vpk' package (system pip is blocked on Arch: PEP 668) + the build script, Guide.txt, mapping"""
    ensure_vpk_venv(job)
    tool = APP.work / "terrains-tool"
    tool.mkdir(parents=True, exist_ok=True)
    (tool / "build_terrains.py").write_text(TERRAIN_SCRIPT, encoding="utf-8")
    (tool / "Guide.txt").write_text(TERRAIN_GUIDE, encoding="utf-8")
    (tool / "map.json").write_text(json.dumps(TERRAIN_VPK_TO_ZIP), encoding="utf-8")
    return tool


def find_terrain_mod(data, zip_name):
    """-> (mod entry, file name written in mods.json) of the terrain that uses this zip"""
    key = fkey(zip_name)
    for _g, lst in category_lists((data.get("modsData") or {}).get("terrains")):
        for m in lst:
            if isinstance(m, dict):
                for _t, v in file_refs(m):
                    if isinstance(v, str) and fkey(v) == key:
                        return m, v
    return None, None


def terrains_state(data):
    items = []
    for vpk_name, zip_name in terrain_map().items():
        m, ref = find_terrain_mod(data, zip_name)
        items.append(
            {
                "vpk": vpk_name,
                "zip": zip_name,
                "mod": m.get("name") if m else None,
                "vpkExists": (APP.dota_maps / vpk_name).exists(),
                "inManifest": bool(ref and APP.in_manifest("terrains", ref)),
            }
        )
    return {
        "mapsDir": str(APP.dota_maps),
        "baseOk": (APP.dota_maps / "dota.vpk").exists(),
        "venvReady": venv_has_vpk(),
        "items": items,
    }


def job_update_terrains(job, p):
    if not APP.terrain_busy.acquire(blocking=False):
        raise RuntimeError("a terrain update is already running")
    try:
        _update_terrains(job, p)
    finally:
        APP.terrain_busy.release()


def _update_terrains(job, p):
    known = set(terrain_map().values())
    only = [z for z in dict.fromkeys(p.get("only") or []) if z in known]
    if not only:
        raise ValueError("select at least one terrain")
    data, _ = APP.load()
    todo = {}
    for z in only:
        m, ref = find_terrain_mod(data, z)
        if not m:
            raise ValueError(
                f"{z}: no mod in the 'terrains' category uses this file (add the terrain once with 'Add mod')"
            )
        todo[z] = (m.get("name"), ref)

    tool = ensure_terrain_env(job)
    out = Path(tempfile.mkdtemp(prefix="terrains-out-", dir=APP.work))
    work = Path(tempfile.mkdtemp(prefix="terrains-work-", dir=APP.work))
    try:
        job.log(f"Building {len(todo)} terrain(s) from {APP.dota_maps}")
        run_cmd(
            job,
            [
                venv_python(),
                tool / "build_terrains.py",
                "--maps-dir",
                APP.dota_maps,
                "--output-dir",
                out,
                "--work-dir",
                work,
                "--guide",
                tool / "Guide.txt",
                "--map-file",
                tool / "map.json",
                "--only",
                *todo,
            ],
            check=False,  # exit code 2 = some terrains were not built; the rest is still uploaded
        )
        built = [z for z in todo if (out / z).is_file()]
        failed = [z for z in todo if z not in built]
        if not built:
            raise RuntimeError(
                "no terrain was built, nothing to upload (see the log above)"
            )

        upd, new = [], []
        for z in built:
            ref = todo[z][1]
            (upd if APP.in_manifest("terrains", ref) else new).append((ref, out / z))
        job.log("")
        job.log(
            f"Uploading {len(built)} archive(s): {len(upd)} to update, {len(new)} new"
        )
        if upd:
            stage_and_upload(job, "terrains", upd, update=True)
        if new:
            stage_and_upload(job, "terrains", new, update=False)

        if p.get("markUpdated", True):
            with APP.lock:
                data, _ = APP.load()
                for z in built:
                    m, _ref = find_terrain_mod(data, z)
                    if not m:
                        continue
                    meta = m.get("meta") if isinstance(m.get("meta"), dict) else {}
                    meta["date"] = now_ts()
                    meta["commit-sha"] = ""
                    m["meta"] = meta
                    touch_recent(data, "terrains", m["name"])
                APP.save(data)
            job.log(
                "meta.date updated, terrains moved to 'recently added' (Discord says 'Updated')."
            )
        job.log("")
        job.log(
            f"Uploaded {len(built)} terrain(s). Press 'Publish' to push mods.json (that starts the Pipeline)."
        )
        if failed:
            raise RuntimeError("not built (skipped): " + ", ".join(failed))
    finally:
        shutil.rmtree(out, ignore_errors=True)
        shutil.rmtree(work, ignore_errors=True)


def bg_targets(data):
    out = []
    seen = set()
    for _g, lst in category_lists((data.get("modsData") or {}).get("backgrounds")):
        for m in lst:
            if not isinstance(m, dict):
                continue
            tags = m.get("tags") if isinstance(m.get("tags"), dict) else {}
            if not (tags.get("image") or tags.get("video")):
                continue
            for _t, v in file_refs(m):
                if not simple_name(v) or fkey(v) in seen:
                    continue
                seen.add(fkey(v))
                out.append((m.get("name"), v))
    return out


def find_bg_mod(data, zip_name):
    key = fkey(zip_name)
    for _g, lst in category_lists((data.get("modsData") or {}).get("backgrounds")):
        for m in lst:
            if isinstance(m, dict):
                for _t, v in file_refs(m):
                    if isinstance(v, str) and fkey(v) == key:
                        return m
    return None


def backgrounds_state(data):
    targets = bg_targets(data)
    pano = APP.panorama_dir
    pano_files = (
        sum(1 for f in pano.rglob("*") if f.is_file()) if pano.is_dir() else 0
    )
    temp_zips = len(list(APP.temp_dir.glob("*.zip"))) if APP.temp_dir.is_dir() else 0
    return {
        "count": len(targets),
        "inReleases": sum(1 for _n, ref in targets if APP.in_manifest("backgrounds", ref)),
        "panoramaDir": str(pano),
        "panoramaFiles": pano_files,
        "tempDir": str(APP.temp_dir),
        "tempZips": temp_zips,
        "venvReady": venv_has_vpk(),
    }


def bg_release_listing():
    r = subprocess.run(
        [
            "gh",
            "api",
            "--paginate",
            f"repos/{APP.repo}/releases?per_page=100",
            "--jq",
            ".[] | .tag_name as $t | .assets[] | [$t, .name, .browser_download_url] | @tsv",
        ],
        cwd=str(APP.root),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if r.returncode != 0:
        raise RuntimeError("gh api failed: " + (r.stderr.strip() or "no output"))
    listing = {}
    for line in r.stdout.splitlines():
        parts = line.split("\t")
        if len(parts) == 3:
            listing.setdefault(parts[1].lower(), []).append((parts[0], parts[2]))
    return listing


def bg_source(entry, ref, listing_fn):
    for k in ("url", "downloadUrl", "download_url"):
        v = entry.get(k)
        if isinstance(v, str) and v.startswith(("http://", "https://")):
            return v
    asset = str(entry.get("asset") or asset_name(ref))
    tag = entry.get("tag") or entry.get("release")
    if isinstance(tag, str) and tag:
        return f"https://github.com/{APP.repo}/releases/download/{quote(tag)}/{quote(asset)}"
    cands = listing_fn().get(asset.lower()) or []
    if not cands:
        return None
    return next((u for t, u in cands if "background" in t.lower()), cands[0][1])


def bg_download(url, dest):
    req = urllib.request.Request(url, headers={"User-Agent": "d2pfx-admin"})
    last = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r, open(dest, "wb") as f:
                shutil.copyfileobj(r, f, 1 << 20)
            if not zipfile.is_zipfile(dest):
                raise ValueError("not a zip file")
            return
        except Exception as e:  # noqa: BLE001
            last = e
            dest.unlink(missing_ok=True)
            time.sleep(1 + attempt)
    raise RuntimeError(str(last))


def ensure_bg_tool(job):
    ensure_vpk_venv(job)
    tool = APP.work / "backgrounds-tool"
    tool.mkdir(parents=True, exist_ok=True)
    (tool / "build_backgrounds.py").write_text(BG_SCRIPT, encoding="utf-8")
    return tool


def job_build_backgrounds(job, p):
    if not APP.bg_busy.acquire(blocking=False):
        raise RuntimeError("a backgrounds update is already running")
    try:
        _build_backgrounds(job, p)
    finally:
        APP.bg_busy.release()


def _build_backgrounds(job, p):
    data, _ = APP.load()
    targets = bg_targets(data)
    if not targets:
        raise ValueError("no backgrounds with the image or video tag in mods.json")
    APP.panorama_dir.mkdir(parents=True, exist_ok=True)
    if not any(f.is_file() for f in APP.panorama_dir.rglob("*")):
        raise ValueError(f"the panorama folder is empty: {APP.panorama_dir}")

    tool = ensure_bg_tool(job)
    idx = APP.manifest_index()
    cache = {}

    def listing():
        if "v" not in cache:
            job.log("Reading the release asset list via gh...")
            cache["v"] = bg_release_listing()
        return cache["v"]

    plan, missing = [], []
    for _name, ref in targets:
        ent = idx.get(f"backgrounds/{ref}".lower()) or idx.get(
            f"backgrounds/{asset_name(ref)}".lower()
        )
        url = bg_source(ent, ref, listing) if ent else None
        if url:
            plan.append((ref, url))
        else:
            missing.append(ref)
    for ref in missing:
        job.log(f"not found in releases, skipped: {ref}")
    if not plan:
        raise RuntimeError("nothing to download")

    dl = Path(tempfile.mkdtemp(prefix="bg-dl-", dir=APP.work))
    work = Path(tempfile.mkdtemp(prefix="bg-work-", dir=APP.work))
    try:
        job.log(f"Downloading {len(plan)} archive(s)...")
        failed = []

        def fetch(item):
            ref, url = item
            try:
                bg_download(url, dl / ref)
                return ref, None
            except Exception as e:  # noqa: BLE001
                return ref, str(e)

        with ThreadPoolExecutor(max_workers=6) as ex:
            for n, (ref, err) in enumerate(ex.map(fetch, plan), 1):
                if err:
                    failed.append(ref)
                    job.log(f"  FAILED {ref}: {err}")
                elif n % 10 == 0 or n == len(plan):
                    job.log(f"  {n}/{len(plan)}")

        APP.temp_dir.mkdir(parents=True, exist_ok=True)
        for old in APP.temp_dir.glob("*.zip"):
            old.unlink()
        job.log("")
        job.log(f"Rebuilding archives into {APP.temp_dir}")
        run_cmd(
            job,
            [
                venv_python(),
                tool / "build_backgrounds.py",
                "--zip-dir",
                dl,
                "--out-dir",
                APP.temp_dir,
                "--work-dir",
                work,
                "--panorama-dir",
                APP.panorama_dir,
            ],
            check=False,
        )
        built = sorted(f.name for f in APP.temp_dir.glob("*.zip"))
        if not built:
            raise RuntimeError("no archive was built (see the log above)")
        job.log("")
        if failed:
            job.log(f"WARNING: {len(failed)} archive(s) were not downloaded: " + ", ".join(failed))
        job.log(f"Ready: {len(built)} archive(s) in {APP.temp_dir}")
        job.log("Check them by hand, delete the ones you do not want, then confirm the upload.")
    finally:
        shutil.rmtree(dl, ignore_errors=True)
        shutil.rmtree(work, ignore_errors=True)


def job_upload_backgrounds(job, p):
    if not APP.bg_busy.acquire(blocking=False):
        raise RuntimeError("a backgrounds update is already running")
    try:
        _upload_backgrounds(job, p)
    finally:
        APP.bg_busy.release()


def _upload_backgrounds(job, p):
    zips = sorted(APP.temp_dir.glob("*.zip")) if APP.temp_dir.is_dir() else []
    if not zips:
        raise ValueError(f"no archives in {APP.temp_dir}")
    data, _ = APP.load()
    known = {fkey(ref): ref for _n, ref in bg_targets(data)}
    upd = []
    for z in zips:
        ref = known.get(fkey(z.name))
        if not ref:
            job.log(f"skipped (not a tagged background in mods.json): {z.name}")
        elif not APP.in_manifest("backgrounds", ref):
            job.log(f"skipped (not in releases yet): {z.name}")
        else:
            upd.append((ref, z))
    if not upd:
        raise RuntimeError("nothing to upload")
    job.log(f"Uploading {len(upd)} archive(s) to the releases repo...")
    stage_and_upload(job, "backgrounds", upd, update=True)

    if p.get("markUpdated", True):
        with APP.lock:
            data, _ = APP.load()
            for ref, _z in upd:
                m = find_bg_mod(data, ref)
                if not m:
                    continue
                meta = m.get("meta") if isinstance(m.get("meta"), dict) else {}
                meta["date"] = now_ts()
                meta["commit-sha"] = ""
                m["meta"] = meta
                touch_recent(data, "backgrounds", m["name"])
            APP.save(data)
        job.log("meta.date updated, backgrounds moved to 'recently added'.")
    job.log("")
    job.log(
        f"Uploaded {len(upd)} background(s). Press 'Publish' to push mods.json (that starts the Pipeline)."
    )


def job_validate(job, _p):
    run_cmd(
        job,
        [sys.executable, VALIDATE],
        env_extra={"MODS_STORAGE": "releases"},
        check=False,
    )


def job_sync(job, _p):
    run_cmd(job, ["git", "pull", "--ff-only"])
    if (APP.releases / ".git").exists():
        run_cmd(job, ["git", "-C", APP.releases, "pull", "--ff-only"])


def job_pipeline(job, _p):
    if APP.dry:
        job.log("[dry-run] would run: gh workflow run pipeline.yml")
        return
    run_cmd(job, ["gh", "workflow", "run", "pipeline.yml"])
    job.log("Pipeline started. Check the Actions tab of the website repo.")


def job_publish(job, p):
    try:
        mf = APP.releases / "manifest.json"
        data, _ = APP.load()
        bad, _skipped = plan_manifest_name_fixes(
            data, json.loads(mf.read_text(encoding="utf-8"))
        )
        if bad:
            job.log(
                f"WARNING: {len(bad)} manifest entr{'y has' if len(bad) == 1 else 'ies have'} dotted names "
                "(the manager gets 404 for them). Fix: python admin.py --fix-manifest --apply"
            )
    except Exception:  # noqa: BLE001
        pass
    msg = (p.get("message") or "chore: update mods via admin").strip()
    st = APP.get_state()
    pending = list(st.get("pending_remove") or [])
    run_pipeline = bool(p.get("runPipeline"))

    for path in ("assets/data", "assets/previews"):
        if (APP.root / path).exists():
            run_cmd(
                job, ["git", "add", "-A", "--", path], check=False
            )  # a folder without files is not an error
    if p.get("includeOther", True) and other_changes():
        job.log("Including other changed files of the repo:")
        for l in other_changes()[:12]:
            job.log("  " + l)
        run_cmd(
            job, ["git", "add", "-u"], check=False
        )  # tracked files only: edits and deletions
    rc, _, _ = git_out("diff", "--cached", "--quiet")
    changed = rc != 0
    if changed:
        if APP.dry:
            job.log("[dry-run] would commit and push: " + msg)
            run_cmd(job, ["git", "diff", "--cached", "--stat"], check=False)
            run_cmd(job, ["git", "reset", "-q"], check=False)
        else:
            run_cmd(job, ["git", "commit", "-m", msg])
            # Other tracked files (outside assets/data and assets/previews) may have local edits; plain
            # "git pull --rebase" refuses to run then. --autostash parks them and puts them back afterwards.
            _rc, dirty, _e = git_out("status", "--porcelain", "--untracked-files=no")
            if dirty.strip():
                lines = dirty.splitlines()
                job.log(
                    f"Note: {len(lines)} other file(s) have uncommitted changes. They are stashed during the pull and restored after:"
                )
                for l in lines[:8]:
                    job.log("  " + l)
                if len(lines) > 8:
                    job.log(f"  ... and {len(lines) - 8} more")
            rc = run_cmd(job, ["git", "pull", "--rebase", "--autostash"], check=False)
            if rc != 0:
                _r, gp, _e2 = git_out("rev-parse", "--git-path", "rebase-merge")
                _r, ga, _e3 = git_out("rev-parse", "--git-path", "rebase-apply")
                if any(x and (APP.root / x).exists() for x in (gp, ga)):
                    run_cmd(job, ["git", "rebase", "--abort"], check=False)
                    raise RuntimeError(
                        "git pull --rebase hit a conflict and was aborted. Your commit is kept locally and nothing "
                        "was pushed: resolve it manually (git pull --rebase), then press Publish again."
                    )
                raise RuntimeError(
                    "git pull --rebase failed (see the log above). Your commit is kept locally and nothing was "
                    "pushed: fix the problem, then press Publish again."
                )
            run_cmd(job, ["git", "push"])
            job.log("Website repo pushed.")
    else:
        job.log("No local changes to commit in the website repo.")

    if pending:
        job.log("")
        job.log(f"Removing {len(pending)} file(s) from the releases repo...")
        if APP.dry:
            for k in pending:
                job.log(f"[dry-run] would remove {k}")
        else:
            rel = APP.releases
            run_cmd(job, ["git", "-C", rel, "pull", "--ff-only"])
            cmd = [
                sys.executable,
                MIGRATE,
                "--manifest",
                rel / "manifest.json",
                "--repo",
                APP.repo,
                "--sleep",
                "0.5",
            ]
            for k in pending:
                cmd += ["--remove", k]
            run_cmd(job, cmd)
            run_cmd(job, ["git", "-C", rel, "add", "manifest.json"])
            rc, _, _ = git_out("diff", "--cached", "--quiet", cwd=rel)
            if rc != 0:
                run_cmd(
                    job,
                    [
                        "git",
                        "-C",
                        rel,
                        "commit",
                        "-m",
                        f"chore: remove {len(pending)} mod file(s) via admin",
                    ],
                )
                run_cmd(job, ["git", "-C", rel, "push"])
            APP.set_state({**st, "pending_remove": []})
            run_pipeline = True  # hashes / Hugging Face must see the new manifest
        job.log("Releases repo updated.")

    recats = list(APP.get_state().get("pending_recat") or [])
    if recats:
        job.log("")
        job.log(
            f"Moving {len(recats)} file(s) to another category in the releases repo..."
        )
        if APP.dry:
            for r in recats:
                job.log(
                    f"[dry-run] would move {r['category']}/{r['name']} -> {r['newCategory']}"
                )
        else:
            applied = apply_manifest_recats(job, recats)
            done = {(r["category"], r["name"]) for r in applied}
            st2 = APP.get_state()
            pr = []
            for r in (
                st2.get("pending_rename") or []
            ):  # renames queued for moved files now live in the new category
                mv = next(
                    (
                        x
                        for x in applied
                        if x["category"] == r.get("category")
                        and x["name"] == r.get("old")
                    ),
                    None,
                )
                pr.append({**r, "category": mv["newCategory"]} if mv else r)
            APP.set_state(
                {
                    **st2,
                    "pending_rename": pr,
                    "pending_recat": [
                        r for r in recats if (r["category"], r["name"]) not in done
                    ],
                }
            )
            if applied:
                run_pipeline = True
        job.log("Releases repo updated.")

    renames = list(APP.get_state().get("pending_rename") or [])
    if renames:
        job.log("")
        job.log(f"Renaming {len(renames)} file(s) in the releases repo...")
        if APP.dry:
            for r in renames:
                job.log(
                    f"[dry-run] would rename {r['category']}/{r['old']} -> {r['new']}"
                )
        else:
            apply_manifest_renames(job, renames)
            APP.set_state({**APP.get_state(), "pending_rename": []})
            run_pipeline = True  # the manifest changed
        job.log("Releases repo updated.")

    if run_pipeline:
        job.log("")
        job_pipeline(job, {})
    job.log("")
    job.log("Finished.")


# API


def api_state(_q):
    data, text = APP.load()
    cats, mods = [], []
    observed = {}  # category -> {tag key: seen as false}
    for cat, content in (data.get("modsData") or {}).items():
        grouped = isinstance(content, dict) and isinstance(content.get("groups"), list)
        groups = (
            [
                {"id": g.get("id"), "name": g.get("name")}
                for g in content["groups"]
                if isinstance(g, dict)
            ]
            if grouped
            else []
        )
        cats.append({"id": cat, "grouped": grouped, "groups": groups})
        for g, lst in category_lists(content):
            for m in lst:
                if not isinstance(m, dict):
                    continue
                for tk, tv in (
                    (m.get("tags") or {}).items()
                    if isinstance(m.get("tags"), dict)
                    else []
                ):
                    o = observed.setdefault(cat, {})
                    o[tk] = o.get(tk, False) or tv is False
                refs = file_refs(m)
                mods.append(
                    {
                        "category": cat,
                        "group": g.get("name") if g else None,
                        "name": m.get("name"),
                        "file": refs[0][1] if refs else "",
                        "files": len(refs),
                        "authors": entry_authors(m),
                        "styles": len(m.get("styles") or []),
                        "preview": next(
                            (
                                v
                                for _t, v in preview_refs(m)
                                if ".." not in v
                                and not v.startswith(("http://", "https://"))
                            ),
                            "",
                        ),
                        "date": (m.get("meta") or {}).get("date")
                        if isinstance(m.get("meta"), dict)
                        else None,
                    }
                )
    consts, _ct = APP.load_consts()
    consts = consts or {}
    authors = sorted(
        ({"name": k, "url": v} for k, v in (consts.get("MOD_AUTHOR") or {}).items()),
        key=lambda a: a["name"].lower(),
    )
    cfg = consts.get("TAG_CONFIGS") or {}
    tag_opts = {}
    for c in cats:
        cid = c["id"]
        cmap = (cfg.get(cid) or {}).get("map") or {}
        seen = observed.get(cid, {})
        opts = [
            {"key": k, "label": str(v), "off": bool(seen.get(k))}
            for k, v in cmap.items()
        ]
        have = {o["key"] for o in opts}
        for k in sorted(seen):
            if k not in have:
                opts.append(
                    {
                        "key": k,
                        "label": k.replace("-", " ").title(),
                        "off": bool(seen[k]),
                    }
                )
        tag_opts[cid] = opts
    with ThreadPoolExecutor(2) as ex:
        fb = ex.submit(git_out, "rev-parse", "--abbrev-ref", "HEAD")
        fs = ex.submit(
            git_out, "status", "--porcelain=v1", "--", "assets/data", "assets/previews"
        )
        _, branch, _ = fb.result()
        _, status, _ = fs.result()
    others = other_changes()
    return {
        "categories": cats,
        "authors": authors,
        "tagOptions": tag_opts,
        "mods": mods,
        "branch": branch,
        "changes": [l for l in status.splitlines() if l.strip()] + others,
        "otherChanges": others,
        "pendingRemove": APP.get_state().get("pending_remove") or [],
        "pendingRename": APP.get_state().get("pending_rename") or [],
        "dry": APP.dry,
        "roundtrip": APP.dump(json.loads(text)) == text,
        "releasesOk": (APP.releases / "manifest.json").exists(),
        "undo": len(list((APP.work / "backups").glob("mods-*.json"))),
        "pillow": _has_pillow(),
        "terrains": terrains_state(data),
        "backgrounds": backgrounds_state(data),
    }


def _has_pillow():
    try:
        import PIL

        return True
    except ImportError:
        return False


def api_mod(q):
    cat, name = q["category"][0], q["name"][0]
    data, _ = APP.load()
    found = find_mod(data, cat, name)
    if not found:
        raise ValueError("mod not found")
    g, lst, i = found
    entry = lst[i]
    keys = APP.manifest_keys()
    files = [
        {
            "target": t,
            "value": v,
            "editable": simple_name(v),
            "inManifest": f"{cat}/{v}".lower() in keys
            or f"{cat}/{asset_name(v)}".lower() in keys,
        }
        for t, v in file_refs(entry)
    ]
    previews = [
        {
            "target": t,
            "value": v,
            "exists": simple_name(v) and (APP.previews / cat / v).exists(),
        }
        for t, v in preview_refs(entry)
    ]
    return {
        "category": cat,
        "group": g.get("name") if g else None,
        "entry": entry,
        "files": files,
        "previews": previews,
    }


def api_save_json(p):
    cat, name, entry = p["category"], p["name"], p["entry"]
    if not isinstance(entry, dict) or not str(entry.get("name", "")).strip():
        raise ValueError("entry must be an object with a 'name'")
    with APP.lock:
        data, _ = APP.load()
        found = find_mod(data, cat, name)
        if not found:
            raise ValueError("mod not found")
        g, lst, i = found
        new_name = entry["name"]
        if new_name != name and name_taken(data, cat, new_name):
            raise ValueError("another mod already has this name")
        lst[i] = entry
        if new_name != name:
            for r in data.get("recentlyAddedMods") or []:
                if (
                    isinstance(r, dict)
                    and r.get("name") == name
                    and r.get("category") == cat
                ):
                    r["name"] = new_name
        APP.save(data)
    return {"ok": True}


def rename_stem(stem, old_base, new_base):
    """'Naga Siren Red' + (Naga Siren -> Nagas) = 'Nagas Red'; None when the stem is not built from the mod name"""
    low, ob = stem.lower(), old_base.lower()
    if low == ob:
        return new_base
    if low.startswith(ob + " "):
        return new_base + stem[len(ob) :]
    return None


def plan_rename(data, cat, name, new_name, rename_files=True):
    found = find_mod(data, cat, name)
    if not found:
        raise ValueError("mod not found")
    entry = found[1][found[2]]
    new_name = " ".join(str(new_name or "").split())
    if not new_name:
        raise ValueError("enter a name")
    if new_name == name:
        raise ValueError("this is already the name")
    content = (data.get("modsData") or {}).get(cat)
    for _g, lst in category_lists(content):
        for m in lst:
            if (
                m is not entry
                and isinstance(m, dict)
                and str(m.get("name", "")).strip().lower() == new_name.lower()
            ):
                raise ValueError("another mod already has this name")
    changes = [{"kind": "name", "from": name, "to": new_name}]
    kept, fmap, pmap = [], {}, {}
    old_base, new_base = mods_base(name), mods_base(new_name)
    if rename_files and old_base != new_base:
        locked = (
            {fkey(z) for z in terrain_map().values()} if cat == "terrains" else set()
        )
        for _t, v in file_refs(entry):
            if v in fmap:
                continue
            if not simple_name(v):
                kept.append(f"{v} (URL or nested path)")
            elif fkey(v) in locked:
                kept.append(f"{v} (used by 'Update terrains')")
            else:
                p = Path(v)
                ns = rename_stem(p.stem, old_base, new_base)
                if ns is None:
                    kept.append(f"{v} (custom name)")
                else:
                    fmap[v] = ns + p.suffix
        for _t, v in preview_refs(entry):
            if v in pmap or not simple_name(v):
                continue
            p = Path(v)
            ns = rename_stem(p.stem, old_base, new_base)
            if ns is None:
                kept.append(f"{v} (custom name)")
            else:
                pmap[v] = ns + p.suffix
        used, own = category_used_files(content), {fkey(v) for v in fmap}
        if len({fkey(x) for x in fmap.values()}) != len(fmap):
            raise ValueError("two files would get the same name")
        idx = APP.manifest_index()
        for new in fmap.values():
            k = fkey(new)
            if k in own:
                continue
            if k in used:
                raise ValueError(f"file name is already taken: {new}")
            if idx.get(f"{cat}/{new}".lower()) or idx.get(
                f"{cat}/{asset_name(new)}".lower()
            ):
                raise ValueError(f"'{new}' already exists in the releases repo")
        used_p = category_used_previews(content)
        own_p = {Path(v).stem.lower() for v in pmap}
        for old, new in pmap.items():
            st = Path(new).stem.lower()
            if st in own_p:
                continue
            if st in used_p or (APP.previews / cat / new).exists():
                raise ValueError(
                    f"the preview name '{Path(new).stem}' is already used by another mod"
                )
        changes += [{"kind": "zip", "from": o, "to": n} for o, n in fmap.items()]
        changes += [{"kind": "preview", "from": o, "to": n} for o, n in pmap.items()]
    elif rename_files and old_base == new_base:
        kept.append("file names (they do not change: same base name)")
    packs = 0
    for _c2, content2 in (data.get("modsData") or {}).items():
        for _g2, l2 in category_lists(content2):
            for m in l2:
                if isinstance(m, dict) and m.get("type") == "pack":
                    for mem in m.get("mods") or []:
                        if (
                            mem if isinstance(mem, str) else (mem or {}).get("name")
                        ) == name:
                            packs += 1
    return {
        "entry": entry,
        "new": new_name,
        "fmap": fmap,
        "pmap": pmap,
        "changes": changes,
        "kept": kept,
        "packs": packs,
    }


def api_rename(p):
    """rename a mod: name in mods.json, the zip names, the preview names (files on disk are renamed too).
    Renaming the zips inside the releases repo is queued and done on Publish."""
    cat, name = p["category"], p["name"]
    with APP.lock:
        data, _ = APP.load()
        pl = plan_rename(
            data, cat, name, p.get("newName", ""), p.get("renameFiles", True)
        )
        out = {
            "ok": True,
            "name": pl["new"],
            "changes": pl["changes"],
            "kept": pl["kept"],
            "packs": pl["packs"],
            "queued": 0,
        }
        if p.get("dryRun"):
            return out
        entry, fmap, pmap, new = pl["entry"], pl["fmap"], pl["pmap"], pl["new"]
        moved = []
        try:
            for old, nw in pmap.items():
                src = APP.previews / cat / old
                if src.is_file():
                    dst = APP.previews / cat / nw
                    os.replace(src, dst)
                    moved.append((dst, src))
            for target, v in file_refs(entry):
                if v in fmap:
                    path_set(entry, target, fmap[v])
            for target, v in preview_refs(entry):
                if v in pmap:
                    path_set(entry, target, pmap[v])
            entry["name"] = new

            def walk(o):
                if isinstance(o, dict):
                    if (
                        o is not entry
                        and o.get("name") == name
                        and o.get("category") == cat
                    ):
                        o["name"] = new
                    if o.get("type") == "pack":
                        mods = o.get("mods")
                        if isinstance(mods, list):
                            for i, mem in enumerate(mods):
                                if mem == name:
                                    mods[i] = new
                                elif isinstance(mem, dict) and mem.get("name") == name:
                                    mem["name"] = new
                    for v in o.values():
                        walk(v)
                elif isinstance(o, list):
                    for v in o:
                        walk(v)

            walk(data)
            APP.save(data)
        except Exception:
            for dst, src in reversed(moved):
                try:
                    os.replace(dst, src)
                except OSError:
                    pass
            raise
        if fmap:
            idx = APP.manifest_index()
            st = APP.get_state()
            pend = [dict(r) for r in (st.get("pending_rename") or [])]
            for old, nw in fmap.items():
                e = idx.get(f"{cat}/{old}".lower()) or idx.get(
                    f"{cat}/{asset_name(old)}".lower()
                )
                if not e:
                    continue  # never uploaded: nothing to rename in releases
                prev = next(
                    (
                        r
                        for r in pend
                        if r["category"] == e["category"]
                        and r["new"].lower() == old.lower()
                    ),
                    None,
                )
                if prev:
                    prev["new"] = nw
                    if prev["new"] == prev["old"]:
                        pend.remove(prev)
                elif e["name"] != nw:
                    pend.append(
                        {"category": e["category"], "old": e["name"], "new": nw}
                    )
                out["queued"] += 1
            APP.set_state({**st, "pending_rename": pend})
    return out


def rename_manifest_entries(text, ops):
    """rename manifest 'name' values inside the TEXT (file is not reformatted). An entry without an 'asset' gets one,
    so the GitHub asset keeps its name. Verified by parsing: nothing else may change. -> (new_text, applied, failed)"""
    expected = json.loads(text)
    files = expected.get("files", [])
    new_text, applied, failed = text, [], []
    for r in ops:
        ent = next(
            (
                e
                for e in files
                if e.get("category") == r["category"] and e.get("name") == r["old"]
            ),
            None,
        )
        if ent is None:
            failed.append((r, "not in the manifest"))
            continue
        if any(
            e is not ent
            and e.get("category") == r["category"]
            and str(e.get("name", "")).lower() == r["new"].lower()
            for e in files
        ):
            failed.append((r, "the new name already exists in the manifest"))
            continue
        add_asset = not ent.get("asset")
        done = False
        for ea in (False, True):
            rx = re.compile(
                r'("name"\s*:\s*)' + re.escape(json.dumps(r["old"], ensure_ascii=ea))
            )
            if len(rx.findall(new_text)) == 1:
                new_text = rx.sub(
                    lambda m, n=r["new"], e=ea, a=asset_name(r["old"]): (
                        m.group(1)
                        + json.dumps(n, ensure_ascii=e)
                        + (
                            ', "asset": ' + json.dumps(a, ensure_ascii=e)
                            if add_asset
                            else ""
                        )
                    ),
                    new_text,
                    count=1,
                )
                done = True
                break
        if not done:
            failed.append((r, "the name occurs more than once in the manifest text"))
            continue
        ent["name"] = r["new"]
        if add_asset:
            ent["asset"] = asset_name(r["old"])
        applied.append(r)
    if json.loads(new_text) != expected:
        raise RuntimeError(
            "renaming would change something else in manifest.json; nothing written"
        )
    return new_text, applied, failed


def apply_manifest_renames(job, ops):
    rel = APP.releases
    mf = rel / "manifest.json"
    run_cmd(job, ["git", "-C", rel, "pull", "--ff-only"])
    with open(mf, encoding="utf-8", newline="") as fh:
        text = fh.read()
    new_text, applied, failed = rename_manifest_entries(text, ops)
    for r, why in failed:
        job.log(f"  could not rename {r['category']}/{r['old']}: {why}")
    if not applied:
        return
    tmp = mf.with_name("manifest.json.tmp")
    with open(tmp, "w", encoding="utf-8", newline="") as fh:
        fh.write(new_text)
    os.replace(tmp, mf)
    for r in applied:
        job.log(f"  {r['category']}: {r['old']}  ->  {r['new']}")
    run_cmd(job, ["git", "-C", rel, "add", "manifest.json"])
    rc, _, _ = git_out("diff", "--cached", "--quiet", cwd=rel)
    if rc != 0:
        run_cmd(
            job,
            [
                "git",
                "-C",
                rel,
                "commit",
                "-m",
                f"chore: rename {len(applied)} mod file(s) via admin",
            ],
        )
        run_cmd(job, ["git", "-C", rel, "push"])


def api_replace_preview(p):
    cat, name, target = p["category"], p["name"], p["target"]
    with APP.lock:
        data, _ = APP.load()
        found = find_mod(data, cat, name)
        if not found:
            raise ValueError("mod not found")
        entry = found[1][found[2]]
        try:
            old = path_get(entry, target)
        except (KeyError, IndexError, ValueError):
            old = None
        src = APP.upload_path(p["uploadId"])
        stem = Path(old).stem if simple_name(old) else slug(name)
        new = place_preview(src, cat, stem)
        if simple_name(old) and old != new:
            delete_preview(cat, old)
        path_set(entry, target, new)
        APP.save(data)
    return {"ok": True, "preview": new}


def api_delete(p):
    cat, name = p["category"], p["name"]
    with APP.lock:
        data, _ = APP.load()
        found = find_mod(data, cat, name)
        if not found:
            raise ValueError("mod not found")
        g, lst, i = found
        entry = lst[i]
        files = [v for _t, v in file_refs(entry)]
        previews = [v for _t, v in preview_refs(entry)]
        packs = []
        for c2, content in (data.get("modsData") or {}).items():
            for _g2, l2 in category_lists(content):
                for m in l2:
                    if isinstance(m, dict) and m.get("type") == "pack":
                        for mem in m.get("mods") or []:
                            mname = (
                                mem if isinstance(mem, str) else (mem or {}).get("name")
                            )
                            if mname == name:
                                packs.append(f"{c2} / {m.get('name')}")
        del lst[i]
        data["recentlyAddedMods"] = [
            r
            for r in (data.get("recentlyAddedMods") or [])
            if not (
                isinstance(r, dict)
                and r.get("name") == name
                and r.get("category") == cat
            )
        ]
        APP.save(data)
    for pv in previews:
        delete_preview(cat, pv)
    queued = []
    if p.get("removeFiles"):
        st = APP.get_state()
        pend = st.get("pending_remove") or []
        for f in files:
            if simple_name(f):
                key = f"{cat}/{f}"
                if key not in pend:
                    pend.append(key)
                    queued.append(key)
        APP.set_state({**st, "pending_remove": pend})
    return {"ok": True, "queued": queued, "packWarnings": packs}


def api_unqueue(p):
    st = APP.get_state()
    st["pending_remove"] = [
        k for k in (st.get("pending_remove") or []) if k != p["key"]
    ]
    APP.set_state(st)
    return {"ok": True}


def api_undo(_p):
    return {"ok": True, "left": APP.undo()}


def api_job(q):
    job = APP.jobs.get(q["id"][0])
    if not job:
        raise ValueError("unknown job")
    start = int(q.get("from", ["0"])[0])
    with job.lock:
        lines = job.lines[start:]
        nxt = len(job.lines)
    return {"lines": lines, "next": nxt, "status": job.status, "error": job.error}


# ---------------------------------------------------------------------------
# v3: selection actions, move between categories/groups, styles editor,
#     authors screen, duplicates finder, publish preview
# ---------------------------------------------------------------------------


def other_changes():
    """changed TRACKED files outside assets/data and assets/previews (git status lines)"""
    _rc, out, _e = git_out("status", "--porcelain=v1", "--untracked-files=no")
    res = []
    for l in out.splitlines():
        if not l.strip():
            continue
        path = l[3:].split(" -> ")[-1].strip().strip('"')
        if not (path.startswith("assets/data/") or path.startswith("assets/previews/")):
            res.append(l)
    return res


def entry_authors(entry):
    return [
        l["url"]
        for l in (entry.get("links") or [])
        if isinstance(l, dict)
        and l.get("type") == "author"
        and isinstance(l.get("url"), str)
    ]


def _put_key(e, key, value):
    """set/remove a key keeping the usual order: ..., tags, links, meta"""
    if value in (None, [], {}):
        e.pop(key, None)
        return e
    if key in e:
        e[key] = value
        return e
    out = {}
    for k, v in e.items():
        if k == "meta" and key not in out:
            out[key] = value
        out[k] = v
    out.setdefault(key, value)
    return out


def set_entry_authors(entry, authors):
    old = entry.get("links") if isinstance(entry.get("links"), list) else []
    pos = next(
        (
            k
            for k, l in enumerate(old)
            if isinstance(l, dict) and l.get("type") == "author"
        ),
        0,
    )
    others = [l for l in old if not (isinstance(l, dict) and l.get("type") == "author")]
    links = (
        others[:pos] + [{"type": "author", "url": a} for a in authors] + others[pos:]
    )
    return _put_key(entry, "links", links)


def _sel_items(p):
    items, seen = [], set()
    for it in p.get("items") or []:
        if not isinstance(it, dict):
            continue
        k = (it.get("category"), it.get("name"))
        if k not in seen:
            seen.add(k)
            items.append(k)
    if not items:
        raise ValueError("select at least one mod")
    return items


def _mark_updated(data, cat, entry):
    meta = entry.get("meta") if isinstance(entry.get("meta"), dict) else {}
    meta["date"] = now_ts()
    meta["commit-sha"] = ""
    entry["meta"] = meta
    touch_recent(data, cat, entry.get("name"))


def _walk_rename_category(o, name, old_cat, new_cat):
    """pack members / other references that carry a category next to the mod name"""
    if isinstance(o, dict):
        if o.get("name") == name and o.get("category") == old_cat:
            o["category"] = new_cat
        for v in o.values():
            _walk_rename_category(v, name, old_cat, new_cat)
    elif isinstance(o, list):
        for v in o:
            _walk_rename_category(v, name, old_cat, new_cat)


def _bulk_move(data, items, p):
    to_cat = p.get("toCategory")
    mods_data = data.get("modsData") or {}
    if to_cat not in mods_data:
        raise ValueError("unknown category")
    st = APP.get_state()
    pend_rm = set(st.get("pending_remove") or [])
    pend_rn = st.get("pending_rename") or []
    locked = {fkey(z) for z in terrain_map().values()}
    idx = APP.manifest_index()
    moved_prev, recats, undone, moved, skipped = [], [], [], 0, 0
    try:
        for cat, name in items:
            found = find_mod(data, cat, name)
            if not found:
                skipped += 1
                continue
            g, lst, i = found
            entry = lst[i]
            if cat == to_cat:
                content = mods_data.get(cat)
                if not (
                    isinstance(content, dict)
                    and isinstance(content.get("groups"), list)
                ):
                    skipped += 1
                    continue
                gid, gname = (
                    str(p.get("groupId") or "").strip(),
                    str(p.get("groupName") or "").strip(),
                )
                if g is not None and (
                    (gid and g.get("id") == gid)
                    or (
                        not gid
                        and gname
                        and str(g.get("name", "")).strip().lower() == gname.lower()
                    )
                ):
                    skipped += 1
                    continue
                del lst[i]
                insert_entry(data, to_cat, p, entry)
                moved += 1
                continue
            files = [v for _t, v in file_refs(entry)]
            previews = [v for _t, v in preview_refs(entry)]
            if name_taken(data, to_cat, name):
                raise ValueError(
                    f"'{name}': another mod in '{to_cat}' already has this name"
                )
            if any(fkey(v) in locked for v in files):
                raise ValueError(
                    f"'{name}' is built by 'Update terrains' and cannot be moved"
                )
            for v in files:
                if f"{cat}/{v}" in pend_rm or any(
                    r.get("category") == cat and v in (r.get("old"), r.get("new"))
                    for r in pend_rn
                ):
                    raise ValueError(
                        f"'{name}' has an unpublished rename/removal of its files: press Publish first"
                    )
            used_t = category_used_files(mods_data.get(to_cat))
            back = []  # files whose unpublished move is simply being reverted
            for v in files:
                if not simple_name(v):
                    continue
                ek = idx.get(f"{to_cat}/{v}".lower()) or idx.get(
                    f"{to_cat}/{asset_name(v)}".lower()
                )
                fk = idx.get(f"{cat}/{v}".lower()) or idx.get(
                    f"{cat}/{asset_name(v)}".lower()
                )
                undo = ek is not None and ek is fk
                if fkey(v) in used_t or (ek is not None and not undo):
                    raise ValueError(
                        f"'{name}': the file name '{v}' already exists in '{to_cat}'"
                    )
                if undo:
                    back.append(ek["name"])
            used_p = category_used_previews(mods_data.get(to_cat))
            for v in previews:
                if simple_name(v) and (
                    Path(v).stem.lower() in used_p
                    or (APP.previews / to_cat / v).exists()
                ):
                    raise ValueError(
                        f"'{name}': the preview name '{v}' is already used in '{to_cat}'"
                    )
            for v in previews:
                src = APP.previews / cat / v
                if simple_name(v) and src.is_file():
                    dst = APP.previews / to_cat / v
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    os.replace(src, dst)
                    moved_prev.append((dst, src))
            for v in files:
                if not simple_name(v):
                    continue
                e = idx.get(f"{cat}/{v}".lower()) or idx.get(
                    f"{cat}/{asset_name(v)}".lower()
                )
                if e and e["name"] in back:
                    undone.append(
                        {"category": to_cat, "name": e["name"], "newCategory": cat}
                    )
                elif e:
                    recats.append(
                        {
                            "category": e["category"],
                            "name": e["name"],
                            "newCategory": to_cat,
                        }
                    )
            del lst[i]
            insert_entry(data, to_cat, p, entry)
            for r in data.get("recentlyAddedMods") or []:
                if (
                    isinstance(r, dict)
                    and r.get("name") == name
                    and r.get("category") == cat
                ):
                    r["category"] = to_cat
            _walk_rename_category(data.get("modsData"), name, cat, to_cat)
            moved += 1
    except Exception:
        for dst, src in reversed(moved_prev):
            try:
                os.replace(dst, src)
            except OSError:
                pass
        raise
    return {"changed": moved, "skipped": skipped, "recats": recats, "undone": undone}


def api_bulk(p):
    action = p.get("action")
    items = _sel_items(p)
    res = {"ok": True, "changed": 0, "skipped": 0}
    new_authors = []
    queued, packs, del_prev = [], [], []
    with APP.lock:
        data, _ = APP.load()
        if action == "meta":
            a, tg = p.get("authors") or {}, p.get("tags") or {}
            amode, names = (
                a.get("mode", "add"),
                clean_authors({"authors": a.get("names") or []}),
            )
            tmode, keys = (
                tg.get("mode", "add"),
                [str(k) for k in (tg.get("keys") or [])],
            )
            for k in keys:
                if not TAG_KEY_RE.match(k):
                    raise ValueError(f"bad tag name: {k}")
            if amode not in ("add", "remove", "set") or tmode not in ("add", "remove"):
                raise ValueError("bad mode")
            for cat, name in items:
                found = find_mod(data, cat, name)
                if not found:
                    res["skipped"] += 1
                    continue
                _g, lst, i = found
                e = lst[i]
                before = json.dumps(e, sort_keys=True)
                if names or amode == "set":
                    cur = entry_authors(e)
                    have = {c.lower() for c in cur}
                    low = {n.lower() for n in names}
                    if amode == "add":
                        new = cur + [n for n in names if n.lower() not in have]
                    elif amode == "remove":
                        new = [c for c in cur if c.lower() not in low]
                    else:
                        new = list(names)
                    if new != cur:
                        e = set_entry_authors(e, new)
                if keys:
                    t = dict(e["tags"]) if isinstance(e.get("tags"), dict) else {}
                    for k in keys:
                        if tmode == "add":
                            t[k] = True
                        else:
                            t.pop(k, None)
                    e = _put_key(e, "tags", t or None)
                lst[i] = e
                if json.dumps(e, sort_keys=True) != before:
                    res["changed"] += 1
            if res["changed"]:
                APP.save(data)
            if names and amode != "remove":
                new_authors, warn = register_authors(names, a.get("newAuthors"))
                res["added"], res["warn"] = new_authors, warn
        elif action == "recent":
            for cat, name in reversed(items):
                found = find_mod(data, cat, name)
                if not found:
                    res["skipped"] += 1
                    continue
                _mark_updated(data, cat, found[1][found[2]])
                res["changed"] += 1
            if res["changed"]:
                APP.save(data)
        elif action == "move":
            r = _bulk_move(data, items, p)
            res.update({"changed": r["changed"], "skipped": r["skipped"]})
            if r["changed"]:
                APP.save(data)
                if r["recats"] or r["undone"]:
                    st = APP.get_state()
                    pend = [
                        x
                        for x in (st.get("pending_recat") or [])
                        if x not in r["undone"]
                    ]
                    for x in r["recats"]:
                        if x not in pend:
                            pend.append(x)
                    APP.set_state({**st, "pending_recat": pend})
        elif action == "delete":
            gone = set(items)
            files_q = []
            for cat, name in items:
                found = find_mod(data, cat, name)
                if not found:
                    res["skipped"] += 1
                    continue
                _g, lst, i = found
                entry = lst[i]
                files_q += [(cat, v) for _t, v in file_refs(entry)]
                del_prev += [(cat, v) for _t, v in preview_refs(entry)]
                del lst[i]
                res["changed"] += 1
            for c2, content in (data.get("modsData") or {}).items():
                for _g2, l2 in category_lists(content):
                    for m in l2:
                        if isinstance(m, dict) and m.get("type") == "pack":
                            for mem in m.get("mods") or []:
                                mname = (
                                    mem
                                    if isinstance(mem, str)
                                    else (mem or {}).get("name")
                                )
                                if any(mname == n for _c, n in gone):
                                    packs.append(f"{c2} / {m.get('name')}: {mname}")
            data["recentlyAddedMods"] = [
                r
                for r in (data.get("recentlyAddedMods") or [])
                if not (
                    isinstance(r, dict) and (r.get("category"), r.get("name")) in gone
                )
            ]
            if res["changed"]:
                APP.save(data)
            if p.get("removeFiles"):
                st = APP.get_state()
                pend = st.get("pending_remove") or []
                for cat, f in files_q:
                    if simple_name(f) and f"{cat}/{f}" not in pend:
                        pend.append(f"{cat}/{f}")
                        queued.append(f"{cat}/{f}")
                APP.set_state({**st, "pending_remove": pend})
        else:
            raise ValueError("unknown action")
    for cat, v in del_prev:
        delete_preview(cat, v)
    res.update({"queued": queued, "packWarnings": packs})
    return res


# ---- styles editor ----------------------------------------------------------


def api_styles(p):
    """reorder / relabel / recolour / delete the styles of one mod"""
    cat, name, order = p["category"], p["name"], p.get("styles") or []
    dropped = []
    with APP.lock:
        data, _ = APP.load()
        found = find_mod(data, cat, name)
        if not found:
            raise ValueError("mod not found")
        entry = found[1][found[2]]
        cur = entry.get("styles")
        if not isinstance(cur, list) or not cur:
            raise ValueError("this mod has no styles")
        if not order:
            raise ValueError("a styled mod needs at least one style")
        seen, new = set(), []
        for o in order:
            k = int(o["from"])
            if k in seen or not (0 <= k < len(cur)) or not isinstance(cur[k], dict):
                raise ValueError("bad style index")
            seen.add(k)
            st = cur[k]
            label = " ".join(str(o.get("label") or "").split())
            if not label:
                raise ValueError("every style needs a label")
            color = str(o.get("color") or "").strip()
            if color and not re.fullmatch(r"#[0-9A-Fa-f]{6}", color):
                raise ValueError("bad colour: " + color)
            st["label"] = label
            if color:
                st["color"] = color
            new.append(st)
        if len({s["label"].lower() for s in new}) != len(new):
            raise ValueError("two styles have the same label")
        dropped = [cur[k] for k in range(len(cur)) if k not in seen]
        entry["styles"] = new
        if p.get("markUpdated"):
            _mark_updated(data, cat, entry)
        APP.save(data)
    queued = []
    for st in dropped:
        pv = st.get("preview")
        if simple_name(pv):
            delete_preview(cat, pv)
    if p.get("removeFiles") and dropped:
        s = APP.get_state()
        pend = s.get("pending_remove") or []
        for st in dropped:
            for k in ("file", "fileWin", "fileLinux"):
                v = st.get(k)
                if simple_name(v) and f"{cat}/{v}" not in pend:
                    pend.append(f"{cat}/{v}")
                    queued.append(f"{cat}/{v}")
        APP.set_state({**s, "pending_remove": pend})
    return {"ok": True, "dropped": len(dropped), "queued": queued}


# ---- authors ------------------------------------------------------------------


def _rewrite_authors(data, mapping):
    """{lower-case old name: new name} -> number of mods changed (duplicates inside one mod are merged)"""
    n = 0
    for content in (data.get("modsData") or {}).values():
        for _g, lst in category_lists(content):
            for m in lst:
                if not isinstance(m, dict) or not isinstance(m.get("links"), list):
                    continue
                out, seen, ch = [], set(), False
                for l in m["links"]:
                    if (
                        isinstance(l, dict)
                        and l.get("type") == "author"
                        and isinstance(l.get("url"), str)
                    ):
                        u = mapping.get(l["url"].lower(), l["url"])
                        if u != l["url"]:
                            l, ch = dict(l, url=u), True
                        if u.lower() in seen:
                            ch = True
                            continue
                        seen.add(u.lower())
                    out.append(l)
                if ch:
                    m["links"] = out
                    n += 1
    return n


def _authors_use(data):
    use = {}
    for content in (data.get("modsData") or {}).values():
        for _g, lst in category_lists(content):
            for m in lst:
                if isinstance(m, dict):
                    for a in set(x.lower() for x in entry_authors(m)):
                        use[a] = use.get(a, 0) + 1
    return use


def _clean_one_author(raw):
    a = re.sub(r"\s+", " ", str(raw or "")).strip()
    if not a:
        raise ValueError("enter a name")
    if len(a) > 80 or re.search(r"[\x00-\x1f]", a):
        raise ValueError("bad author name")
    return a


def api_authors(p):
    action = p.get("action")
    with APP.lock:
        consts, text = APP.load_consts()
        if consts is None:
            raise ValueError("constants.json not found")
        if APP.dump_consts(consts) != text:
            raise ValueError(
                "constants.json has custom formatting, so it is not rewritten here. Edit it by hand."
            )
        ma = consts.setdefault("MOD_AUTHOR", {})
        canon = {k.lower(): k for k in ma}
        data, _ = APP.load()
        use = _authors_use(data)
        res = {"ok": True, "changed": 0}
        if action == "add":
            name = _clean_one_author(p.get("name"))
            if name.lower() in canon:
                raise ValueError(f"author '{canon[name.lower()]}' already exists")
            ma[name] = str(p.get("url") or "").strip()
            res["name"] = name
        elif action == "url":
            key = canon.get(
                _clean_one_author(p.get("name")).lower()
            ) or _clean_one_author(p.get("name"))
            ma[key] = str(p.get("url") or "").strip()
        elif action == "delete":
            key = canon.get(_clean_one_author(p.get("name")).lower())
            if not key:
                raise ValueError("author not found in constants.json")
            if use.get(key.lower()):
                raise ValueError(
                    f"'{key}' is used by {use[key.lower()]} mod(s): merge it into another author instead"
                )
            del ma[key]
        elif action in ("rename", "merge"):
            srcs = [p.get("name")] if action == "rename" else list(p.get("names") or [])
            srcs = [_clean_one_author(s) for s in srcs]
            into = _clean_one_author(
                p.get("newName") if action == "rename" else p.get("into")
            )
            src_l = {s.lower() for s in srcs}
            if not src_l:
                raise ValueError("choose authors")
            exists = into.lower() in canon and into.lower() not in src_l
            if action == "rename" and exists and not p.get("merge"):
                raise ValueError(f"author '{canon[into.lower()]}' already exists")
            if action == "rename" and into == srcs[0]:
                raise ValueError("this is already the name")
            target = canon[into.lower()] if exists else into
            res["changed"] = _rewrite_authors(data, {s: target for s in src_l})
            url = next(
                (ma[k] for k in ma if k.lower() == target.lower() and ma[k]), None
            ) or next((ma[k] for k in ma if k.lower() in src_l and ma[k]), "")
            new_ma, placed = {}, False
            for k, v in ma.items():
                if k.lower() in src_l or k.lower() == target.lower():
                    if not placed:
                        new_ma[target] = url
                        placed = True
                else:
                    new_ma[k] = v
            if not placed:
                new_ma[target] = url
            consts["MOD_AUTHOR"] = new_ma
            res["name"] = target
            if res["changed"]:
                APP.save(data)
        else:
            raise ValueError("unknown action")
        APP.save_consts(consts)
    return res


# ---- duplicates -----------------------------------------------------------------


def _norm_name(s):
    return re.sub(r"[^a-z0-9]+", "", translit(str(s)).lower())


def api_duplicates(_q):
    import difflib

    data, _ = APP.load()
    mods = []
    for cat, content in (data.get("modsData") or {}).items():
        for g, lst in category_lists(content):
            for m in lst:
                if isinstance(m, dict) and m.get("name"):
                    mods.append(
                        {
                            "category": cat,
                            "name": m["name"],
                            "group": g.get("name") if g else None,
                            "preview": next(
                                (v for _t, v in preview_refs(m) if simple_name(v)), ""
                            ),
                            "files": [v for _t, v in file_refs(m)],
                        }
                    )
    groups = []
    by = {}
    for m in mods:
        by.setdefault(_norm_name(m["name"]), []).append(m)
    exact = {k for k, v in by.items() if k and len(v) > 1}
    for k in sorted(exact):
        groups.append({"kind": "name", "items": by[k]})
    keys = [k for k in by if k and k not in exact]
    if len(keys) <= 2500:
        parent = {k: k for k in keys}

        def find(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x

        nodig = {k: re.sub(r"\d+", "", k) for k in keys}
        for i, a in enumerate(keys):
            for b in keys[i + 1 :]:
                if abs(len(a) - len(b)) > 2 or len(a) < 4 or len(b) < 4:
                    continue
                if nodig[a] == nodig[b]:
                    continue  # 'Pudge 1' / 'Pudge 2'
                sm = difflib.SequenceMatcher(None, a, b)
                if (
                    sm.real_quick_ratio() >= 0.88
                    and sm.quick_ratio() >= 0.88
                    and sm.ratio() >= 0.88
                ):
                    parent[find(a)] = find(b)
        clusters = {}
        for k in keys:
            clusters.setdefault(find(k), []).append(k)
        for ks in clusters.values():
            if len(ks) > 1:
                groups.append(
                    {"kind": "similar", "items": [m for k in sorted(ks) for m in by[k]]}
                )
    manifest_ok = False
    try:
        mf = json.loads((APP.releases / "manifest.json").read_text(encoding="utf-8"))
        manifest_ok = True
    except Exception:  # noqa: BLE001
        mf = {}
    lookup = {}
    for m in mods:
        for v in m["files"]:
            lookup.setdefault((m["category"].lower(), fkey(v)), (m, v))
    shas = {}
    for f in mf.get("files", []):
        if isinstance(f, dict) and f.get("sha256") and isinstance(f.get("name"), str):
            shas.setdefault(f["sha256"], []).append(f)
    for sha, fs in shas.items():
        items, seen = [], set()
        for f in fs:
            hit = lookup.get((str(f.get("category", "")).lower(), fkey(f["name"])))
            it = (
                {
                    **{k: hit[0][k] for k in ("category", "name", "group", "preview")},
                    "file": hit[1],
                }
                if hit
                else {
                    "category": f.get("category"),
                    "name": None,
                    "group": None,
                    "preview": "",
                    "file": f["name"],
                }
            )
            key = (it["category"], it["name"], it["file"])
            if key not in seen:
                seen.add(key)
                items.append(it)
        if len(items) > 1:
            groups.append({"kind": "content", "items": items})
    order = {"content": 0, "name": 1, "similar": 2}
    groups.sort(key=lambda g: order[g["kind"]])
    return {"groups": groups[:300], "total": len(groups), "manifestOk": manifest_ok}


# ---- publish preview ----------------------------------------------------------


def _index_mods(data):
    out = {}
    for cat, content in (data.get("modsData") or {}).items():
        for g, lst in category_lists(content):
            for m in lst:
                if isinstance(m, dict) and m.get("name") is not None:
                    out[(cat, m["name"])] = {
                        "entry": m,
                        "group": g.get("name") if g else None,
                    }
    return out


def _sig(e):
    d = json.loads(json.dumps(e))
    for k in ("name", "file", "fileWin", "fileLinux", "preview"):
        d.pop(k, None)
    for st in d.get("styles") or []:
        if isinstance(st, dict):
            for k in ("file", "fileWin", "fileLinux", "preview"):
                st.pop(k, None)
    return json.dumps(d, sort_keys=True)


def _entry_changes(b, a, bg, ag):
    det = []
    if bg != ag:
        det.append(f"Group: {bg or '—'} → {ag or '—'}")
    ba, aa = entry_authors(b), entry_authors(a)
    if ba != aa:
        plus, minus = [x for x in aa if x not in ba], [x for x in ba if x not in aa]
        det.append(
            "Authors: " + ", ".join([f"+{x}" for x in plus] + [f"−{x}" for x in minus])
            if (plus or minus)
            else "Authors: reordered"
        )
    bt, at = (
        b.get("tags") if isinstance(b.get("tags"), dict) else {},
        a.get("tags") if isinstance(a.get("tags"), dict) else {},
    )
    if bt != at:
        parts = (
            [f"+{k}" for k in at if k not in bt]
            + [f"−{k}" for k in bt if k not in at]
            + [f"{k}: {bt[k]} → {at[k]}" for k in at if k in bt and bt[k] != at[k]]
        )
        det.append("Tags: " + ", ".join(parts))
    bs = [s for s in (b.get("styles") or []) if isinstance(s, dict)]
    as_ = [s for s in (a.get("styles") or []) if isinstance(s, dict)]
    if bs != as_:
        bl, al = [s.get("label") for s in bs], [s.get("label") for s in as_]
        if len(bs) != len(as_):
            det.append(f"Styles: {len(bs)} → {len(as_)}")
        elif bl != al and sorted(map(str, bl)) == sorted(map(str, al)):
            det.append("Styles: reordered")
        elif bl != al:
            det.append(
                "Styles renamed: "
                + ", ".join(f"{x} → {y}" for x, y in zip(bl, al) if x != y)
            )
        else:
            det.append("Styles: colours, files or previews changed")
    bf, af = [v for _t, v in file_refs(b)], [v for _t, v in file_refs(a)]
    if sorted(bf) != sorted(af):
        det.append(
            "Files: "
            + ", ".join(
                [f"+{x}" for x in af if x not in bf]
                + [f"−{x}" for x in bf if x not in af]
            )[:300]
        )
    bp, ap = [v for _t, v in preview_refs(b)], [v for _t, v in preview_refs(a)]
    if sorted(bp) != sorted(ap):
        det.append(
            "Previews: "
            + ", ".join(
                [f"+{x}" for x in ap if x not in bp]
                + [f"−{x}" for x in bp if x not in ap]
            )[:300]
        )
    bm, am = (
        b.get("meta") if isinstance(b.get("meta"), dict) else {},
        a.get("meta") if isinstance(a.get("meta"), dict) else {},
    )
    if bm.get("date") != am.get("date"):
        det.append("Marked as updated")
    bl_, al_ = (
        [
            l
            for l in (b.get("links") or [])
            if not (isinstance(l, dict) and l.get("type") == "author")
        ],
        [
            l
            for l in (a.get("links") or [])
            if not (isinstance(l, dict) and l.get("type") == "author")
        ],
    )
    if bl_ != al_:
        det.append("Links changed")
    handled = {
        "name",
        "file",
        "fileWin",
        "fileLinux",
        "preview",
        "styles",
        "tags",
        "links",
        "meta",
    }
    other = sorted(
        k for k in set(b) | set(a) if k not in handled and b.get(k) != a.get(k)
    )
    if other:
        det.append("Other fields: " + ", ".join(other))
    return det


def _pretty_diff(b, a, limit=70):
    import difflib

    bl = (
        json.dumps(b, indent=2, ensure_ascii=False).splitlines()
        if b is not None
        else []
    )
    al = (
        json.dumps(a, indent=2, ensure_ascii=False).splitlines()
        if a is not None
        else []
    )
    lines = [
        l
        for l in difflib.unified_diff(bl, al, lineterm="", n=1)
        if not l.startswith(("---", "+++"))
    ]
    if b is None:
        lines = ["+" + l for l in al]
    elif a is None:
        lines = ["-" + l for l in bl]
    if len(lines) > limit:
        lines = lines[:limit] + [f"… {len(lines) - limit} more line(s)"]
    return "\n".join(lines)


def api_publish_preview(_q):
    cur, _ = APP.load()
    rc, out, _e = git_out("show", f"HEAD:{MODS_REL}")
    base = None
    if rc == 0:
        try:
            base = json.loads(out)
        except ValueError:
            base = None
    ci = _index_mods(cur)
    bi = _index_mods(base) if base is not None else None
    items = []

    def first_prev(e):
        return next((v for _t, v in preview_refs(e) if simple_name(v)), "")

    if bi is not None:
        added = [k for k in ci if k not in bi]
        removed = [k for k in bi if k not in ci]
        sig_a, sig_r = {}, {}
        for k in added:
            sig_a.setdefault(_sig(ci[k]["entry"]), []).append(k)
        for k in removed:
            sig_r.setdefault(_sig(bi[k]["entry"]), []).append(k)
        paired = []
        for s, ks in sig_a.items():
            rs = sig_r.get(s)
            if rs and len(ks) == 1 and len(rs) == 1 and len(s) > 40:
                paired.append((rs[0], ks[0]))
        pa, pr = {n for _o, n in paired}, {o for o, _n in paired}
        for o, n in paired:
            e, be = ci[n]["entry"], bi[o]["entry"]
            kind = "moved" if o[1] == n[1] else ("renamed" if o[0] == n[0] else "moved")
            det = []
            if o[0] != n[0]:
                det.append(f"Category: {o[0]} → {n[0]}")
            if o[1] != n[1]:
                det.append(f"Name: {o[1]} → {n[1]}")
            fchg = [
                d
                for d in _entry_changes(be, e, bi[o]["group"], ci[n]["group"])
                if d.startswith(
                    ("Files", "Previews", "Group", "Authors", "Tags", "Styles")
                )
            ]
            items.append(
                {
                    "kind": kind,
                    "category": n[0],
                    "name": n[1],
                    "oldCategory": o[0],
                    "oldName": o[1],
                    "group": ci[n]["group"],
                    "preview": first_prev(e),
                    "details": det + fchg,
                    "diff": _pretty_diff(be, e),
                }
            )
        for k in added:
            if k in pa:
                continue
            e = ci[k]["entry"]
            items.append(
                {
                    "kind": "added",
                    "category": k[0],
                    "name": k[1],
                    "group": ci[k]["group"],
                    "preview": first_prev(e),
                    "details": [
                        f"{len([s for s in (e.get('styles') or [])])} style(s)"
                        if e.get("styles")
                        else "Single file"
                    ],
                    "diff": _pretty_diff(None, e),
                }
            )
        for k in removed:
            if k in pr:
                continue
            items.append(
                {
                    "kind": "removed",
                    "category": k[0],
                    "name": k[1],
                    "group": bi[k]["group"],
                    "preview": "",
                    "details": [],
                    "diff": _pretty_diff(bi[k]["entry"], None),
                }
            )
        for k in ci:
            if k in bi and (
                json.dumps(ci[k]["entry"], sort_keys=True)
                != json.dumps(bi[k]["entry"], sort_keys=True)
                or ci[k]["group"] != bi[k]["group"]
            ):
                e = ci[k]["entry"]
                items.append(
                    {
                        "kind": "changed",
                        "category": k[0],
                        "name": k[1],
                        "group": ci[k]["group"],
                        "preview": first_prev(e),
                        "details": _entry_changes(
                            bi[k]["entry"], e, bi[k]["group"], ci[k]["group"]
                        ),
                        "diff": _pretty_diff(bi[k]["entry"], e),
                    }
                )
    rec = {"added": [], "removed": [], "removedAuthors": [], "changedAuthors": []}
    crc, cout, _ce = git_out("show", "HEAD:" + CONSTS_REL)
    consts, _t = APP.load_consts()
    if crc == 0 and consts is not None:
        try:
            old = (json.loads(cout).get("MOD_AUTHOR")) or {}
            new = consts.get("MOD_AUTHOR") or {}
            rec = {
                "added": [k for k in new if k not in old],
                "removedAuthors": [k for k in old if k not in new],
                "changedAuthors": [k for k in new if k in old and old[k] != new[k]],
            }
        except ValueError:
            pass
    counts = {}
    for it in items:
        counts[it["kind"]] = counts.get(it["kind"], 0) + 1
    order = {"added": 0, "renamed": 1, "moved": 2, "changed": 3, "removed": 4}
    items.sort(
        key=lambda x: (order[x["kind"]], x["category"].lower(), str(x["name"]).lower())
    )

    def phrase(verb, kind):
        ns = [i["name"] for i in items if i["kind"] == kind]
        if not ns:
            return None
        return f"{verb} {', '.join(ns)}" if len(ns) <= 2 else f"{verb} {len(ns)} mods"

    parts = [
        x
        for x in (
            phrase("add", "added"),
            phrase("update", "changed"),
            phrase("rename", "renamed"),
            phrase("move", "moved"),
            phrase("remove", "removed"),
        )
        if x
    ]
    msg = (
        ("chore: " + "; ".join(parts) + " via admin")
        if parts
        else "chore: update mods via admin"
    )
    st = APP.get_state()
    return {
        "baseline": bi is not None,
        "items": items[:400],
        "counts": counts,
        "more": max(0, len(items) - 400),
        "authors": rec,
        "pendingRemove": st.get("pending_remove") or [],
        "pendingRename": st.get("pending_rename") or [],
        "pendingRecat": st.get("pending_recat") or [],
        "suggest": msg[:140],
        "other": other_changes(),
    }


# ---- manifest: move entries to another category (applied on Publish) ----------


def recat_manifest_text(text, ops):
    """change the 'category' of manifest entries inside the TEXT (file is not reformatted).
    Verified by parsing: nothing else may change. -> (new_text, applied, failed)"""
    expected = json.loads(text)
    files = expected.get("files", [])
    new_text, applied, failed = text, [], []
    for r in ops:
        ent = next(
            (
                e
                for e in files
                if e.get("category") == r["category"] and e.get("name") == r["name"]
            ),
            None,
        )
        if ent is None:
            failed.append((r, "not in the manifest"))
            continue
        if any(
            e is not ent
            and e.get("category") == r["newCategory"]
            and str(e.get("name", "")).lower() == str(r["name"]).lower()
            for e in files
        ):
            failed.append((r, "the target category already has this file name"))
            continue
        done = False
        for ea in (False, True):
            nm = json.dumps(r["name"], ensure_ascii=ea)
            cat_rx = re.compile(
                r'("category"\s*:\s*)'
                + re.escape(json.dumps(r["category"], ensure_ascii=ea))
            )
            for m in re.finditer(r'"name"\s*:\s*' + re.escape(nm), new_text):
                s, e_ = new_text.rfind("{", 0, m.start()), new_text.find("}", m.end())
                if s < 0 or e_ < 0:
                    continue
                span = new_text[s : e_ + 1]
                if "{" in span[1:] or len(cat_rx.findall(span)) != 1:
                    continue
                new_span = cat_rx.sub(
                    lambda mm, c=r["newCategory"], e=ea: (
                        mm.group(1) + json.dumps(c, ensure_ascii=e)
                    ),
                    span,
                    count=1,
                )
                new_text = new_text[:s] + new_span + new_text[e_ + 1 :]
                done = True
                break
            if done:
                break
        if not done:
            failed.append((r, "could not find the entry in the manifest text"))
            continue
        ent["category"] = r["newCategory"]
        applied.append(r)
    if json.loads(new_text) != expected:
        raise RuntimeError(
            "moving would change something else in manifest.json; nothing written"
        )
    return new_text, applied, failed


def apply_manifest_recats(job, ops):
    rel = APP.releases
    mf = rel / "manifest.json"
    run_cmd(job, ["git", "-C", rel, "pull", "--ff-only"])
    with open(mf, encoding="utf-8", newline="") as fh:
        text = fh.read()
    new_text, applied, failed = recat_manifest_text(text, ops)
    for r, why in failed:
        job.log(
            f"  could not move {r['category']}/{r['name']} -> {r['newCategory']}: {why}"
        )
    if not applied:
        return applied
    tmp = mf.with_name("manifest.json.tmp")
    with open(tmp, "w", encoding="utf-8", newline="") as fh:
        fh.write(new_text)
    os.replace(tmp, mf)
    for r in applied:
        job.log(f"  {r['name']}: {r['category']}  ->  {r['newCategory']}")
    run_cmd(job, ["git", "-C", rel, "add", "manifest.json"])
    rc, _, _ = git_out("diff", "--cached", "--quiet", cwd=rel)
    if rc != 0:
        run_cmd(
            job,
            [
                "git",
                "-C",
                rel,
                "commit",
                "-m",
                f"chore: move {len(applied)} mod file(s) to another category via admin",
            ],
        )
        run_cmd(job, ["git", "-C", rel, "push"])
    return applied


GET_ROUTES = {
    "/api/state": api_state,
    "/api/mod": api_mod,
    "/api/job": api_job,
    "/api/duplicates": api_duplicates,
    "/api/publish/preview": api_publish_preview,
}
POST_ROUTES = {
    "/api/mod/save": api_save_json,
    "/api/mod/set-meta": api_set_meta,
    "/api/bundle/inspect": api_bundle_inspect,
    "/api/mod/replace-preview": api_replace_preview,
    "/api/mod/delete": api_delete,
    "/api/mod/rename": api_rename,
    "/api/mods/bulk": api_bulk,
    "/api/mod/styles": api_styles,
    "/api/authors/save": api_authors,
    "/api/unqueue": api_unqueue,
    "/api/undo": api_undo,
}
JOB_ROUTES = {
    "/api/mod/add": job_add,
    "/api/mod/bulk-add": job_bulk_add,
    "/api/mod/add-styles": job_add_styles,
    "/api/mod/replace-file": job_replace_file,
    "/api/validate": job_validate,
    "/api/terrains/update": job_update_terrains,
    "/api/backgrounds/build": job_build_backgrounds,
    "/api/backgrounds/upload": job_upload_backgrounds,
    "/api/sync": job_sync,
    "/api/pipeline": job_pipeline,
    "/api/publish": job_publish,
}


def thumb_or_original(f, w):
    """-> (bytes, content-type); a cached webp of at most w px wide when Pillow is there, else the file itself"""
    ctype = IMG_TYPES[f.suffix.lower()]
    if 64 <= w <= 1600 and f.suffix.lower() != ".gif" and _has_pillow():
        try:
            import hashlib

            st = f.stat()
            key = hashlib.sha1(
                f"{f}|{st.st_mtime_ns}|{st.st_size}|{w}".encode()
            ).hexdigest()
            tp = APP.work / "thumbs" / (key + ".webp")
            if not tp.exists():
                from PIL import Image

                tp.parent.mkdir(parents=True, exist_ok=True)
                with Image.open(f) as im:
                    if getattr(im, "n_frames", 1) > 1 or im.width <= w:
                        return f.read_bytes(), ctype
                    im.thumbnail((w, 100000))
                    im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
                    tmp = tp.with_name(f"{key}.{threading.get_ident()}.tmp")
                    im.save(tmp, "WEBP", quality=80)
                os.replace(tmp, tp)
            return tp.read_bytes(), "image/webp"
        except Exception:  # noqa: BLE001
            pass
    return f.read_bytes(), ctype


class Handler(BaseHTTPRequestHandler):
    server_version = "d2pfx-admin"

    def log_message(self, *a):
        pass

    def _send(self, code, body, ctype="application/json; charset=utf-8", extra=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False)
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        if "Cache-Control" not in (extra or {}):
            self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _host_ok(self):
        return self.headers.get("Host", "").rsplit(":", 1)[0] in (
            "127.0.0.1",
            "localhost",
        )

    def _authed(self, q=None):
        tok = self.headers.get("X-Admin-Token") or ((q or {}).get("t") or [""])[0]
        return secrets.compare_digest(tok, APP.token)

    def do_GET(self):
        if not self._host_ok():
            return self._send(403, {"error": "forbidden"})
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path == "/":
            return self._send(
                200, PAGE.replace("__TOKEN__", APP.token), "text/html; charset=utf-8"
            )
        if not self._authed(q):
            return self._send(403, {"error": "forbidden"})
        if u.path == "/preview":
            try:
                cat, name = q["cat"][0], q["name"][0]
                f = (APP.previews / cat / name).resolve()
                if (
                    APP.previews.resolve() not in f.parents
                    or f.suffix.lower() not in IMG_TYPES
                    or not f.is_file()
                ):
                    raise FileNotFoundError
                body, ctype = thumb_or_original(f, int((q.get("w") or ["0"])[0] or 0))
                return self._send(
                    200, body, ctype, {"Cache-Control": "private, max-age=3600"}
                )
            except Exception:  # noqa: BLE001
                return self._send(404, {"error": "not found"})
        if u.path == "/upload-preview":
            try:
                f = APP.upload_path(q["id"][0])
                if f.suffix.lower() not in IMG_TYPES:
                    raise FileNotFoundError
                return self._send(
                    200,
                    f.read_bytes(),
                    IMG_TYPES[f.suffix.lower()],
                    {"Cache-Control": "private, max-age=3600"},
                )
            except Exception:  # noqa: BLE001
                return self._send(404, {"error": "not found"})
        fn = GET_ROUTES.get(u.path)
        if not fn:
            return self._send(404, {"error": "not found"})
        try:
            self._send(200, fn(q))
        except Exception as e:  # noqa: BLE001
            self._send(400, {"error": str(e)})

    def do_POST(self):
        if not self._host_ok() or not self._authed(parse_qs(urlparse(self.path).query)):
            return self._send(403, {"error": "forbidden"})
        u = urlparse(self.path)
        q = parse_qs(u.query)
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if u.path == "/api/upload":
                name = Path(q.get("name", ["file"])[0]).name or "file"
                uid = uuid.uuid4().hex
                d = APP.work / "uploads" / uid
                d.mkdir(parents=True)
                size = 0
                with open(d / name, "wb") as f:
                    while size < length:
                        chunk = self.rfile.read(min(1 << 20, length - size))
                        if not chunk:
                            break
                        f.write(chunk)
                        size += len(chunk)
                return self._send(200, {"id": uid, "name": name, "size": size})
            if length > 5_000_000:
                return self._send(413, {"error": "too large"})
            body = json.loads(self.rfile.read(length) or b"{}")
            if u.path in JOB_ROUTES:
                return self._send(200, {"job": start_job(JOB_ROUTES[u.path], body)})
            fn = POST_ROUTES.get(u.path)
            if not fn:
                return self._send(404, {"error": "not found"})
            self._send(200, fn(body))
        except Exception as e:  # noqa: BLE001
            self._send(400, {"error": str(e) or e.__class__.__name__})


# page

PAGE = r"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>D2PFX admin</title>
<meta name="theme-color" content="#141218">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded&display=block">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Google+Sans+Flex:opsz,wght@1..144,1..1000&display=swap">
<style>
/* tokens: same names and roles as the site (seed #7b00ff, tonal-spot) */
:root{color-scheme:dark;
--primary:#d3bbff;--on-primary:#3f008d;--primary-container:#5a00c6;--on-primary-container:#ebddff;
--secondary-container:#4b4358;--on-secondary-container:#e9ddf9;
--surface:#141218;--on-surface:#e6e0e9;--on-surface-variant:#cbc4d0;--outline:#948e9a;--outline-variant:#49454e;
--sc-low:#1d1b20;--sc:#211f24;--sc-high:#2b292f;--sc-highest:#36343a;
--error:#ffb4ab;--on-error:#690005;--ok:#7fdcb0;--warn:#f5b968;
--ease:cubic-bezier(.2,.8,.2,1)}
@media(prefers-color-scheme:light){:root{color-scheme:light;
--primary:#6c1fe0;--on-primary:#fff;--primary-container:#ebddff;--on-primary-container:#23005c;
--secondary-container:#e9ddf9;--on-secondary-container:#20182b;
--surface:#fef7ff;--on-surface:#1d1b20;--on-surface-variant:#4a454e;--outline:#7b757f;--outline-variant:#cbc4cf;
--sc-low:#f7f2fa;--sc:#f3edf7;--sc-high:#ece6f0;--sc-highest:#e6e0e9;
--error:#ba1a1a;--on-error:#fff;--ok:#0b6b49;--warn:#8a5100}}
*{box-sizing:border-box}
[hidden]{display:none!important}
html{scrollbar-color:var(--outline-variant) transparent}
body{margin:0;font:14px/1.5 "Google Sans Flex",Roboto,system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--surface);color:var(--on-surface)}
body.noscroll{overflow:hidden}
.ms{font-family:"Material Symbols Rounded";font-weight:400;font-style:normal;font-size:20px;line-height:1;letter-spacing:normal;text-transform:none;display:inline-block;white-space:nowrap;direction:ltr;font-feature-settings:"liga";-webkit-font-feature-settings:"liga";user-select:none;flex:none}
:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
html:not(.icons) .ms,html:not(.icons) .media.nopv::before{display:none}

/* app bar */
header{position:sticky;top:0;z-index:10;display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:12px 20px;background:color-mix(in srgb,var(--surface) 88%,transparent);backdrop-filter:blur(15px);-webkit-backdrop-filter:blur(15px)}
header h1{font-size:22px;font-weight:500;margin:0 10px 0 0;letter-spacing:-.01em}
.chip{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 12px;border-radius:99px;background:var(--sc-high);color:var(--on-surface-variant);font-size:12.5px;white-space:nowrap}
.chip .ms{font-size:16px}.chip.warn{color:var(--warn)}.chip.dry{background:var(--primary-container);color:var(--on-primary-container)}
.spacer{flex:1}

/* buttons */
button,.btn{font:inherit;font-weight:500;display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 20px;border:0;border-radius:99px;background:transparent;color:var(--primary);cursor:pointer;transition:background .2s var(--ease),box-shadow .2s var(--ease)}
button:hover,.btn:hover{background:color-mix(in srgb,var(--primary) 10%,transparent)}
.tonal{background:var(--secondary-container);color:var(--on-secondary-container)}
.tonal:hover{background:color-mix(in srgb,var(--on-secondary-container) 10%,var(--secondary-container))}
.filled{background:var(--primary);color:var(--on-primary)}
.filled:hover{background:color-mix(in srgb,var(--on-primary) 10%,var(--primary));box-shadow:0 2px 8px rgba(0,0,0,.3)}
.outlined{box-shadow:inset 0 0 0 1px var(--outline)}
.danger{color:var(--error);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--error) 45%,transparent)}
.danger:hover{background:color-mix(in srgb,var(--error) 12%,transparent)}
.sm{height:34px;padding:0 14px;font-size:13px}
.icon-btn{width:40px;padding:0;color:var(--on-surface-variant)}
button:disabled{opacity:.4;cursor:default;pointer-events:none}

/* layout */
#shell{display:grid;grid-template-columns:1fr;gap:20px;padding:8px 20px 40px;max-width:1760px;margin:0 auto;align-items:start}
#shell.has-panel{grid-template-columns:minmax(0,1fr) minmax(400px,540px)}
.toolbar{position:sticky;top:var(--hh,64px);z-index:5;display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:8px 0 14px;background:linear-gradient(var(--surface) 80%,transparent)}
.field{position:relative;display:flex;align-items:center;flex:1 1 260px;min-width:200px;height:48px;border-radius:99px;background:var(--sc-high);transition:box-shadow .2s}
.field:focus-within{box-shadow:inset 0 0 0 2px var(--primary)}
.field .ms{position:absolute;left:16px;color:var(--on-surface-variant);pointer-events:none}
.field input{width:100%;height:100%;padding:0 18px 0 46px;border:0;outline:0;background:none;color:inherit;font:inherit}
.field input::placeholder{color:var(--on-surface-variant)}
select{font:inherit;color:var(--on-surface);height:48px;padding:0 16px;border-radius:99px;border:0;background:var(--sc-high);max-width:220px;cursor:pointer}
.seg{display:flex;border-radius:99px;box-shadow:inset 0 0 0 1px var(--outline-variant);overflow:hidden}
.seg button{border-radius:0;height:46px;width:48px;padding:0;color:var(--on-surface-variant)}
.seg button[aria-pressed=true]{background:var(--secondary-container);color:var(--on-secondary-container)}
#count{color:var(--on-surface-variant);font-size:13px;padding:0 6px}

/* mod cards */
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:16px}
.rows{display:grid;grid-template-columns:repeat(auto-fill,minmax(380px,1fr));gap:10px}
.mcard{display:flex;flex-direction:column;border-radius:24px;background:var(--sc);overflow:hidden;cursor:pointer;content-visibility:auto;contain-intrinsic-size:auto 260px;transition:background .2s var(--ease),transform .2s var(--ease)}
.mcard:hover{background:color-mix(in srgb,var(--primary) 8%,var(--surface));transform:translateY(-2px)}
.mcard.sel{background:color-mix(in srgb,var(--primary-container) 45%,var(--surface));box-shadow:inset 0 0 0 2px var(--primary)}
.media{position:relative;aspect-ratio:16/10;background:var(--sc-high);overflow:hidden}
.media img{display:block;width:100%;height:100%;object-fit:cover}
.media.nopv::before{content:"image";font-family:"Material Symbols Rounded";font-size:40px;color:var(--outline);position:absolute;inset:0;display:grid;place-items:center;font-feature-settings:"liga"}
.badge{position:absolute;left:10px;bottom:10px;padding:2px 10px;border-radius:99px;background:rgba(20,18,24,.72);color:#fff;font-size:12px;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.mcard .body{padding:12px 16px 16px;min-width:0}
.mcard .t{font-size:16px;font-weight:500;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mcard .s{font-size:13px;color:var(--on-surface-variant);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rows .mcard{flex-direction:row;align-items:center;border-radius:20px;gap:6px;padding:6px}
.rows .media{width:136px;flex:none;border-radius:14px}
.rows .mcard .body{padding:4px 10px}
.rows .mcard:hover{transform:none}
.empty{grid-column:1/-1;text-align:center;color:var(--on-surface-variant);padding:64px 0}
.empty .ms{font-size:40px;display:block;margin:0 auto 8px}

/* side panel */
#panel{position:sticky;top:calc(var(--hh,64px) + 8px);max-height:calc(100vh - var(--hh,64px) - 24px);overflow:auto;border-radius:28px;background:var(--sc-low);padding:0 0 20px}
#panelBar{position:sticky;top:0;z-index:2;display:flex;justify-content:flex-end;align-items:flex-start;height:0;padding:0;pointer-events:none}
#panelBar button{pointer-events:auto;background:rgba(20,18,24,.6);color:#fff;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);margin:10px 10px 0 0}
.hero{aspect-ratio:16/9;background:var(--sc-high)}
.hero img{width:100%;height:100%;object-fit:cover;display:block}
.hero .ph{height:100%;display:grid;place-items:center;color:var(--outline)}.hero .ph .ms{font-size:44px}
.head{padding:16px 20px 4px}.head h2{margin:0 0 8px;font-size:24px;font-weight:500;line-height:1.25}
.chips{display:flex;gap:6px;flex-wrap:wrap}
.sect{margin:14px 14px 0;padding:14px 16px 16px;border-radius:20px;background:var(--sc)}
.sect h3{display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:15px;font-weight:500}
.sect h3 .ms{color:var(--primary);font-size:20px}
.ref{display:flex;gap:12px;align-items:center;padding:8px 0}
.ref+.ref{border-top:1px solid var(--outline-variant)}
.ref .grow{flex:1;min-width:0;word-break:break-all}
.ref .grow small{display:block;color:var(--on-surface-variant)}
.thumb{width:112px;height:64px;flex:none;object-fit:cover;border-radius:12px;background:var(--sc-high)}
div.thumb{display:grid;place-items:center;color:var(--outline)}
.muted{color:var(--on-surface-variant)}.ok{color:var(--ok)}.bad{color:var(--error)}
.loading{padding:48px;text-align:center;color:var(--on-surface-variant)}
.danger-zone{background:color-mix(in srgb,var(--error) 8%,var(--sc))}.danger-zone h3 .ms{color:var(--error)}

/* forms */
label{display:block;font-size:13px;color:var(--on-surface-variant);margin:12px 0 4px}
label.chk{display:flex;gap:10px;align-items:flex-start;color:var(--on-surface);margin:12px 0 4px;cursor:pointer}
input[type=checkbox]{accent-color:var(--primary);width:18px;height:18px;margin:1px 0 0;flex:none}
input[type=text]{font:inherit;width:100%;height:46px;padding:0 16px;border-radius:14px;border:0;background:var(--sc-high);color:inherit;outline:0}
textarea{font:12.5px/1.5 ui-monospace,Menlo,Consolas,monospace;width:100%;min-height:240px;padding:12px 14px;border-radius:14px;border:0;background:var(--sc-high);color:inherit;outline:0;resize:vertical}
input[type=text]:focus,textarea:focus,select:focus{box-shadow:inset 0 0 0 2px var(--primary)}
input[type=color]{width:56px;height:46px;padding:4px;border:0;border-radius:14px;background:var(--sc-high);cursor:pointer}
input[type=file]{font:inherit;color:var(--on-surface-variant);max-width:100%}
input[type=file]::file-selector-button{font:inherit;font-weight:500;height:34px;padding:0 14px;margin-right:12px;border:0;border-radius:99px;background:var(--secondary-container);color:var(--on-secondary-container);cursor:pointer}
.row{display:flex;gap:8px;align-items:center}.row>*{flex:1}.row>.fit{flex:none}
.style-row{border-radius:16px;padding:4px 14px 14px;margin-top:10px;background:var(--sc-high)}
.style-row input[type=text],.style-row input[type=color]{background:var(--sc)}
.pvthumb{display:block;width:100%;max-width:260px;aspect-ratio:16/10;object-fit:cover;border-radius:14px;margin-top:8px}
.note{display:flex;gap:10px;background:var(--sc-high);padding:12px 14px;border-radius:14px;margin:12px 0;font-size:13px;color:var(--on-surface-variant)}
.note .ms{color:var(--primary)}
.addhead{padding:20px 20px 0}.addhead h2{margin:0;font-size:24px;font-weight:500}
#add .sect{margin-top:12px}

/* pickers, bundle rows */
.pick{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 8px}
.pchip{display:inline-flex;align-items:center;gap:4px;height:32px;padding:0 12px;border-radius:8px;background:var(--sc-high);color:var(--on-surface-variant);font-size:13px;font-weight:500;box-shadow:inset 0 0 0 1px var(--outline-variant)}
button.pchip{cursor:pointer}
.pchip.on{background:var(--secondary-container);color:var(--on-secondary-container);box-shadow:none}
.pchip.new{box-shadow:inset 0 0 0 1px var(--warn)}
.pchip .ms{font-size:16px}
.pchip button{height:22px;width:22px;padding:0;margin:0 -6px 0 2px;border-radius:50%;font-size:16px;line-height:1;color:inherit}
details.adv{margin-top:10px}details.adv summary{cursor:pointer;color:var(--on-surface-variant)}
.bitem{display:flex;gap:12px;align-items:center}
.bthumb{width:72px;aspect-ratio:16/10;object-fit:cover;border-radius:10px;flex:none;background:var(--sc)}
.style-row small{display:block}
.style-row small.bad{display:inline}

/* log sheet, dialog, snackbar */
#log{position:fixed;left:0;right:0;bottom:0;max-height:45vh;background:var(--sc-highest);color:var(--on-surface);border-radius:28px 28px 0 0;display:none;z-index:30;box-shadow:0 -4px 24px rgba(0,0,0,.35)}
#log pre{margin:0;padding:4px 24px 20px;overflow:auto;max-height:calc(45vh - 56px);font:12.5px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap}
#log .bar{display:flex;justify-content:space-between;align-items:center;padding:10px 12px 6px 24px;font-weight:500}
dialog{border:0;border-radius:28px;background:var(--sc-high);color:var(--on-surface);max-width:560px;width:92%;padding:24px}
dialog::backdrop{background:rgba(0,0,0,.55)}
dialog h2{margin:0 0 12px;font-size:24px;font-weight:500}
dialog a{color:var(--primary)}
#snacks{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);display:grid;gap:8px;z-index:40;width:min(92vw,520px)}
.snack{background:var(--on-surface);color:var(--surface);padding:12px 18px;border-radius:14px;white-space:pre-line;box-shadow:0 4px 16px rgba(0,0,0,.35)}

@media(max-width:900px){
 header,.toolbar{position:static}
 #shell.has-panel{grid-template-columns:1fr}
 #panel{position:fixed;inset:0;max-height:none;border-radius:0;z-index:20}
 .grid{grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px}
 .rows{grid-template-columns:1fr}
}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}

/* ====================================================================
   Material 3 Expressive layer: more colour, bigger and bouncier shapes,
   spring motion, shape morphing, bolder type. Overrides the base above.
   ==================================================================== */
:root{
--tertiary:#efb8c8;--tertiary-container:#633b48;--on-tertiary-container:#ffd8e4;
--spring:cubic-bezier(.34,1.45,.64,1);--fade:cubic-bezier(.2,0,0,1);
--r-xl:32px;--r-lg:28px;--r-md:20px;--r-sm:14px}
@supports (transition-timing-function:linear(0,1)){:root{--spring:linear(0,0.099,0.312,0.546,0.748,0.897,0.993,1.044,1.062,1.061,1.049,1.034,1.02,1.01,1.002,0.998,0.996,0.996,0.997,0.998,0.998,0.999,1,1,1,1,1,1,1,1,1)}}
@media(prefers-color-scheme:light){:root{--tertiary:#7d5260;--tertiary-container:#ffd8e4;--on-tertiary-container:#31111d}}
body{font-optical-sizing:auto;letter-spacing:.005em}
::selection{background:var(--primary-container);color:var(--on-primary-container)}

/* shape-morphing buttons: pill at rest, squarer on press, springy */
button,.btn{height:44px;padding:0 22px;font-weight:600;transition:background .2s var(--fade),box-shadow .2s var(--fade),border-radius .45s var(--spring),transform .45s var(--spring),color .2s}
button:active:not(:disabled),.btn:active{border-radius:14px;transform:scale(.97)}
.sm{height:36px;padding:0 16px}
.filled{box-shadow:0 1px 3px rgba(0,0,0,.25)}
.icon-btn{width:44px;height:44px;border-radius:16px}
.icon-btn:hover{border-radius:50%}

/* app bar */
header{padding:14px 24px;gap:10px;background:color-mix(in srgb,var(--surface) 82%,transparent)}
.brand{display:flex;align-items:center;gap:12px;margin-right:6px}
.logo{width:46px;height:46px;display:grid;place-items:center;background:var(--primary);color:var(--on-primary);border-radius:42% 58% 55% 45%/55% 45% 58% 42%;transition:border-radius 1.2s var(--spring),transform 1.2s var(--spring)}
.logo:hover{border-radius:58% 42% 45% 55%/45% 58% 42% 55%;transform:rotate(-8deg) scale(1.06)}
.logo .ms{font-size:26px}
header h1{display:flex;flex-direction:column;margin:0;font-size:24px;line-height:1;font-weight:700;letter-spacing:-.02em}
header h1 small{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--on-surface-variant);margin-top:4px}
.chip{height:32px;padding:0 14px;font-weight:500;border-radius:12px}
.chip.warn{background:color-mix(in srgb,var(--warn) 18%,var(--sc-high))}
.chip.dry{border-radius:99px}
#changes{cursor:pointer;transition:border-radius .4s var(--spring),background .2s}
#changes:hover{border-radius:99px}
.group{display:flex;gap:2px}
.group>button{border-radius:8px;padding:0 16px;transition:border-radius .45s var(--spring),background .2s,transform .45s var(--spring)}
.group>button:first-child{border-radius:99px 8px 8px 99px}
.group>button:last-child{border-radius:8px 99px 99px 8px}
.group>button:hover:not(:disabled){border-radius:99px}
.group>button:active:not(:disabled){border-radius:12px}
#bPublish{height:48px;padding:0 24px;font-size:15px;box-shadow:0 2px 8px color-mix(in srgb,var(--primary) 40%,transparent)}
.count{display:inline-grid;place-items:center;min-width:22px;height:22px;padding:0 6px;border-radius:99px;background:var(--on-primary);color:var(--primary);font-size:12px;font-weight:700}

/* toolbar, search, filter chips */
.toolbar{gap:10px 12px;padding:10px 0 12px}
.field{height:56px;background:var(--sc-high);border-radius:99px;flex:1 1 300px}
.field .ms{left:20px;font-size:22px}
.field input{padding:0 22px 0 54px;font-size:15px}
.field:focus-within{box-shadow:inset 0 0 0 2px var(--primary);background:var(--sc-highest)}
.seg{gap:2px;box-shadow:none;border-radius:99px;overflow:visible}
.seg button{height:56px;width:56px;border-radius:8px;background:var(--sc-high)}
.seg button:first-child{border-radius:99px 8px 8px 99px}
.seg button:last-child{border-radius:8px 99px 99px 8px}
.seg button[aria-pressed=true]{background:var(--primary);color:var(--on-primary);border-radius:99px}
#count{font-weight:600;font-size:13px;padding:0 4px}
#tAdd{height:56px;padding:0 28px;font-size:15px;background:var(--primary-container);color:var(--on-primary-container);border-radius:20px;box-shadow:0 3px 10px rgba(0,0,0,.25)}
#tAdd:hover{border-radius:99px;background:color-mix(in srgb,var(--on-primary-container) 8%,var(--primary-container))}
#tBulk{height:56px;background:var(--tertiary-container);color:var(--on-tertiary-container);border-radius:20px}
#tBulk:hover{border-radius:99px;background:color-mix(in srgb,var(--on-tertiary-container) 8%,var(--tertiary-container))}
.chipbar{flex:0 0 100%;display:flex;gap:8px;overflow-x:auto;padding:2px 2px 4px;scrollbar-width:none}
.chipbar::-webkit-scrollbar{display:none}
.fchip{flex:none;height:38px;padding:0 16px;border-radius:12px;background:var(--sc-high);color:var(--on-surface-variant);box-shadow:inset 0 0 0 1px var(--outline-variant)}
.fchip .n{font-size:12px;font-weight:600;padding:1px 8px;border-radius:99px;background:color-mix(in srgb,var(--on-surface) 9%,transparent)}
.fchip:hover{border-radius:99px}
.fchip.on{background:var(--secondary-container);color:var(--on-secondary-container);box-shadow:none;border-radius:99px}
.fchip .ms{font-size:18px;margin-left:-4px}

/* cards: big radius that morphs, staggered spring entrance */
.grid{grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:18px}
.mcard{border-radius:var(--r-lg);background:var(--sc-low);box-shadow:inset 0 0 0 1px var(--outline-variant);transition:border-radius .5s var(--spring),transform .5s var(--spring),background .25s var(--fade),box-shadow .25s}
.mcard:hover{border-radius:var(--r-md);transform:translateY(-4px);background:color-mix(in srgb,var(--primary) 10%,var(--sc-low));box-shadow:0 8px 20px rgba(0,0,0,.28)}
.mcard:active{transform:scale(.97);border-radius:var(--r-sm)}
.mcard.sel{border-radius:var(--r-sm);background:color-mix(in srgb,var(--primary-container) 55%,var(--surface));box-shadow:inset 0 0 0 2px var(--primary)}
.mcard .media{margin:8px 8px 0;border-radius:calc(var(--r-lg) - 8px);transition:border-radius .5s var(--spring)}
.mcard:hover .media{border-radius:calc(var(--r-md) - 6px)}
.mcard.sel .media{border-radius:8px}
.media img{transition:transform .7s var(--spring)}
.mcard:hover .media img{transform:scale(1.06)}
.mcard .body{padding:12px 18px 16px}
.mcard .t{font-size:16px;font-weight:600}
.badge{background:var(--tertiary-container);color:var(--on-tertiary-container);font-weight:600;backdrop-filter:none;-webkit-backdrop-filter:none;padding:3px 12px}
.anim .mcard{animation:rise .6s var(--spring) both;animation-delay:calc(var(--i,0)*28ms)}
@keyframes rise{from{opacity:0;transform:translateY(22px) scale(.92)}}
.rows .mcard{border-radius:var(--r-md);padding:6px}
.rows .media{margin:0;border-radius:16px}
.rows .mcard:hover{transform:translateX(3px)}
.skel .media,.skel .t,.skel .s{background:linear-gradient(100deg,var(--sc-high) 30%,var(--sc-highest) 50%,var(--sc-high) 70%) 0 0/300% 100%;animation:shimmer 1.4s linear infinite;border-radius:12px}
.skel{box-shadow:none;pointer-events:none}
.skel .t{height:18px;width:70%;margin-bottom:8px}.skel .s{height:13px;width:40%}
@keyframes shimmer{to{background-position:-300% 0}}
.empty{font-size:15px}.empty .ms{font-size:56px;color:var(--primary)}

/* side panel */
#panel{border-radius:var(--r-xl);background:var(--sc-low);box-shadow:inset 0 0 0 1px var(--outline-variant);scrollbar-width:thin}
#panel:not([hidden]){animation:panelIn .55s var(--spring)}
@keyframes panelIn{from{opacity:0;transform:translateX(28px) scale(.97)}}
#panelBar button{width:44px;height:44px;border-radius:16px}
#panelBar button:hover{border-radius:50%;background:rgba(20,18,24,.8)}
.hero{margin:10px 10px 0;border-radius:calc(var(--r-xl) - 10px);overflow:hidden}
.head{padding:18px 24px 6px}.head h2,.addhead h2{font-size:28px;font-weight:700;letter-spacing:-.015em;line-height:1.15}
.addhead{padding:24px 24px 4px}
.sect{margin:12px 12px 0;padding:16px 18px 18px;border-radius:var(--r-lg);background:var(--sc)}
.sect h3,.sect>summary{display:flex;align-items:center;gap:12px;margin:0 0 10px;font-size:16px;font-weight:600}
.sect h3 .ms,.sect>summary>.ms{display:grid;place-items:center;width:36px;height:36px;font-size:20px;border-radius:12px;background:var(--primary-container);color:var(--on-primary-container);transition:border-radius .5s var(--spring)}
.sect:hover h3 .ms,.sect:hover>summary>.ms{border-radius:50%}
details.sect>summary{list-style:none;cursor:pointer;margin:0;user-select:none}
details.sect>summary::-webkit-details-marker{display:none}
details.sect>summary::after{content:"expand_more";font-family:"Material Symbols Rounded";font-feature-settings:"liga";font-size:24px;margin-left:auto;color:var(--on-surface-variant);transition:transform .5s var(--spring)}
html:not(.icons) details.sect>summary::after{display:none}
details.sect[open]>summary{margin-bottom:10px}
details.sect[open]>summary::after{transform:rotate(180deg)}
.danger-zone h3 .ms,.danger-zone>summary>.ms{background:color-mix(in srgb,var(--error) 25%,var(--sc));color:var(--error)}
.ref+.ref{border-top:0}
.ref{padding:10px;margin:0 -10px;border-radius:16px;transition:background .2s}
.ref:hover{background:var(--sc-high)}
.thumb{border-radius:14px}
.note{border-radius:var(--r-md);padding:14px 16px;background:color-mix(in srgb,var(--primary-container) 35%,var(--sc-high))}
.note .ms{color:var(--primary)}
.pchip{height:36px;padding:0 14px;border-radius:12px;transition:border-radius .45s var(--spring),background .2s,transform .45s var(--spring)}
button.pchip:hover{border-radius:99px}
button.pchip:active{transform:scale(.95)}
.pchip.on{border-radius:99px}
.pchip button{width:24px;height:24px;border-radius:50%}
.pchip.new{background:color-mix(in srgb,var(--warn) 18%,var(--sc-high))}
.style-row{border-radius:var(--r-md);background:var(--sc-high);padding:4px 16px 16px}
.bthumb{border-radius:12px;width:84px}

/* forms: switches, checkboxes, fields, drop-zones */
label{font-weight:500;letter-spacing:.01em}
input[type=text],textarea{border-radius:16px;height:52px;padding:0 18px;background:var(--sc-high);transition:box-shadow .2s,background .2s}
textarea{height:auto;padding:14px 16px;border-radius:16px}
input[type=text]:focus,textarea:focus{background:var(--sc-highest)}
.sect select,dialog select{height:52px;border-radius:16px;padding:0 16px;width:100%}
input[type=color]{width:60px;height:52px;border-radius:16px;transition:border-radius .45s var(--spring)}
input[type=color]:hover{border-radius:50%}
input[type=file]{display:block;width:100%;padding:16px;border:2px dashed var(--outline-variant);border-radius:var(--r-md);background:transparent;transition:border-color .2s,background .2s,border-radius .45s var(--spring)}
input[type=file]:hover{border-color:var(--primary);background:color-mix(in srgb,var(--primary) 7%,transparent);border-radius:var(--r-sm)}
input[type=file]::file-selector-button{height:38px;padding:0 18px;font-weight:600}
label.chk{align-items:center;gap:14px;margin:14px 0 4px;line-height:1.4}
label.chk>input[type=checkbox]:not(.tz){-webkit-appearance:none;appearance:none;flex:none;position:relative;width:52px;height:32px;margin:0;border-radius:99px;background:var(--sc-highest);box-shadow:inset 0 0 0 2px var(--outline);cursor:pointer;transition:background .25s var(--fade),box-shadow .25s var(--fade)}
label.chk>input[type=checkbox]:not(.tz)::before{content:"";position:absolute;left:8px;top:8px;width:16px;height:16px;border-radius:50%;background:var(--outline);transition:left .5s var(--spring),top .5s var(--spring),width .5s var(--spring),height .5s var(--spring),background .2s}
label.chk>input[type=checkbox]:not(.tz):checked{background:var(--primary);box-shadow:inset 0 0 0 2px var(--primary)}
label.chk>input[type=checkbox]:not(.tz):checked::before{left:24px;top:4px;width:24px;height:24px;background:var(--on-primary)}
label.chk:active>input[type=checkbox]:not(.tz)::before{width:28px;height:28px;top:2px}
label.chk:active>input[type=checkbox]:not(.tz):checked::before{left:21px}
input.tz{-webkit-appearance:none;appearance:none;position:relative;width:24px;height:24px;margin:0;border-radius:8px;box-shadow:inset 0 0 0 2px var(--outline);cursor:pointer;transition:background .2s,border-radius .4s var(--spring)}
input.tz:checked{background:var(--primary);box-shadow:none;border-radius:50%}
input.tz:checked::after{content:"";position:absolute;left:8px;top:4px;width:5px;height:10px;border:solid var(--on-primary);border-width:0 2.5px 2.5px 0;transform:rotate(45deg)}
input.tz:disabled{opacity:.38;cursor:default}
#add>div:last-child,#bulk>div:last-child{display:contents}
#add .note,#bulk .note{margin:12px 12px 0}
#aGo,#bGo{position:sticky;bottom:14px;z-index:3;width:calc(100% - 24px);height:60px;margin:14px 12px 0;font-size:16px;border-radius:22px;box-shadow:0 6px 18px color-mix(in srgb,var(--primary) 45%,transparent),0 2px 6px rgba(0,0,0,.3)}
#aGo:hover:not(:disabled),#bGo:hover:not(:disabled){border-radius:99px}
#aGo:disabled,#bGo:disabled{box-shadow:none}
#bSave,#eMetaSave,#sGo{border-radius:18px}

/* log: bottom sheet with a wavy progress indicator */
#log{border-radius:var(--r-xl) var(--r-xl) 0 0;background:var(--sc-highest);max-width:1100px;left:50%;right:auto;width:100%;transform:translateX(-50%);overflow:hidden}
#log[style*="block"]{animation:sheetUp .55s var(--spring)}
@keyframes sheetUp{from{transform:translate(-50%,40%);opacity:0}}
#log::before{content:"";display:block;width:36px;height:4px;border-radius:99px;margin:10px auto 0;background:var(--outline)}
#log .bar{padding:6px 12px 6px 24px;font-size:16px;font-weight:600}
#logTitle{display:flex;align-items:center;gap:10px}
#logTitle::before{font-family:"Material Symbols Rounded";font-feature-settings:"liga";font-size:24px;font-weight:400;line-height:1;content:"terminal";color:var(--on-surface-variant)}
html:not(.icons) #logTitle::before{display:none}
#log.busy #logTitle::before{content:"progress_activity";color:var(--primary);animation:spin 1s linear infinite}
#log.ok #logTitle::before{content:"check_circle";color:var(--ok)}
#log.fail #logTitle::before{content:"error";color:var(--error)}
@keyframes spin{to{transform:rotate(360deg)}}
.wave{display:none;height:10px;margin:0 24px 6px;background:var(--primary);-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='10' viewBox='0 0 28 10'%3E%3Cpath d='M0 5Q7 -1 14 5T28 5' fill='none' stroke='black' stroke-width='3' stroke-linecap='round'/%3E%3C/svg%3E") 0 0/28px 10px repeat-x;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='10' viewBox='0 0 28 10'%3E%3Cpath d='M0 5Q7 -1 14 5T28 5' fill='none' stroke='black' stroke-width='3' stroke-linecap='round'/%3E%3C/svg%3E") 0 0/28px 10px repeat-x;animation:wave 1s linear infinite}
#log.busy .wave{display:block}
@keyframes wave{to{-webkit-mask-position:28px 0;mask-position:28px 0}}
#log pre{padding:6px 24px 22px;max-height:calc(45vh - 80px)}

/* dialogs, snackbars, drop overlay */
dialog{border-radius:var(--r-xl);padding:28px;background:var(--sc-high);box-shadow:0 12px 40px rgba(0,0,0,.45)}
dialog[open]{animation:pop .5s var(--spring)}
dialog[open]::backdrop{animation:fadeIn .3s var(--fade)}
@keyframes pop{from{opacity:0;transform:scale(.86) translateY(16px)}}
@keyframes fadeIn{from{opacity:0}}
dialog h2{font-size:28px;font-weight:700;letter-spacing:-.015em;margin-bottom:14px}
dialog p{margin:0 0 6px;color:var(--on-surface-variant);font-size:15px;line-height:1.5;white-space:pre-line}
dialog::backdrop{backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}
.dactions{display:flex;gap:8px;justify-content:flex-end;margin-top:24px}
.filled.dng{background:var(--error);color:var(--on-error)}
.snack{display:flex;align-items:flex-start;gap:12px;padding:14px 20px;border-radius:var(--r-md);font-weight:500;cursor:pointer;animation:snackIn .55s var(--spring);transition:opacity .25s,transform .25s}
.snack.err{background:var(--error);color:var(--on-error)}
.snack.out{opacity:0;transform:translateY(10px) scale(.96)}
@keyframes snackIn{from{opacity:0;transform:translateY(24px) scale(.9)}}
#drop{position:fixed;inset:0;z-index:60;display:grid;place-items:center;pointer-events:none;opacity:0;background:color-mix(in srgb,var(--surface) 70%,transparent);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);transition:opacity .25s}
#drop.on{opacity:1}
#drop>div{display:flex;flex-direction:column;align-items:center;gap:10px;padding:48px 72px;border-radius:44px;border:3px dashed var(--primary);background:var(--primary-container);color:var(--on-primary-container);font-size:20px;font-weight:700;transform:scale(.9);transition:transform .6s var(--spring)}
#drop.on>div{transform:scale(1)}
#drop .ms{font-size:56px}
#drop small{font-size:14px;font-weight:500;opacity:.8}

@media(max-width:1100px){.group .lbl{display:none}.group>button{padding:0 14px}}
@media(max-width:900px){
 header{position:sticky}
 .toolbar{position:sticky}
 #panel{border-radius:0;box-shadow:none}
 .grid{grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px}
 #tAdd,#tBulk{height:52px;padding:0 20px}
 #drop>div{padding:32px 40px}
}
@media(max-width:640px){header{padding:10px 14px}.toolbar{gap:8px}.seg button{width:48px;height:52px}.field{height:52px}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important;animation:none!important}}
/* no icon font -> never show ligature names as text */
html:not(.icons) .sect h3 .ms,html:not(.icons) .sect>summary>.ms,html:not(.icons) #drop .ms,html:not(.icons) .logo .ms{display:none}

/* perf: no blur over the scrolling grid, no radius animation on clipped images, no retained animation layers */
header{-webkit-backdrop-filter:none;backdrop-filter:none;background:color-mix(in srgb,var(--surface) 95%,transparent)}
dialog::backdrop,#drop{-webkit-backdrop-filter:none;backdrop-filter:none}
dialog::backdrop{background:rgba(0,0,0,.55)}
.mcard .media,.mcard:hover .media,.mcard.sel .media{transition:none;border-radius:calc(var(--r-lg) - 8px)}
.mcard:hover .media img{transform:none}
.mcard:hover{box-shadow:0 4px 12px rgba(0,0,0,.25)}
.anim .mcard{animation-fill-mode:backwards}
.hrow{display:flex;align-items:flex-start;gap:10px}.hrow h2{flex:1;min-width:0;margin:0 0 8px;overflow-wrap:anywhere}

/* v2: solid surfaces only (no blur, no translucency), cheaper hover, layout fix */
:root{--scrim:#0b090e}
@media(prefers-color-scheme:light){:root{--scrim:#cfc8d6}}
header{background:var(--surface);-webkit-backdrop-filter:none;backdrop-filter:none}
.toolbar{background:var(--surface)}
button:hover,.btn:hover{background:var(--sc-high)}
.danger{box-shadow:inset 0 0 0 1px var(--error)}
.danger:hover{background:var(--sc-high)}
.badge{background:var(--tertiary-container);color:var(--on-tertiary-container);-webkit-backdrop-filter:none;backdrop-filter:none}
#panelBar button{background:var(--sc-highest);color:var(--on-surface);-webkit-backdrop-filter:none;backdrop-filter:none}
#panelBar button:hover{background:var(--primary-container);color:var(--on-primary-container)}
.fchip .n{background:var(--sc-highest)}
.fchip.on .n{background:var(--primary-container);color:var(--on-primary-container)}
input[type=file]:hover{background:var(--sc-high)}
dialog::backdrop{background:var(--scrim);-webkit-backdrop-filter:none;backdrop-filter:none}
dialog[open]::backdrop{animation:none}
#drop{background:var(--scrim);-webkit-backdrop-filter:none;backdrop-filter:none}
.skel .media,.skel .t,.skel .s{background:var(--sc-high);animation:none}
/* layout: a long chip row must never widen the page (it pushed Add mod / Bulk upload off screen) */
#shell{grid-template-columns:minmax(0,1fr)}
#shell.has-panel{grid-template-columns:minmax(0,1fr) minmax(400px,540px)}
#browse{min-width:0}
.toolbar{min-width:0}.toolbar>*{min-width:0}
.chipbar{width:100%;max-width:100%;min-width:0;overscroll-behavior-x:contain}
#tAdd,#tBulk{flex:none}
/* perf: cards only move, nothing repaints a clipped radius on hover; no entrance animation past the first screen */
.mcard{transition:transform .2s ease-out,background .15s,box-shadow .15s}
.mcard:hover{border-radius:var(--r-lg);transform:translateY(-3px);background:var(--sc);box-shadow:0 4px 10px rgba(0,0,0,.22)}
.mcard:active{border-radius:var(--r-lg);transform:none}
.mcard.sel{border-radius:var(--r-lg)}
.anim .mcard:nth-child(n+19){animation:none}
.rows .mcard:hover{transform:none}
.group>button,.fchip,.pchip,#changes{transition:background .15s,transform .2s ease-out}
.logo,.logo:hover{transition:none}

/* v3: selection, duplicates, publish preview, styles editor, authors (solid colours only) */
.mcard .cb{position:absolute;left:10px;top:10px;z-index:2;width:30px;height:30px;border-radius:10px;display:none;place-items:center;background:var(--sc-highest);color:var(--sc-highest);box-shadow:inset 0 0 0 2px var(--outline);cursor:pointer;transition:border-radius .3s var(--spring),background .15s}
.mcard .cb .ms{font-size:20px}
.mcard:hover .cb,body.selmode .cb,.mcard.picked .cb{display:grid}
.mcard .cb:hover{border-radius:50%}
.mcard.picked{background:var(--tertiary-container);box-shadow:inset 0 0 0 3px var(--tertiary)}
.mcard.picked .t,.mcard.picked .s{color:var(--on-tertiary-container)}
.mcard.picked .cb{background:var(--tertiary);color:var(--on-primary);box-shadow:none;border-radius:50%}
html:not(.icons) .cb .ms{display:none}
#selBar{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:25;display:flex;gap:6px;align-items:center;justify-content:center;flex-wrap:wrap;padding:8px 8px 8px 22px;border-radius:32px;background:var(--sc-highest);box-shadow:0 8px 24px rgba(0,0,0,.35),inset 0 0 0 1px var(--outline-variant);max-width:calc(100vw - 24px);animation:pop .45s var(--spring)}
#selBar .cnt{font-weight:700;margin-right:6px;white-space:nowrap}
#selBar button{height:40px}
#selBar .sep{width:1px;height:24px;background:var(--outline-variant);margin:0 4px}
body.selmode #list{padding-bottom:84px}
dialog.wide{max-width:820px}
dialog .sect.inl{margin:12px 0 0}
dialog select{margin-bottom:6px}
.dlist,.pvlist{max-height:52vh;overflow:auto;padding-right:4px}
.pvlist{max-height:40vh}
.chips{display:flex;gap:6px;flex-wrap:wrap}
.pvi{border-radius:18px;background:var(--sc);margin-top:8px;overflow:hidden}
.pvi>summary{display:flex;gap:12px;align-items:center;padding:10px 14px;cursor:pointer;list-style:none}
.pvi>summary::-webkit-details-marker{display:none}
.pvi:hover{background:var(--sc-high)}
.pvt{width:72px;height:45px;border-radius:10px;overflow:hidden;flex:none;background:var(--sc-high)}
.pvt img{width:100%;height:100%;object-fit:cover;display:block}
.pvn{display:grid;place-items:center;height:100%;color:var(--on-surface-variant)}
.pvi .grow,.arow .grow,.srow .grow{flex:1;min-width:0}
.pvi small,.arow small{display:block;color:var(--on-surface-variant);overflow:hidden;text-overflow:ellipsis}
.pvi small.det{color:var(--on-surface)}
.diff{margin:0;padding:12px 16px;overflow:auto;max-height:260px;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;white-space:pre;background:var(--sc-high)}
.df-a{color:var(--ok)}.df-d{color:var(--error)}.df-h{color:var(--on-surface-variant)}
.kd-added{background:var(--primary-container);color:var(--on-primary-container)}
.kd-changed{background:var(--secondary-container);color:var(--on-secondary-container)}
.kd-removed{background:color-mix(in srgb,var(--error) 22%,var(--sc));color:var(--error)}
.kd-renamed,.kd-moved{background:var(--tertiary-container);color:var(--on-tertiary-container)}
.srow{display:flex;align-items:center;gap:8px;padding:8px;border-radius:16px;background:var(--sc-high);margin-top:8px}
.srow.dragging,.srow.gone{opacity:.5}
.srow.gone .sl{text-decoration:line-through}
.grip{cursor:grab;color:var(--on-surface-variant);display:grid;place-items:center;width:28px;flex:none;touch-action:none}
.sthumb{width:64px;height:40px;border-radius:10px;object-fit:cover;background:var(--sc);flex:none;display:block}
.srow .sl{flex:1;min-width:0;height:44px;background:var(--sc)}
.srow input[type=color]{width:48px;height:44px;background:var(--sc);flex:none}
.srow .icon-btn{width:36px;height:36px;flex:none;padding:0}
.arow{border-radius:20px;background:var(--sc);margin:8px 12px 0}
.arow>summary{display:flex;align-items:center;gap:12px;padding:10px 14px;cursor:pointer;list-style:none}
.arow>summary::-webkit-details-marker{display:none}
.arow:hover{background:var(--sc-high)}
.arow[open]{background:var(--sc-high)}
.av{width:40px;height:40px;border-radius:14px;background:var(--primary-container);color:var(--on-primary-container);display:grid;place-items:center;font-weight:700;flex:none}
.arow[open] .av{border-radius:50%}
.abody{padding:0 16px 16px}
.abody .row{margin-top:2px}
.abody input[type=text]{background:var(--sc)}
.amods{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px;margin-top:8px;max-height:240px;overflow:auto}
.amod{cursor:pointer;border-radius:12px;overflow:hidden;background:var(--sc);font-size:12px}
.amod:hover{background:var(--primary-container)}
.amod img{width:100%;aspect-ratio:16/10;object-fit:cover;display:block}
.amn{padding:4px 8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#authors .field{background:var(--sc-high)}
dialog input[type=text],dialog input[type=search]{background:var(--sc-highest)}
#shell.has-panel .field{flex-basis:160px}
#shell.has-panel #count{display:none}
@media(max-width:640px){#selBar .lbl{display:none}#selBar{padding-left:14px}}
</style></head><body>
<header>
  <div class="brand"><div class="logo" aria-hidden="true"><span class="ms">extension</span></div><h1>D2PFX<small>admin</small></h1></div>
  <span class="chip" id="branch"></span><span class="chip dry" id="dry" hidden>DRY-RUN: GitHub is not touched</span>
  <span class="chip" id="changes" role="button" tabindex="0" title="Review and publish"></span><span class="chip warn" id="pending" hidden></span>
  <span class="spacer"></span>
  <div class="group" role="group" aria-label="Tools">
    <button class="tonal" id="bSync" title="Pull the latest changes (git pull)"><span class="ms">sync</span><span class="lbl">Sync</span></button>
    <button class="tonal" id="bTerrains" title="Update terrains"><span class="ms">landscape</span><span class="lbl">Terrains</span></button>
    <button class="tonal" id="bBackgrounds" title="Update backgrounds"><span class="ms">wallpaper</span><span class="lbl">Backgrounds</span></button>
    <button class="tonal" id="bValidate" title="Validate the data"><span class="ms">task_alt</span><span class="lbl">Validate</span></button>
    <button class="tonal" id="bUndo" title="Restore the previous mods.json"><span class="ms">undo</span><span class="lbl">Undo</span></button>
  </div>
  <button class="filled" id="bPublish" title="Commit and push local changes"><span class="ms">cloud_upload</span><span class="lbl">Publish</span><span class="count" id="pubN" hidden></span></button>
</header>
<main id="shell">
  <section id="browse">
    <div class="toolbar">
      <label class="field" aria-label="Search mods"><span class="ms">search</span><input type="search" id="q" placeholder="Search mods…  ( / )" autocomplete="off"></label>
      <select id="cat" aria-label="Category" hidden></select>
      <div class="seg" role="group" aria-label="View">
        <button id="vGrid" aria-label="Grid view" aria-pressed="true"><span class="ms">grid_view</span></button>
        <button id="vRows" aria-label="List view" aria-pressed="false"><span class="ms">view_list</span></button>
      </div>
      <button class="icon-btn tonal" id="tDup" title="Find duplicates" aria-label="Find duplicates"><span class="ms">content_copy</span></button><button class="icon-btn tonal" id="tAuthors" title="Authors" aria-label="Authors"><span class="ms">groups</span></button><span id="count"></span>
      <span class="spacer"></span>
      <button class="tonal" id="tBulk"><span class="ms">library_add</span>Bulk upload</button>
      <button class="filled" id="tAdd"><span class="ms">add</span>Add mod</button>
      <div class="chipbar" id="catChips" role="group" aria-label="Categories"></div>
    </div>
    <div id="list" class="grid"><div class="mcard skel"><div class="media"></div><div class="body"><div class="t"></div><div class="s"></div></div></div><div class="mcard skel"><div class="media"></div><div class="body"><div class="t"></div><div class="s"></div></div></div><div class="mcard skel"><div class="media"></div><div class="body"><div class="t"></div><div class="s"></div></div></div><div class="mcard skel"><div class="media"></div><div class="body"><div class="t"></div><div class="s"></div></div></div><div class="mcard skel"><div class="media"></div><div class="body"><div class="t"></div><div class="s"></div></div></div><div class="mcard skel"><div class="media"></div><div class="body"><div class="t"></div><div class="s"></div></div></div><div class="mcard skel"><div class="media"></div><div class="body"><div class="t"></div><div class="s"></div></div></div><div class="mcard skel"><div class="media"></div><div class="body"><div class="t"></div><div class="s"></div></div></div></div>
  </section>
  <aside id="panel" hidden>
    <div id="panelBar"><span></span><button class="icon-btn" id="pClose" aria-label="Close"><span class="ms">close</span></button></div>
    <div id="edit"></div>
    <div id="add" hidden></div>
    <div id="bulk" hidden></div>
    <div id="authors" hidden></div>
  </aside>
</main>
<div id="log"><div class="bar"><span id="logTitle">Log</span><button class="icon-btn" onclick="hideLog()" aria-label="Close log"><span class="ms">close</span></button></div><div class="wave"></div><pre id="logPre"></pre></div>
<datalist id="dlAuthors"></datalist>
<div id="selBar" hidden role="toolbar" aria-label="Selected mods"><span class="cnt" id="selCnt"></span><button class="tonal sm fit" id="sbAll" title="Select all visible"><span class="ms">select_all</span><span class="lbl">All visible</span></button><button class="tonal sm fit" id="sbMeta" title="Authors and tags"><span class="ms">sell</span><span class="lbl">Authors / tags</span></button><button class="tonal sm fit" id="sbMove" title="Move to another category or group"><span class="ms">drive_file_move</span><span class="lbl">Move</span></button><button class="tonal sm fit" id="sbUpd" title="Mark as updated"><span class="ms">update</span><span class="lbl">Updated</span></button><button class="danger sm fit" id="sbDel" title="Delete"><span class="ms">delete</span><span class="lbl">Delete</span></button><span class="sep"></span><button class="icon-btn" id="sbClr" title="Clear selection (Esc)" aria-label="Clear selection"><span class="ms">close</span></button></div>
<dialog id="dlg"></dialog>
<dialog id="dlgC"></dialog>
<div id="drop"><div><span class="ms">upload_file</span>Drop zip files to add mods<small>PreMod packages and plain zips both work</small></div></div>
<div id="snacks" role="status" aria-live="polite"></div>
<script>
const TOKEN="__TOKEN__";let S={mods:[],categories:[]},SEL=null,BUST=Date.now(),VIEW='grid',ANIM=true,LOADED=false,LASTSIG='';
try{VIEW=localStorage.getItem('d2pfx_admin_view')==='rows'?'rows':'grid'}catch(e){}
const $=s=>document.querySelector(s);
document.fonts.load('20px "Material Symbols Rounded"').then(f=>{if(f.length)document.documentElement.classList.add('icons')},()=>{});
{const h=document.querySelector('header'),set=()=>document.documentElement.style.setProperty('--hh',h.offsetHeight+'px');new ResizeObserver(set).observe(h);set()}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ic=n=>`<span class="ms">${n}</span>`;
const pv=(c,n)=>`/preview?cat=${encodeURIComponent(c)}&name=${encodeURIComponent(n)}&t=${TOKEN}&v=${BUST}`;
const pvT=(c,n)=>pv(c,n)+'&w=480';
async function api(path,body){const o={headers:{'X-Admin-Token':TOKEN}};if(body!==undefined){o.method='POST';o.headers['Content-Type']='application/json';o.body=JSON.stringify(body)}
 const r=await fetch(path,o);const j=await r.json().catch(()=>({error:'bad response'}));if(!r.ok)throw new Error(j.error||r.statusText);return j}
async function upload(file){if(file._uid)return file._uid;const r=await fetch('/api/upload?name='+encodeURIComponent(file.name),{method:'POST',headers:{'X-Admin-Token':TOKEN},body:file});const j=await r.json();if(!r.ok)throw new Error(j.error);file._uid=j.id;return j.id}
function toast(m,ms=5000){const t=document.createElement('div');t.className='snack'+(/error|invalid|fail|warning/i.test(m)?' err':'');t.textContent=m;t.title='Click to dismiss';t.onclick=()=>t.remove();$('#snacks').appendChild(t);setTimeout(()=>{t.classList.add('out');setTimeout(()=>t.remove(),260)},ms)}
function hideLog(){$('#log').style.display='none'}
async function runJob(p,title){$('#log').style.display='block';$('#log').className='busy';$('#logTitle').textContent=title;const pre=$('#logPre');pre.textContent='';
 let id;try{id=(await p).job}catch(e){pre.textContent='ERROR: '+e.message;$('#log').className='fail';return false}
 let from=0;for(;;){const j=await api('/api/job?id='+id+'&from='+from);if(j.lines.length){pre.append(j.lines.join('\n')+'\n');pre.scrollTop=pre.scrollHeight}from=j.next;
  if(j.status!=='running'){$('#logTitle').textContent=title+(j.status==='ok'?' — done':' — FAILED');$('#log').className=j.status==='ok'?'ok':'fail';BUST=Date.now();await refresh();return j.status==='ok'}await new Promise(r=>setTimeout(r,700))}}
const cmpAZ=(a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true,sensitivity:'base'});
async function refresh(){S=await api('/api/state');
 S.authors=(S.authors||[]).slice().sort((a,b)=>cmpAZ(a.name,b.name));S.categories=(S.categories||[]).slice().sort((a,b)=>cmpAZ(a.id,b.id));
 S.categories.forEach(c=>{if(c.groups)c.groups=c.groups.slice().sort((a,b)=>cmpAZ(a.name,b.name))});
 for(const k in (S.tagOptions||{}))S.tagOptions[k]=S.tagOptions[k].slice().sort((a,b)=>cmpAZ(a.label||a.key,b.label||b.key));$('#dlAuthors').innerHTML=(S.authors||[]).map(a=>`<option value="${esc(a.name)}">`).join('');$('#branch').innerHTML=ic('call_split')+esc(S.branch);$('#dry').hidden=!S.dry;
 $('#changes').innerHTML=ic(S.changes.length?'edit_note':'check')+(S.changes.length?S.changes.length+' local change(s)':'no local changes');$('#changes').className='chip'+(S.changes.length?' warn':'');
 {const k=S.pendingRemove.length+(S.pendingRename||[]).length;$('#pending').hidden=!k;$('#pending').textContent=k+' release file change(s) on Publish'}
 $('#bUndo').disabled=!S.undo;{const n=S.changes.length;$('#pubN').hidden=!n;$('#pubN').textContent=n}const sel=$('#cat'),cur=sel.value;sel.innerHTML='<option value="">All categories</option>'+S.categories.map(c=>`<option>${esc(c.id)}</option>`).join('');sel.value=cur;LOADED=true;pruneSel();drawChips();renderList();
 if(!S.releasesOk)toast('Releases repo clone not found: uploads will fail. Use --releases-dir.')}

/* list with previews */
function markSel(){document.querySelectorAll('.mcard').forEach(e=>{e.classList.toggle('sel',!!SEL&&e.dataset.c===SEL.c&&e.dataset.n===SEL.n);const on=SELS.has(selKey(e.dataset.c,e.dataset.n));e.classList.toggle('picked',on);const cb=e.querySelector('.cb');if(cb)cb.setAttribute('aria-checked',on)})}
function renderList(){if(!LOADED)return;const q=$('#q').value.toLowerCase(),c=$('#cat').value;
 const items=S.mods.filter(m=>(!c||m.category===c)&&(!q||(m.name||'').toLowerCase().includes(q)||(m.file||'').toLowerCase().includes(q)||(q[0]==='@'?(m.authors||[]).some(a=>a.toLowerCase()===q.slice(1)):(m.authors||[]).some(a=>a.toLowerCase().includes(q)))));
 const L=$('#list');
 $('#count').textContent=items.length===S.mods.length?items.length+' mods':items.length+' of '+S.mods.length;
 const sig=VIEW+'|'+BUST+'|'+items.map(m=>[m.category,m.name,m.preview,m.styles,m.group].join('¦')).join('§');
 if(sig===LASTSIG&&!ANIM){markSel();return}LASTSIG=sig;L.className=(VIEW==='rows'?'rows':'grid')+(ANIM?' anim':'');ANIM=false;
 L.innerHTML=items.map((m,i)=>{const media=m.preview?`<img loading="lazy" decoding="async" alt="" src="${pvT(m.category,m.preview)}" onerror="this.parentNode.classList.add('nopv');this.remove()">`:'';
  return `<article class="mcard" style="--i:${Math.min(i,14)}" tabindex="0" role="button" aria-label="${esc(m.name)}" data-c="${esc(m.category)}" data-n="${esc(m.name)}"><div class="media${m.preview?'':' nopv'}">${media}<span class="cb" role="checkbox" aria-checked="false" aria-label="Select">${ic('check')}</span>${m.styles>1?`<span class="badge">${m.styles} styles</span>`:''}</div><div class="body"><div class="t" title="${esc(m.name)}">${esc(m.name)}</div><div class="s">${esc(m.category)}${m.group?' / '+esc(m.group):''}</div></div></article>`}).join('')
  ||`<div class="empty">${ic('search_off')}<div>Nothing found. Try another name or category.</div></div>`;
 markSel()}
function setView(v){VIEW=v;try{localStorage.setItem('d2pfx_admin_view',v)}catch(e){}$('#vGrid').setAttribute('aria-pressed',v==='grid');$('#vRows').setAttribute('aria-pressed',v==='rows');renderList()}
$('#vGrid').onclick=()=>setView('grid');$('#vRows').onclick=()=>setView('rows');setView(VIEW);
{let t;$('#q').oninput=()=>{clearTimeout(t);t=setTimeout(renderList,120)}}
$('#catChips').addEventListener('wheel',e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.currentTarget.scrollLeft+=e.deltaY;e.preventDefault()}},{passive:false});$('#cat').onchange=renderList;

/* side panel */
function showPanel(t){$('#panel').hidden=false;$('#shell').classList.add('has-panel');$('#edit').hidden=t!=='edit';$('#add').hidden=t!=='add';$('#bulk').hidden=t!=='bulk';$('#authors').hidden=t!=='authors';$('#panel').scrollTop=0;if(innerWidth<=900)document.body.classList.add('noscroll')}
function closePanel(){$('#panel').hidden=true;$('#shell').classList.remove('has-panel');document.body.classList.remove('noscroll');SEL=null;markSel()}
$('#pClose').onclick=closePanel;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&!$('#panel').hidden)closePanel()});
$('#tAdd').onclick=()=>{SEL=null;markSel();renderAdd();showPanel('add')};
$('#tBulk').onclick=()=>{SEL=null;markSel();renderBulk();showPanel('bulk')};

async function openMod(c,n){SEL={c,n};markSel();showPanel('edit');const box=$('#edit');box.innerHTML='<div class="loading">Loading…</div>';
 let d;try{d=await api('/api/mod?category='+encodeURIComponent(c)+'&name='+encodeURIComponent(n))}catch(e){box.innerHTML='<p class="bad" style="padding:20px">'+esc(e.message)+'</p>';return}
 const hero=d.previews.find(f=>f.exists);const ns=(d.entry.styles||[]).length;
 const files=d.files.map(f=>`<div class="ref"><div class="grow"><b>${esc(f.target)}</b><small>${esc(f.value)} ${f.inManifest?'<span class="ok">· in releases</span>':'<span class="bad">· not in manifest</span>'}</small></div>${f.editable?`<label class="btn tonal sm" style="margin:0">${ic('upload_file')}Replace<input type="file" accept=".zip" data-t="${esc(f.target)}" class="rf" hidden></label>`:'<span class="muted">URL / nested path</span>'}</div>`).join('')||'<p class="muted">No files.</p>';
 const prevs=d.previews.map(f=>`<div class="ref">${f.exists?`<img class="thumb" loading="lazy" src="${pvT(c,f.value)}" alt="">`:`<div class="thumb">${ic('hide_image')}</div>`}<div class="grow"><b>${esc(f.target)}</b><small>${esc(f.value)} ${f.exists?'':'<span class="bad">· file missing</span>'}</small></div><label class="btn tonal sm" style="margin:0">${ic('image')}Replace<input type="file" accept="image/*" data-t="${esc(f.target)}" class="rp" hidden></label></div>`).join('')||'<p class="muted">No previews.</p>';
 box.innerHTML=`<div class="hero">${hero?`<img src="${pv(c,hero.value)}" alt="">`:`<div class="ph">${ic('hide_image')}</div>`}</div>
 <div class="head"><div class="hrow"><h2>${esc(n)}</h2><button class="icon-btn tonal fit" id="bRename" aria-label="Rename mod" title="Rename mod (name, zip and preview)">${ic('edit')}</button><button class="icon-btn tonal fit" id="bMove" aria-label="Move mod" title="Move to another category or group">${ic('drive_file_move')}</button></div><div class="chips"><span class="chip">${esc(c)}</span>${d.group?`<span class="chip">${esc(d.group)}</span>`:''}${ns>1?`<span class="chip">${ns} styles</span>`:''}</div></div>
 <section class="sect"><h3>${ic('image')}Previews</h3>${prevs}</section>
 ${ns?stylesSect(d.entry,c):''}
 <section class="sect"><h3>${ic('folder_zip')}Files (zip)</h3>${files}<label class="chk"><input type="checkbox" id="mark" checked><span>After replacing a file, mark as updated (meta.date and “recently added”, so Discord says “Updated”)</span></label></section>
 <section class="sect"><h3>${ic('person')}Authors and tags</h3><label>Authors</label><div id="eAuth"></div><label>Tags</label><div id="eTags"></div>
  <div class="row" style="margin-top:10px"><button class="filled fit" id="eMetaSave">${ic('save')}Save authors and tags</button><span class="muted">Local only until you press Publish.</span></div></section>
 <details class="sect fold"><summary>${ic('palette')}Add styles</summary>
  ${ns?'':`<div class="note">${ic('info')}<span>This mod has a single file. Adding a style converts it to a styled mod: the current file becomes the first style.</span></div><label>Label for the existing file</label><div class="row"><input type="text" id="sFirst" placeholder="Style I"><input type="color" id="sFirstCol" class="fit" value="#888888"></div>`}
  <div id="sRows"></div><button class="tonal sm" id="sMore" style="margin-top:10px">${ic('add')}Add style row</button>
  <label>Or select several PreMod packages / zips at once: each file becomes a style</label><input type="file" accept=".zip" multiple id="sMulti">
  <label class="chk"><input type="checkbox" id="sMark" checked><span>Mark as updated (meta.date and “recently added”)</span></label>
  <button class="filled" id="sGo" style="margin-top:10px">${ic('upload')}Upload styles</button></details>
 <details class="sect fold"><summary>${ic('data_object')}Entry (JSON)</summary><textarea id="json" spellcheck="false">${esc(JSON.stringify(d.entry,null,2))}</textarea>
  <div class="row" style="margin-top:10px"><button class="filled fit" id="bSave">${ic('save')}Save JSON</button><span class="muted">Changes the local mods.json only. Publish to push.</span></div></details>
 <details class="sect danger-zone fold"><summary>${ic('delete')}Delete</summary><label class="chk"><input type="checkbox" id="rmf" checked><span>Also remove the zip file(s) from the releases repo (done on Publish, after the site stops using them)</span></label>
  <button class="danger" id="bDel" style="margin-top:10px">${ic('delete')}Delete this mod</button></details>`;
 document.querySelectorAll('.rf').forEach(i=>i.onchange=async()=>{const f=i.files[0];if(!f)return;if(!await ask('Replace file?',i.dataset.t+' will be replaced with '+f.name+'.','Replace'))return;
  await runJob((async()=>{const id=await upload(f);return api('/api/mod/replace-file',{category:c,name:n,target:i.dataset.t,uploadId:id,markUpdated:$('#mark').checked})})(),'Replace file');openMod(c,n)});
 document.querySelectorAll('.rp').forEach(i=>i.onchange=async()=>{const f=i.files[0];if(!f)return;try{const id=await upload(f);await api('/api/mod/replace-preview',{category:c,name:n,target:i.dataset.t,uploadId:id});BUST=Date.now();await refresh();openMod(c,n);toast('Preview replaced')}catch(e){toast(e.message)}});
 $('#bRename').onclick=()=>renameDialog(c,n);$('#bMove').onclick=()=>moveDialog([{category:c,name:n}]);wireStyles(c,n);
 const EA=authorPicker($('#eAuth'),(d.entry.links||[]).filter(l=>l&&l.type==='author').map(l=>l.url)),ET=tagPicker($('#eTags'),c,d.entry.tags||{});
 $('#eMetaSave').onclick=async()=>{const au=EA.get();try{const r=await api('/api/mod/set-meta',{category:c,name:n,authors:au.authors,newAuthors:au.newAuthors,tags:ET.get()});await refresh();openMod(c,n);toast('Saved locally'+(r.added&&r.added.length?'\nAdded to constants.json: '+r.added.join(', '):'')+(r.warn?'\n'+r.warn:''))}catch(x){toast(x.message)}};
 const sRows=$('#sRows'),sCfg={styled:()=>true};styleRowEl(sRows,sCfg);$('#sMore').onclick=()=>styleRowEl(sRows,sCfg);
 $('#sMulti').onchange=async()=>{const fs=[...$('#sMulti').files];$('#sMulti').value='';if(fs.length)await loadMany(sRows,sCfg,fs)};
 $('#sGo').onclick=async()=>{let list;try{list=collectRows(sRows,true,{modName:n,offset:ns||1})}catch(e){return toast(e.message)}
  if(!list.length)return toast('Add at least one style row');
  const fl=$('#sFirst'),fc=$('#sFirstCol');$('#sGo').disabled=true;
  const ok=await runJob((async()=>{$('#logPre').textContent='Uploading files to the local server…';const styles=[];for(const x of list){const e={uploadId:x.uploadId||await upload(x.z),label:x.label,color:x.color};const pv=x.previewUploadId||(x.p?await upload(x.p):null);if(pv)e.previewUploadId=pv;styles.push(e)}
   return api('/api/mod/add-styles',{category:c,name:n,styles,firstLabel:fl?fl.value.trim():'',firstColor:fc?fc.value:'',markUpdated:$('#sMark').checked})})(),'Add styles to "'+n+'"');
  $('#sGo').disabled=false;if(ok)openMod(c,n)};
 $('#bSave').onclick=async()=>{let e;try{e=JSON.parse($('#json').value)}catch(x){return toast('Invalid JSON: '+x.message)}try{await api('/api/mod/save',{category:c,name:n,entry:e});await refresh();SEL={c,n:e.name};markSel();openMod(c,e.name);toast('Saved locally')}catch(x){toast(x.message)}};
 $('#bDel').onclick=async()=>{if(!await ask('Delete this mod?','"'+n+'" will be removed from mods.json. You can still undo it before you publish.','Delete',true))return;try{const r=await api('/api/mod/delete',{category:c,name:n,removeFiles:$('#rmf').checked});
  let m='Deleted locally.';if(r.queued.length)m+='\nQueued for removal from releases on Publish:\n'+r.queued.join('\n');if(r.packWarnings.length)m+='\n\nWARNING: still listed in packs:\n'+r.packWarnings.join('\n');toast(m,15000);closePanel();await refresh()}catch(x){toast(x.message)}}}

/* names: file names are made from the MOD NAME. mods.json keeps spaces, the release asset gets dots */
const ROMAN=n=>{let o='';for(const[v,r]of[[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']])while(n>=v){o+=r;n-=v}return o||'I'};
const _CY='абвгдеёжзийклмнопрстуфхцчшщъыьэюя',_LA=['a','b','v','g','d','e','e','zh','z','i','y','k','l','m','n','o','p','r','s','t','u','f','h','ts','ch','sh','sch','','y','','e','yu','ya'];
const translit=t=>[...t].map(ch=>{const i=_CY.indexOf(ch.toLowerCase());if(i<0)return ch;const x=_LA[i];return ch!==ch.toLowerCase()?x.charAt(0).toUpperCase()+x.slice(1):x}).join('');
const modsBase=t=>translit(t).replace(/[^A-Za-z0-9 ._-]+/g,' ').replace(/(?<!\d)\.|\.(?!\d)/g,' ').replace(/\s+/g,' ').replace(/^[ ._-]+|[ ._-]+$/g,'')||'mod';
const assetBase=t=>modsBase(t).replace(/[^A-Za-z0-9_.-]+/g,'.').replace(/\.{2,}/g,'.').replace(/^\.|\.$/g,'');
const PAL=['#8b5cf6','#ef4444','#3b82f6','#22c55e','#f59e0b','#ec4899','#14b8a6','#a3a3a3'];
const sepAt=c=>c===undefined||/[\s_.-]/.test(c);
function commonPrefix(names){const low=names.map(n=>n.toLowerCase());let p=low[0];for(const n of low){let i=0;while(i<p.length&&i<n.length&&p[i]===n[i])i++;p=p.slice(0,i)}
 const whole=names.every(n=>n.length===p.length||sepAt(n[p.length])||/[\s_.-]$/.test(p));
 return whole?p.length:Math.max(p.lastIndexOf(' '),p.lastIndexOf('_'),p.lastIndexOf('-'),p.lastIndexOf('.'))+1}
function commonName(names){if(names.length<2)return names[0]||'';const c=commonPrefix(names),n=names[0].slice(0,c).replace(/[\s_.-]+$/,'').trim();return n.length>=3?n:names[0]}
/* style labels from names: 'Naga Siren Red' + 'Naga Siren Blue' -> Red, Blue (empty = not derivable) */
function deriveLabels(names,modName){const clean=x=>x.replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim();
 if(modName){const m=modName.toLowerCase().trim(),L=names.map(n=>n.toLowerCase().startsWith(m)?clean(n.slice(m.length)):'');if(L.every(Boolean)&&new Set(L.map(x=>x.toLowerCase())).size===L.length)return L}
 if(names.length<2)return names.map(()=> '');
 const c=commonPrefix(names);let L=names.map(n=>clean(n.slice(c)));
 if(L.some(x=>!x)||new Set(L.map(x=>x.toLowerCase())).size!==L.length)return names.map(()=> '');return L}

/* one style row: a normal zip (+preview) OR a PreMod package (preview + zip taken from inside) */
function styleRowEl(rows,cfg){cfg=cfg||{};const d=document.createElement('div');d.className='style-row';d._b=null;
 d.innerHTML=`<div class="row lab-row" style="margin-top:12px"><input type="text" class="lab" placeholder="Style label (made from the file name if empty)"><input type="color" class="col fit" value="${PAL[rows.children.length%PAL.length]}"><button type="button" class="icon-btn fit rm" aria-label="Remove style">${ic('close')}</button></div>
  <div class="bsum" hidden></div>
  <div class="manual"><label>Zip file or PreMod package</label><input type="file" accept=".zip" class="zip"><label>Preview image (optional, not needed for a PreMod package)</label><input type="file" accept="image/*" class="pv"><img class="pvthumb" alt="" hidden></div>`;
 const zi=d.querySelector('.zip'),pi=d.querySelector('.pv'),th=d.querySelector('.pvthumb'),sum=d.querySelector('.bsum'),man=d.querySelector('.manual');
 if(cfg.styled&&!cfg.styled())d.querySelector('.lab-row').hidden=true;
 pi.onchange=()=>{const f=pi.files[0];if(th.src&&th.src.startsWith('blob:'))URL.revokeObjectURL(th.src);if(f){th.src=URL.createObjectURL(f);th.hidden=false}else{th.hidden=true}};
 d.querySelector('.rm').onclick=()=>{d.remove();if(cfg.onChange)cfg.onChange()};
 d.setBundle=(mod,st)=>{d._b={mod,style:st};man.hidden=true;sum.hidden=false;
  sum.innerHTML=`<div class="bitem" style="margin-top:8px">${st.previewUploadId?`<img class="bthumb" alt="" src="${esc(upv(st.previewUploadId))}">`:`<div class="bthumb"></div>`}<div class="grow" style="flex:1;min-width:0"><b>${esc(mod.name)}</b><small class="muted">PreMod package · ${esc(st.zipName)} · ${st.previewName?esc(st.previewName):'no preview inside'}</small></div><button type="button" class="tonal sm fit unlink">Use files manually</button></div>`;
  sum.querySelector('.unlink').onclick=()=>{d._b=null;sum.hidden=true;man.hidden=false;zi.value='';if(cfg.onChange)cfg.onChange()};
  if(cfg.onChange)cfg.onChange()};
 const detect=async f=>{let r;try{r=await inspectBundle(f,'single',false)}catch(e){return toast(f.name+': '+e.message)}
  if(!r.bundle)return;(r.warnings||[]).forEach(w=>toast(f.name+': '+w));const mod=r.mods[0];d.setBundle(mod,mod.styles[0]);
  for(let i=1;i<mod.styles.length;i++){const nr=styleRowEl(rows,cfg);nr.setBundle(mod,mod.styles[i])}
  if(cfg.onBundle)cfg.onBundle(mod)};
 zi.onchange=()=>{const f=zi.files[0];if(f)detect(f)};
 d.loadFile=async f=>{try{const dt=new DataTransfer();dt.items.add(f);zi.files=dt.files}catch(e){}await detect(f)};
 rows.appendChild(d);return d}
/* select several packages/zips at once: every file becomes one style row */
async function loadMany(rows,cfg,files){const fs=[...files].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})),f0=rows.children[0];
 if(f0&&!f0._b&&!f0.querySelector('.zip').files[0])f0.remove();for(const f of fs){const r=styleRowEl(rows,cfg);await r.loadFile(f)}if(cfg.onChange)cfg.onChange()}
/* rows -> [{uploadId|z, previewUploadId|p, label, color}] ; label = typed, else derived from the names, else 'Style I..' */
function collectRows(rows,styled,o){o=o||{};const out=[];
 for(const r of rows.children){const lab=r.querySelector('.lab').value.trim(),col=r.querySelector('.col').value;
  if(r._b){out.push({uploadId:r._b.style.uploadId,previewUploadId:r._b.style.previewUploadId,label:lab,color:col,src:r._b.mod.name});continue}
  const z=r.querySelector('.zip').files[0];if(!z)throw new Error('Choose a zip or a PreMod package in every style row');
  out.push({z,p:r.querySelector('.pv').files[0],label:lab,color:col,src:nameFromFile(z.name)})}
 if(styled){const L=deriveLabels(out.map(x=>x.src),o.modName);out.forEach((x,i)=>{if(!x.label)x.label=L[i]||('Style '+ROMAN((o.offset||0)+i+1))})}
 return out}

/* pickers: authors and tags come from constants.json (no JSON editing) */
const knownAuthors=()=>new Map((S.authors||[]).map(a=>[a.name.toLowerCase(),a.name]));
function authorPicker(box,init){
 const st={list:[],urls:{}},K=knownAuthors();
 box.innerHTML=`<div class="pick" data-r="chips"></div><div class="row"><input type="text" list="dlAuthors" data-r="inp" autocomplete="off" placeholder="Pick or type an author, press Enter"><button type="button" class="tonal sm fit" data-r="add">${ic('add')}Add</button></div><div data-r="new"></div>`;
 const q=r=>box.querySelector('[data-r='+r+']'),isNew=n=>!K.has(n.toLowerCase());
 const draw=()=>{q('chips').innerHTML=st.list.map((n,i)=>`<span class="pchip on${isNew(n)?' new':''}">${esc(n)}${isNew(n)?' (new)':''}<button type="button" data-i="${i}" aria-label="Remove ${esc(n)}">×</button></span>`).join('')||'<span class="muted">No authors selected</span>';
  q('chips').querySelectorAll('button').forEach(b=>b.onclick=()=>{st.list.splice(+b.dataset.i,1);draw()});
  q('new').innerHTML=st.list.filter(isNew).map(n=>`<label>Link for the new author “${esc(n)}” (optional, saved to constants.json)</label><input type="text" data-n="${esc(n)}" value="${esc(st.urls[n]||'')}" placeholder="https://t.me/...">`).join('');
  q('new').querySelectorAll('input').forEach(i=>i.oninput=()=>{st.urls[i.dataset.n]=i.value.trim()})};
 const add=()=>{const v=q('inp').value.trim();if(!v)return;const n=K.get(v.toLowerCase())||v;if(!st.list.some(x=>x.toLowerCase()===n.toLowerCase()))st.list.push(n);q('inp').value='';draw()};
 q('add').onclick=add;q('inp').onchange=add;q('inp').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();add()}};
 (init||[]).forEach(n=>{if(typeof n==='string'&&n&&!st.list.some(x=>x.toLowerCase()===n.toLowerCase()))st.list.push(K.get(n.toLowerCase())||n)});draw();
 return{isEmpty:()=>!st.list.length,set:l=>{(l||[]).forEach(n=>{if(typeof n==='string'&&n&&!st.list.some(x=>x.toLowerCase()===n.toLowerCase()))st.list.push(K.get(n.toLowerCase())||n)});draw()},get:()=>{add();const nu={};st.list.forEach(n=>{if(isNew(n))nu[n]=st.urls[n]||''});return{authors:[...st.list],newAuthors:nu}}}}

function tagPicker(box,cat,init){
 const on=new Set(Object.entries(init||{}).filter(([k,v])=>v===true).map(([k])=>k)),custom=new Set(Object.keys(init||{}));let C=cat;
 box.innerHTML=`<div class="pick" data-r="tags"></div><div class="row"><input type="text" data-r="ci" autocomplete="off" placeholder="Other tag (a-z, 0-9, -), Enter to add"><button type="button" class="tonal sm fit" data-r="ca">${ic('add')}Add</button></div>`;
 const q=r=>box.querySelector('[data-r='+r+']');
 const opts=()=>{const base=((S.tagOptions||{})[C])||[],keys=new Set(base.map(o=>o.key));return base.concat([...custom].filter(k=>!keys.has(k)).map(k=>({key:k,label:k,off:false})))};
 const draw=()=>{const o=opts();q('tags').innerHTML=o.map(x=>`<button type="button" class="pchip${on.has(x.key)?' on':''}" data-k="${esc(x.key)}" aria-pressed="${on.has(x.key)}">${on.has(x.key)?ic('check'):''}${esc(x.label)}</button>`).join('')||'<span class="muted">No tags for this category yet. Add one below if needed.</span>';
  q('tags').querySelectorAll('button').forEach(b=>b.onclick=()=>{const k=b.dataset.k;on.has(k)?on.delete(k):on.add(k);draw()})};
 const add=()=>{const v=q('ci').value.trim().toLowerCase();if(!v)return;if(!/^[a-z0-9_-]{1,40}$/.test(v))return toast('Tag: only a-z, 0-9, - and _');custom.add(v);on.add(v);q('ci').value='';draw()};
 q('ca').onclick=add;q('ci').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();add()}};draw();
 return{isEmpty:()=>!on.size,set:m=>{Object.entries(m||{}).forEach(([k,v])=>{custom.add(k);if(v===true)on.add(k)});draw()},setCategory:c=>{C=c;const base=new Set((((S.tagOptions||{})[C])||[]).map(o=>o.key));[...on].forEach(k=>{if(!base.has(k))on.delete(k)});custom.clear();draw()},
  get:()=>{if(!on.size)return{};const t={};opts().forEach(x=>{if(on.has(x.key))t[x.key]=true;else if(x.off)t[x.key]=false});return t}}}

/* bundle archive = one zip with the preview image + the mod zip(s) inside */
const upv=id=>`/upload-preview?id=${encodeURIComponent(id)}&t=${TOKEN}`;
async function inspectBundle(file,mode,force){const id=await upload(file);return api('/api/bundle/inspect',{uploadId:id,mode,force:!!force})}
const stemOf=n=>n.replace(/\.[^.]+$/,'');
const nameFromFile=n=>stemOf(n).replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim();

let BUNDLED=[],LOOSE=[],BULK_INGEST=null;
function renderBulk(){BUNDLED=[];LOOSE=[];const cats=S.categories;$('#bulk').innerHTML=`<div class="addhead"><h2>Bulk upload</h2></div>
 <section class="sect"><h3>${ic('category')}Shared by every mod</h3>
  <label>Category</label><select id="bCat" style="width:100%;max-width:none">${cats.map(c=>`<option>${esc(c.id)}</option>`).join('')}</select>
  <div id="bGroupBox"></div>
  <label>Authors</label><div id="bAuth"></div>
  <label>Tags</label><div id="bTagBox"></div>
  <details class="adv"><summary>Extra links (JSON, optional)</summary><textarea id="bLinks" style="min-height:64px" placeholder='[{"type":"source","url":"..."}]'></textarea></details>
  <label class="chk"><input type="checkbox" id="bRecent" checked><span>Add all to “recently added”</span></label></section>
 <section class="sect"><h3>${ic('folder_zip')}Files</h3>
  <label>Zip files (select many). Plain mod zips and PreMod packages (a zip with the mod zip, preview and mod.json inside) can be mixed: packages are detected automatically, and their preview, name, author and tags are taken from inside. An archive may also hold many mods (pairs matched by file name, or one folder per mod).</label>
  <input type="file" accept=".zip" multiple id="bZips"><div id="bStat" class="muted"></div>
  <label>Preview images for plain zips (optional, matched by file name: cool-mod.zip ↔ cool-mod.png)</label><input type="file" accept="image/*" multiple id="bPvs">
  <div id="bList"></div></section>
 <div style="margin:12px 14px 0"><div class="note">${ic('info')}<span>Names come from the files; edit them below. Everything is checked first and nothing is uploaded if any mod has a problem. Zips go to the releases repo in one run; mods.json changes locally until you press Publish.</span></div>
 <button class="filled" id="bGo" disabled>${ic('library_add')}Add mods</button></div>`;
 const AP=authorPicker($('#bAuth'),[]),TP=tagPicker($('#bTagBox'),$('#bCat').value,{});
 const grp=()=>{const c=cats.find(x=>x.id===$('#bCat').value);$('#bGroupBox').innerHTML=c&&c.grouped?`<label>Group</label><select id="bGroup" style="width:100%;max-width:none">${c.groups.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}<option value="">(new group…)</option></select><input type="text" id="bGroupNew" placeholder="New group name" hidden style="margin-top:8px">`:'';
  const sel=$('#bGroup');if(sel)sel.onchange=()=>{$('#bGroupNew').hidden=sel.value!==''}};
 grp();
 const pvMap=()=>{const m={};for(const f of $('#bPvs').files)m[stemOf(f.name).toLowerCase()]=f;return m};
 const draw=()=>{const pm=pvMap();LOOSE.forEach(x=>{x.pv=pm[stemOf(x.z.name).toLowerCase()]||null;if(x.pvFor!==x.pv){x.pvFor=x.pv;x.url=x.pv?URL.createObjectURL(x.pv):null}});
  const all=[...BUNDLED,...LOOSE],cat=$('#bCat').value;
  const have=new Set(S.mods.filter(m=>m.category===cat).map(m=>(m.name||'').toLowerCase())),cnt={};all.forEach(x=>{const k=x.name.trim().toLowerCase();cnt[k]=(cnt[k]||0)+1});
  $('#bList').innerHTML=all.map((x,i)=>{const k=x.name.trim().toLowerCase();
   const th=x.styles?(x.styles.find(s=>s.previewUploadId)||{}).previewUploadId:null;
   const thumb=(x.styles?th:x.url)?`<img class="bthumb" alt="" src="${esc(x.styles?upv(th):x.url)}">`:`<div class="bthumb"></div>`;
   const info=(x.styles?(x.styles.length>1?x.styles.length+' styles: '+x.styles.map(s=>s.label).join(', '):'PreMod package '+x.origin)+' · ':x.z.name+' · '+(x.pv?x.pv.name:'no preview')+' · ')+'saved as '+modsBase(x.name)+'.zip';
   const warn=have.has(k)?'already exists in this category':cnt[k]>1?'duplicate name in this batch':'';
   return `<div class="style-row"><div class="bitem" style="margin-top:12px">${thumb}<div class="grow" style="flex:1;min-width:0"><input type="text" class="bn" data-i="${i}" value="${esc(x.name)}"><small class="muted">${esc(info)}</small>${warn?`<small class="bad"> · ${esc(warn)}</small>`:''}</div><button type="button" class="icon-btn fit brm" data-i="${i}" aria-label="Remove">${ic('close')}</button></div></div>`}).join('');
  $('#bList').querySelectorAll('.bn').forEach(i=>i.oninput=()=>{all[+i.dataset.i].name=i.value});
  $('#bList').querySelectorAll('.brm').forEach(b=>b.onclick=()=>{const i=+b.dataset.i;if(i<BUNDLED.length)BUNDLED.splice(i,1);else LOOSE.splice(i-BUNDLED.length,1);draw()});
  $('#bGo').disabled=!all.length;$('#bGo').lastChild.textContent=all.length?'Add '+all.length+' mod'+(all.length>1?'s':''):'Add mods'};
 $('#bCat').onchange=()=>{grp();TP.setCategory($('#bCat').value);draw()};
 $('#bPvs').onchange=draw;
 BULK_INGEST=async files=>{const fs=[...files].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
  for(const f of fs){if([...LOOSE,...BUNDLED].some(x=>x.z===f||x.srcFile===f))continue;$('#bStat').textContent='Reading '+f.name+'…';
   try{const r=await inspectBundle(f,'auto',false);
    if(r.bundle){r.mods.forEach(m=>{m.origin=f.name;m.srcFile=f;BUNDLED.push(m)});(r.warnings||[]).forEach(w=>toast(f.name+': '+w))}
    else LOOSE.push({z:f,name:nameFromFile(f.name),pv:null})}
   catch(e){toast(f.name+': '+e.message)}}
  $('#bStat').textContent='';draw()};
 $('#bZips').onchange=async()=>{const fs=[...$('#bZips').files];$('#bZips').value='';await BULK_INGEST(fs)};
 $('#bGo').onclick=async()=>{const all=[...BUNDLED,...LOOSE];if(!all.length)return;if(all.some(x=>!x.name.trim()))return toast('Every mod needs a name');
  let links=[];try{if($('#bLinks').value.trim())links=JSON.parse($('#bLinks').value)}catch(x){return toast('Extra links: invalid JSON')}
  const au=AP.get(),stg=TP.get(),gs=$('#bGroup');const body={category:$('#bCat').value,authors:au.authors,newAuthors:au.newAuthors,tags:stg,links,recent:$('#bRecent').checked,groupId:gs?gs.value:'',groupName:gs&&gs.value===''?$('#bGroupNew').value:'',items:[]};
  const total=all.length;$('#bGo').disabled=true;
  const ok=await runJob((async()=>{const pre=$('#logPre');for(let i=0;i<total;i++){const x=all[i];let styles;
    if(x.styles)styles=x.styles.map(s=>({uploadId:s.uploadId,previewUploadId:s.previewUploadId,label:x.styles.length>1?s.label:'',color:s.color}));
    else{pre.textContent='Uploading to the local server '+(i+1)+'/'+total+': '+x.z.name;const e={uploadId:await upload(x.z)};if(x.pv)e.previewUploadId=await upload(x.pv);styles=[e]}
    const it={name:x.name.trim(),styles};if(x.authors&&x.authors.length&&!au.authors.length)it.authors=x.authors;if(x.tags&&Object.keys(x.tags).length&&!Object.keys(stg).length)it.tags=x.tags;body.items.push(it)}
   pre.textContent='';return api('/api/mod/bulk-add',body)})(),'Bulk add ('+total+' mods)');
  if(ok){renderBulk()}else{$('#bGo').disabled=false}}}

function renderAdd(){const cats=S.categories;$('#add').innerHTML=`<div class="addhead"><h2>Add new mod</h2></div>
 <section class="sect"><h3>${ic('category')}Where</h3>
  <label>Category</label><select id="aCat" style="width:100%;max-width:none">${cats.map(c=>`<option>${esc(c.id)}</option>`).join('')}</select>
  <div id="aGroupBox"></div>
  <label>Mod name</label><input type="text" id="aName"><small class="muted" id="aHint"></small>
  <details class="adv"><summary>File name (optional)</summary><label>Override the base of the file names (by default they are made from the mod name)</label><input type="text" id="aBase" placeholder="same as the mod name"></details></section>
 <section class="sect"><h3>${ic('folder_zip')}Files and previews</h3>
  <label class="chk"><input type="checkbox" id="aStyled"><span>This mod has several styles (every zip or PreMod package becomes one style)</span></label>
  <div id="aRows"></div>
  <div id="aTools" hidden><button class="tonal sm" id="aMore" style="margin-top:10px">${ic('add')}Add style</button>
   <label>Or select several PreMod packages / zips at once: each file becomes a style</label><input type="file" accept=".zip" multiple id="aMulti"></div>
  <small class="muted">A PreMod package (the zip made by the PreMod script) is recognized automatically: its preview and mod zip are taken from inside.</small></section>
 <section class="sect"><h3>${ic('person')}Authors</h3><div id="aAuth"></div></section>
 <section class="sect"><h3>${ic('sell')}Tags</h3><div id="aTagBox"></div>
  <details class="adv"><summary>Extra links (JSON, optional)</summary><textarea id="aLinks" style="min-height:64px" placeholder='[{"type":"source","url":"..."}]'></textarea></details>
  <label class="chk"><input type="checkbox" id="aRecent" checked><span>Add to “recently added”</span></label></section>
 <div style="margin:12px 14px 0"><div class="note">${ic('info')}<span>The zip is uploaded to the releases repo immediately (spaces in the name become dots there). mods.json and the preview change locally until you press Publish.${S.pillow?'':' Install pillow (pip install pillow) to convert png/jpg previews to webp.'}</span></div>
 <button class="filled" id="aGo">${ic('add')}Add mod</button></div>`;
 const rows=$('#aRows');let AP,TP,autoName='';
 const hint=()=>{const n=$('#aName').value.trim(),b=($('#aBase').value.trim()||n);$('#aHint').textContent=b?'mods.json: '+modsBase(b)+'.zip / '+modsBase(b)+'.webp  ·  release: '+assetBase(b)+'.zip':''};
 const refreshName=()=>{const bs=[...rows.children].filter(r=>r._b).map(r=>r._b.mod.name);if(!bs.length)return;const cur=$('#aName').value.trim();if(cur&&cur!==autoName)return;const nm=bs.length>1?commonName(bs):bs[0];$('#aName').value=nm;autoName=nm;hint()};
 const cfg={styled:()=>$('#aStyled').checked,
  onBundle:mod=>{if(AP.isEmpty()&&mod.authors&&mod.authors.length)AP.set(mod.authors);if(TP.isEmpty()&&mod.tags&&Object.keys(mod.tags).length)TP.set(mod.tags);if(mod.premod)toast('PreMod package recognized: name, author and tags were filled in from mod.json. Check them.')},
  onChange:()=>{refreshName();hint()}};
 const syncStyled=()=>{const on=$('#aStyled').checked;$('#aTools').hidden=!on;rows.querySelectorAll('.lab-row').forEach(e=>e.hidden=!on);if(!on)while(rows.children.length>1)rows.lastChild.remove()};
 styleRowEl(rows,cfg);syncStyled();
 $('#aStyled').onchange=syncStyled;$('#aMore').onclick=()=>styleRowEl(rows,cfg);
 $('#aMulti').onchange=async()=>{const fs=[...$('#aMulti').files];$('#aMulti').value='';if(!fs.length)return;$('#aStyled').checked=true;syncStyled();await loadMany(rows,cfg,fs);syncStyled()};
 $('#aName').oninput=hint;$('#aBase').oninput=hint;
 const grp=()=>{const c=cats.find(x=>x.id===$('#aCat').value);$('#aGroupBox').innerHTML=c&&c.grouped?`<label>Group</label><select id="aGroup" style="width:100%;max-width:none">${c.groups.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}<option value="">(new group…)</option></select><input type="text" id="aGroupNew" placeholder="New group name" hidden style="margin-top:8px">`:'';
  const sel=$('#aGroup');if(sel)sel.onchange=()=>{$('#aGroupNew').hidden=sel.value!==''}};
 grp();AP=authorPicker($('#aAuth'),[]);TP=tagPicker($('#aTagBox'),$('#aCat').value,{});
 $('#aCat').onchange=()=>{grp();TP.setCategory($('#aCat').value)};
 $('#aGo').onclick=async()=>{const name=$('#aName').value.trim();if(!name)return toast('Enter the mod name');
  let links=[];try{if($('#aLinks').value.trim())links=JSON.parse($('#aLinks').value)}catch(x){return toast('Extra links: invalid JSON')}
  const styled=$('#aStyled').checked;let list;try{list=collectRows(rows,styled,{modName:name})}catch(e){return toast(e.message)}
  if(!list.length)return toast('Add a zip');
  const au=AP.get(),gs=$('#aGroup');const body={category:$('#aCat').value,name,fileBase:$('#aBase').value.trim(),authors:au.authors,newAuthors:au.newAuthors,tags:TP.get(),links,recent:$('#aRecent').checked,groupId:gs?gs.value:'',groupName:gs&&gs.value===''?$('#aGroupNew').value:'',zips:[]};
  $('#aGo').disabled=true;
  const ok=await runJob((async()=>{$('#logPre').textContent='Uploading files to the local server…';
   for(const x of list){const e={label:styled?x.label:'',color:x.color,uploadId:x.uploadId||await upload(x.z)};const pv=x.previewUploadId||(x.p?await upload(x.p):null);if(pv)e.previewUploadId=pv;body.zips.push(e)}
   return api('/api/mod/add',body)})(),'Add mod "'+name+'"');
  $('#aGo').disabled=false;if(ok)renderAdd()}}


/* rename: name + zip + preview in one go (the plan comes from the server, nothing is changed until Rename) */
function renameDialog(c,n){const d=$('#dlg');
 d.innerHTML=`<h2>Rename mod</h2><label style="margin-top:0">New name</label><input type="text" id="rnName" value="${esc(n)}" autocomplete="off" spellcheck="false">
 <div class="note" id="rnPlan" style="margin-top:14px"><span class="muted">Type a new name…</span></div>
 <label class="chk"><input type="checkbox" id="rnFiles" checked><span>Rename the zip and preview files too</span></label>
 <div class="dactions"><button class="fit" onclick="dlg.close()">Cancel</button><button class="filled fit" id="rnGo" disabled>${ic('edit')}Rename</button></div>`;
 d.showModal();const inp=$('#rnName'),go=$('#rnGo'),box=$('#rnPlan');inp.select();let seq=0,tm;
 const plan=async()=>{const my=++seq,v=inp.value.trim();if(!v||v===n){go.disabled=true;box.innerHTML='<span class="muted">Type a new name…</span>';return}
  let r;try{r=await api('/api/mod/rename',{category:c,name:n,newName:v,renameFiles:$('#rnFiles').checked,dryRun:true})}catch(e){if(my===seq){go.disabled=true;box.innerHTML=`<span class="bad">${esc(e.message)}</span>`}return}
  if(my!==seq)return;go.disabled=false;const lab={name:'Name',zip:'Zip',preview:'Preview'};
  box.innerHTML='<span>'+r.changes.map(x=>`<b>${lab[x.kind]}</b> ${esc(x.from)} → ${esc(x.to)}`).join('<br>')+(r.kept.length?`<br><span class="muted">Kept as is: ${r.kept.map(esc).join(', ')}</span>`:'')+(r.packs?`<br><span class="muted">Also updated in ${r.packs} pack(s)</span>`:'')+'</span>'};
 inp.oninput=()=>{clearTimeout(tm);tm=setTimeout(plan,200)};$('#rnFiles').onchange=plan;
 inp.onkeydown=e=>{if(e.key==='Enter'&&!go.disabled){e.preventDefault();go.click()}};
 go.onclick=async()=>{const v=inp.value.trim();go.disabled=true;try{const r=await api('/api/mod/rename',{category:c,name:n,newName:v,renameFiles:$('#rnFiles').checked});
   d.close();BUST=Date.now();await refresh();SEL={c,n:r.name};markSel();openMod(c,r.name);
   toast('Renamed to “'+r.name+'”'+(r.queued?'\n'+r.queued+' file(s) will be renamed in releases on Publish':'')+'\nLocal until you press Publish.')}catch(e){go.disabled=false;toast(e.message)}}}
/* Material dialogs instead of confirm() */
function ask(title,text,ok,danger){return new Promise(res=>{const d=$('#dlgC');
 d.innerHTML=`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="dactions"><button class="fit" data-v="">Cancel</button><button class="filled fit${danger?' dng':''}" data-v="1" autofocus>${esc(ok||'OK')}</button></div>`;
 d.returnValue='';d.onclose=()=>res(d.returnValue==='1');d.querySelectorAll('button').forEach(b=>b.onclick=()=>d.close(b.dataset.v));d.showModal()})}
/* category filter chips (the hidden #cat select keeps the value) */
function drawChips(){const c=$('#cat').value,box=$('#catChips'),by={};S.mods.forEach(m=>by[m.category]=(by[m.category]||0)+1);
 const mk=(id,label,n)=>`<button type="button" class="fchip${c===id?' on':''}" data-id="${esc(id)}" aria-pressed="${c===id}">${c===id?ic('check'):''}${esc(label)}<span class="n">${n}</span></button>`;
 box.innerHTML=mk('','All',S.mods.length)+S.categories.map(x=>mk(x.id,x.id,by[x.id]||0)).join('');
 box.querySelectorAll('.fchip').forEach(b=>b.onclick=()=>{$('#cat').value=b.dataset.id;ANIM=true;drawChips();renderList()})}
/* drag zip files anywhere on the page -> bulk upload */
{let n=0;const hasF=e=>e.dataTransfer&&[...e.dataTransfer.types].includes('Files'),ov=$('#drop');
 addEventListener('dragenter',e=>{if(hasF(e)){n++;ov.classList.add('on')}});
 addEventListener('dragleave',e=>{if(hasF(e)){n=Math.max(0,n-1);if(!n)ov.classList.remove('on')}});
 addEventListener('dragover',e=>{if(hasF(e)&&!(e.target.closest&&e.target.closest('input[type=file]')))e.preventDefault()});
 addEventListener('drop',e=>{if(!hasF(e))return;n=0;ov.classList.remove('on');if(e.target.closest&&e.target.closest('input[type=file]'))return;e.preventDefault();
  const fs=[...e.dataTransfer.files].filter(f=>/\.zip$/i.test(f.name));if(!fs.length)return toast('Drop .zip files to add mods');if(!S.categories.length)return;
  if($('#panel').hidden||$('#bulk').hidden){SEL=null;markSel();renderBulk();showPanel('bulk')}BULK_INGEST(fs)})}
/* shortcuts: "/" focuses search; the changes chip opens Publish */
addEventListener('keydown',e=>{if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)&&!document.querySelector('dialog[open]')){e.preventDefault();$('#q').focus()}});
$('#changes').onclick=()=>$('#bPublish').click();$('#changes').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('#bPublish').click()}};
$('#bSync').onclick=()=>runJob(api('/api/sync',{}),'Sync (git pull)');
$('#bTerrains').onclick=()=>{const d=$('#dlg'),T=S.terrains||{items:[]};
 const rows=T.items.map(x=>{const ok=x.vpkExists&&x.mod;const why=!x.vpkExists?`<span class="bad">${esc(x.vpk)} not found in the game folder</span>`:!x.mod?'<span class="bad">no mod in mods.json uses this file</span>':x.inManifest?'in releases, will be replaced':'not in releases yet, will be added';
  return `<label class="chk"><input type="checkbox" class="tz" value="${esc(x.zip)}" ${ok?'checked':'disabled'}><span>${esc(x.mod||x.zip)}<small class="muted" style="display:block">${esc(x.zip)} · ${why}</small></span></label>`}).join('');
 const bad=!T.baseOk;
 d.innerHTML=`<h2>Update terrains</h2>
 <div class="note">${ic('info')}<span>Rebuilds the terrain archives from the game's custom maps (<b>${esc(T.mapsDir||'')}</b>), uploads all selected ones to the releases repo in one run and marks them as updated. Takes a while and needs free disk space (a full copy of dota.vpk per terrain, removed after each one). mods.json changes locally until you press Publish.</span></div>
 ${T.baseOk?'':'<p class="bad">dota.vpk not found in that folder. Start admin.py with --dota-maps-dir.</p>'}${T.venvReady?'':'<p class="muted">First run: a Python venv with the “vpk” package will be created automatically (needs internet).</p>'}
 <div class="row" style="margin-top:8px"><button class="tonal sm fit" id="tzAll">Select all / none</button></div>
 <div style="max-height:44vh;overflow:auto">${rows||'<p class="muted">No terrains configured.</p>'}</div>
 <label class="chk"><input type="checkbox" id="tzMark" checked><span>Mark as updated (meta.date and “recently added”)</span></label>
 <div class="row" style="margin-top:20px;justify-content:flex-end"><button class="fit" onclick="dlg.close()">Cancel</button><button class="filled fit" id="tzGo" ${bad?'disabled':''}>${ic('landscape')}Build and upload</button></div>`;
 d.showModal();
 $('#tzAll').onclick=()=>{const b=[...d.querySelectorAll('.tz:not(:disabled)')],on=b.some(x=>!x.checked);b.forEach(x=>x.checked=on)};
 $('#tzGo').onclick=()=>{const only=[...d.querySelectorAll('.tz:checked')].map(x=>x.value);if(!only.length)return toast('Select at least one terrain');const mark=$('#tzMark').checked;d.close();
  runJob(api('/api/terrains/update',{only,markUpdated:mark}),'Update terrains ('+only.length+')')}};
$('#bBackgrounds').onclick=()=>{const d=$('#dlg'),B=S.backgrounds||{};
 const ready=B.panoramaFiles>0&&B.count>0;
 d.innerHTML=`<h2>Update backgrounds</h2>
 <div class="note">${ic('info')}<span>Downloads every background tagged <b>image</b> or <b>video</b> (${B.count||0}, ${B.inReleases||0} found in releases), keeps only the webm inside each vpk as <b>dota2pornfx/d2pfx_bg.webm</b>, adds your new panorama files to the vpk root, repacks vpk and zip under the old name and puts the result into <b>${esc(B.tempDir||'')}</b>. Nothing is uploaded until you confirm.</span></div>
 ${B.panoramaFiles?`<p class="muted">Panorama folder: <b>${esc(B.panoramaDir||'')}</b> (${B.panoramaFiles} file(s))</p>`:`<p class="bad">Panorama folder is empty: ${esc(B.panoramaDir||'')}</p>`}
 ${B.venvReady?'':'<p class="muted">First run: a Python venv with the “vpk” package will be created automatically (needs internet).</p>'}
 <label class="chk"><input type="checkbox" id="bgMark" checked><span>Mark as updated after the upload (meta.date and “recently added”)</span></label>
 <div class="row" style="margin-top:20px;justify-content:flex-end"><button class="fit" onclick="dlg.close()">Cancel</button><button class="filled fit" id="bgGo" ${ready?'':'disabled'}>${ic('wallpaper')}Download and build</button></div>`;
 d.showModal();
 $('#bgGo').onclick=async()=>{const mark=$('#bgMark').checked;d.close();
  const ok=await runJob(api('/api/backgrounds/build',{}),'Update backgrounds: build');
  if(!ok)return;
  const dir=(S.backgrounds||{}).tempDir||'';
  if(!await ask('Continue upload?','Check the archives in '+dir+' and delete the ones you do not want. Everything left in that folder will be uploaded to releases.','Upload'))return;
  runJob(api('/api/backgrounds/upload',{markUpdated:mark}),'Update backgrounds: upload')}};
$('#bValidate').onclick=()=>runJob(api('/api/validate',{}),'Validate');
$('#bUndo').onclick=async()=>{if(!await ask('Undo last change?','Restores the previous version of mods.json. Previews and release files are not reverted.','Undo'))return;try{await api('/api/undo',{});await refresh();SEL&&openMod(SEL.c,SEL.n)}catch(e){toast(e.message)}};

/* ===================== v3: selection, move, duplicates, publish preview, styles, authors ===================== */
const SELS=new Map();let LASTPICK=null;
const selKey=(c,n)=>c+'\u0001'+n;
const selItems=()=>[...SELS.values()];
function selUI(){markSel();const n=SELS.size;$('#selBar').hidden=!n;$('#selCnt').textContent=n+' selected';document.body.classList.toggle('selmode',n>0)}
function clearSel(){SELS.clear();LASTPICK=null;selUI()}
function pruneSel(){if(!SELS.size)return;const have=new Set(S.mods.map(m=>selKey(m.category,m.name)));[...SELS.keys()].forEach(k=>{if(!have.has(k))SELS.delete(k)});selUI()}
function toggleSel(c,n,range){const k=selKey(c,n);
 if(range&&LASTPICK){const cards=[...document.querySelectorAll('#list .mcard[data-c]')],ks=cards.map(e=>selKey(e.dataset.c,e.dataset.n)),a=ks.indexOf(LASTPICK),b=ks.indexOf(k);
  if(a>=0&&b>=0){const i=Math.min(a,b),j=Math.max(a,b);for(let x=i;x<=j;x++)SELS.set(ks[x],{category:cards[x].dataset.c,name:cards[x].dataset.n})}}
 else if(SELS.has(k))SELS.delete(k);else SELS.set(k,{category:c,name:n});
 LASTPICK=k;selUI()}
$('#list').addEventListener('click',ev=>{const card=ev.target.closest('.mcard');if(!card||!card.dataset.c)return;const c=card.dataset.c,n=card.dataset.n;
 if(ev.target.closest('.cb')||ev.ctrlKey||ev.metaKey||SELS.size){ev.preventDefault();toggleSel(c,n,ev.shiftKey);return}openMod(c,n)});
$('#list').addEventListener('keydown',ev=>{const card=ev.target.closest&&ev.target.closest('.mcard');if(!card||ev.target!==card||!card.dataset.c)return;
 if(ev.key==='Enter'){ev.preventDefault();openMod(card.dataset.c,card.dataset.n)}else if(ev.key===' '){ev.preventDefault();toggleSel(card.dataset.c,card.dataset.n,ev.shiftKey)}});
addEventListener('keydown',e=>{if(e.key==='Escape'&&SELS.size&&!document.querySelector('dialog[open]')&&$('#panel').hidden)clearSel()});
$('#sbClr').onclick=clearSel;
$('#sbAll').onclick=()=>{document.querySelectorAll('#list .mcard[data-c]').forEach(e=>SELS.set(selKey(e.dataset.c,e.dataset.n),{category:e.dataset.c,name:e.dataset.n}));selUI()};

async function bulkApi(body,items){try{const r=await api('/api/mods/bulk',{...body,items:items||selItems()});BUST=Date.now();await refresh();return r}catch(e){toast(e.message);return null}}
function afterBulk(){if(!SEL)return;if(S.mods.some(m=>m.category===SEL.c&&m.name===SEL.n))openMod(SEL.c,SEL.n);else closePanel()}

/* authors + tags for the selection */
$('#sbMeta').onclick=()=>{const d=$('#dlg'),items=selItems(),map=new Map();
 [...new Set(items.map(x=>x.category))].forEach(c=>((S.tagOptions||{})[c]||[]).forEach(o=>{if(!map.has(o.key))map.set(o.key,{key:o.key,label:o.label,off:false})}));
 S.tagOptions['__sel']=[...map.values()].sort((a,b)=>cmpAZ(a.label,b.label));
 d.innerHTML=`<h2>Authors and tags</h2><p>${items.length} mod${items.length>1?'s':''} selected.</p>
  <section class="sect inl"><h3>${ic('person')}Authors</h3><select id="mA" aria-label="Authors mode"><option value="add">Add these authors</option><option value="remove">Remove these authors</option><option value="set">Replace all authors with these</option></select><div id="mAuth"></div></section>
  <section class="sect inl"><h3>${ic('sell')}Tags</h3><select id="mT" aria-label="Tags mode"><option value="add">Turn these tags on</option><option value="remove">Remove these tags</option></select><div id="mTags"></div></section>
  <div class="dactions"><button class="fit" onclick="dlg.close()">Cancel</button><button class="filled fit" id="mGo">${ic('check')}Apply</button></div>`;
 d.className='wide';d.showModal();const AP=authorPicker($('#mAuth'),[]),TP=tagPicker($('#mTags'),'__sel',{});
 $('#mGo').onclick=async()=>{const au=AP.get(),mode=$('#mA').value,tags=TP.get(),keys=Object.keys(tags).filter(k=>tags[k]===true);
  if(!au.authors.length&&!keys.length&&mode!=='set')return toast('Pick authors or tags first');
  if(mode==='set'&&!au.authors.length&&!await ask('Remove all authors?','The selected mods will have no author.','Remove',true))return;
  $('#mGo').disabled=true;const r=await bulkApi({action:'meta',authors:{mode,names:au.authors,newAuthors:au.newAuthors},tags:{mode:$('#mT').value,keys}});$('#mGo').disabled=false;
  if(r){d.close();toast(r.changed+' mod(s) changed'+(r.skipped?', '+r.skipped+' skipped':'')+(r.added&&r.added.length?'\nAdded to constants.json: '+r.added.join(', '):'')+(r.warn?'\n'+r.warn:'')+'\nLocal until you press Publish.');afterBulk()}}};

/* move: another category and/or group (also used from the edit panel for one mod) */
function moveDialog(items){const d=$('#dlg'),cats=S.categories,cur=items[0].category;
 d.innerHTML=`<h2>Move ${items.length>1?items.length+' mods':'mod'}</h2><label style="margin-top:0">Category</label><select id="mvCat">${cats.map(c=>`<option${c.id===cur?' selected':''}>${esc(c.id)}</option>`).join('')}</select><div id="mvGroup"></div>
  <div class="note" id="mvNote">${ic('info')}<span></span></div>
  <div class="dactions"><button class="fit" onclick="dlg.close()">Cancel</button><button class="filled fit" id="mvGo">${ic('drive_file_move')}Move</button></div>`;
 const grp=()=>{const c=cats.find(x=>x.id===$('#mvCat').value);$('#mvGroup').innerHTML=c&&c.grouped?`<label>Group</label><select id="mvG">${c.groups.map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('')}<option value="">(new group…)</option></select><input type="text" id="mvGN" placeholder="New group name" hidden style="margin-top:8px">`:'';
  const s=$('#mvG');if(s)s.onchange=()=>{$('#mvGN').hidden=s.value!==''};
  $('#mvNote span').textContent=$('#mvCat').value!==cur?'Previews move now. In the releases repo the zip entries get the new category when you press Publish.':(c&&c.grouped?'The mod goes to the end of the chosen group.':'This category has no groups: choose another category.')};
 $('#mvCat').onchange=grp;grp();d.showModal();
 $('#mvGo').onclick=async()=>{const gs=$('#mvG'),to=$('#mvCat').value;$('#mvGo').disabled=true;
  const r=await bulkApi({action:'move',toCategory:to,groupId:gs?gs.value:'',groupName:gs&&gs.value===''?$('#mvGN').value:''},items);$('#mvGo').disabled=false;if(!r)return;d.close();
  if(items.length===1&&r.changed){SEL={c:to,n:items[0].name};markSel();openMod(to,items[0].name)}else{clearSel();afterBulk()}
  toast(r.changed+' moved'+(r.skipped?', '+r.skipped+' unchanged':'')+'\nLocal until you press Publish.')}}
$('#sbMove').onclick=()=>moveDialog(selItems());

$('#sbUpd').onclick=async()=>{const n=SELS.size;if(!await ask('Mark '+n+' mod(s) as updated?','Sets meta.date and puts them into “recently added”, so Discord says “Updated”.','Mark updated'))return;
 const r=await bulkApi({action:'recent'});if(r)toast(r.changed+' mod(s) marked as updated\nLocal until you press Publish.')};

$('#sbDel').onclick=()=>{const d=$('#dlg'),items=selItems();
 d.innerHTML=`<h2>Delete ${items.length} mod${items.length>1?'s':''}?</h2><p>They are removed from mods.json and their preview images are deleted. You can undo the mods.json change before you publish (previews are not restored).</p><p><b>${items.slice(0,8).map(x=>esc(x.name)).join(', ')}${items.length>8?' …':''}</b></p>
  <label class="chk"><input type="checkbox" id="dlF" checked><span>Also remove the zip files from the releases repo (done on Publish)</span></label>
  <div class="dactions"><button class="fit" onclick="dlg.close()">Cancel</button><button class="filled fit dng" id="dlGo">${ic('delete')}Delete</button></div>`;d.showModal();
 $('#dlGo').onclick=async()=>{$('#dlGo').disabled=true;const r=await bulkApi({action:'delete',removeFiles:$('#dlF').checked});if(!r){$('#dlGo').disabled=false;return}d.close();clearSel();afterBulk();
  toast(r.changed+' deleted'+(r.queued.length?'\n'+r.queued.length+' file(s) queued for removal on Publish':'')+(r.packWarnings.length?'\n\nWARNING: still listed in packs:\n'+r.packWarnings.join('\n'):''),r.packWarnings.length?15000:6000)}};

/* duplicates */
$('#tDup').onclick=async()=>{const d=$('#dlg');d.className='wide';d.innerHTML='<h2>Duplicates</h2><div class="loading">Looking for duplicates…</div>';d.showModal();
 let r;try{r=await api('/api/duplicates')}catch(e){d.innerHTML=`<h2>Duplicates</h2><p class="bad">${esc(e.message)}</p><div class="dactions"><button class="fit" onclick="dlg.close()">Close</button></div>`;return}
 const K={content:['Identical zip content','content_copy'],name:['Same name','badge'],similar:['Similar names','compare_arrows']};
 const rows=r.groups.map((g,gi)=>`<section class="sect inl"><h3>${ic(K[g.kind][1])}${K[g.kind][0]} <span class="chip">${g.items.length}</span><button class="tonal sm fit dEx" data-g="${gi}" style="margin-left:auto">Check all but first</button></h3>${g.items.map((m,mi)=>`<div class="ref">${m.name?`<input type="checkbox" class="tz dchk" data-g="${gi}" data-m="${mi}" aria-label="Select">`:'<span style="width:24px"></span>'}${m.preview?`<img class="thumb" loading="lazy" src="${pvT(m.category,m.preview)}" alt="">`:`<div class="thumb">${ic('hide_image')}</div>`}<div class="grow"><b>${esc(m.name||m.file)}</b><small>${esc(m.category)}${m.group?' / '+esc(m.group):''}${m.name?(m.file?' · '+esc(m.file):''):' · not in the catalog'}</small></div>${m.name?`<button class="tonal sm fit dOpen" data-g="${gi}" data-m="${mi}">Open</button>`:''}</div>`).join('')}</section>`).join('');
 d.innerHTML=`<h2>Duplicates</h2><p>${r.total?r.total+' group'+(r.total>1?'s':'')+' found'+(r.total>r.groups.length?' (showing '+r.groups.length+')':'')+'. Check the extras, then select them to delete in one go.':'No duplicates found.'}${r.manifestOk?'':' The releases manifest was not found, so identical zip content could not be checked.'}</p>
  <div class="dlist">${rows}</div><div class="dactions"><button class="fit" onclick="dlg.close()">Close</button>${r.total?`<button class="filled fit" id="dSel">${ic('checklist')}Select checked</button>`:''}</div>`;
 const chk=(g,m)=>d.querySelector(`.dchk[data-g="${g}"][data-m="${m}"]`);
 d.querySelectorAll('.dEx').forEach(b=>b.onclick=()=>{const g=+b.dataset.g;r.groups[g].items.forEach((m,mi)=>{const c=chk(g,mi);if(c)c.checked=mi>0})});
 d.querySelectorAll('.dOpen').forEach(b=>b.onclick=()=>{const m=r.groups[+b.dataset.g].items[+b.dataset.m];d.close();openMod(m.category,m.name)});
 const sb=$('#dSel');if(sb)sb.onclick=()=>{let n=0;d.querySelectorAll('.dchk:checked').forEach(c=>{const m=r.groups[+c.dataset.g].items[+c.dataset.m];SELS.set(selKey(m.category,m.name),{category:m.category,name:m.name});n++});
  if(!n)return toast('Check at least one mod');d.close();selUI();toast(n+' mod(s) selected. Use the bar at the bottom to delete or move them.')}};

/* publish preview */
const diffHtml=t=>String(t||'').split('\n').map(l=>{const c=l[0]==='+'?'df-a':l[0]==='-'?'df-d':l[0]==='@'||l[0]==='…'?'df-h':'';return c?`<span class="${c}">${esc(l)}</span>`:esc(l)}).join('\n');
$('#bPublish').onclick=async()=>{const d=$('#dlg');d.className='wide';d.innerHTML='<h2>Publish</h2><div class="loading">Comparing with the last commit…</div>';d.showModal();
 let P=null;try{P=await api('/api/publish/preview')}catch(e){}
 const K={added:['Added','add_circle'],changed:['Changed','edit'],removed:['Removed','remove_circle'],renamed:['Renamed','drive_file_rename_outline'],moved:['Moved','drive_file_move']};
 const item=x=>`<details class="pvi"><summary><span class="pvt">${x.preview?`<img src="${pvT(x.category,x.preview)}" loading="lazy" alt="" onerror="this.remove()">`:`<span class="pvn">${ic(K[x.kind][1])}</span>`}</span><span class="grow"><b>${esc(x.name)}</b><small>${x.oldName&&x.oldName!==x.name?esc(x.oldName)+' → ':''}${x.oldCategory&&x.oldCategory!==x.category?esc(x.oldCategory)+' → ':''}${esc(x.category)}${x.group?' / '+esc(x.group):''}</small>${x.details.length?`<small class="det">${x.details.map(esc).join(' · ')}</small>`:''}</span><span class="chip kd-${x.kind}">${K[x.kind][0]}</span></summary><pre class="diff">${diffHtml(x.diff)}</pre></details>`;
 let body;
 if(P&&P.baseline){const au=P.authors||{};const aparts=[...(au.added||[]).map(x=>'+'+x),...(au.removedAuthors||[]).map(x=>'−'+x),...(au.changedAuthors||[]).map(x=>x+' (link)')];
  body=`<div class="chips" style="margin-bottom:8px">${Object.entries(P.counts).map(([k,v])=>`<span class="chip kd-${k}">${ic(K[k][1])}${v} ${K[k][0].toLowerCase()}</span>`).join('')||'<span class="chip">No changes in mods.json</span>'}${S.changes.length?`<span class="chip">${S.changes.length} changed file(s)</span>`:''}</div>
   <div class="pvlist">${P.items.map(item).join('')}${P.more?`<p class="muted">… and ${P.more} more</p>`:''}</div>${aparts.length?`<div class="note" style="margin-top:10px">${ic('person')}<span><b>Authors (constants.json)</b><br>${aparts.map(esc).join(', ')}</span></div>`:''}`}
 else body=`<div class="note"><span><b>Local changes</b><br>${S.changes.map(esc).join('<br>')||'none'}</span></div>`;
 const rm=(P?P.pendingRemove:S.pendingRemove)||[],rn=(P?P.pendingRename:S.pendingRename)||[],rc=(P&&P.pendingRecat)||[];
 d.innerHTML=`<h2>Publish</h2>${body}
  ${rm.length?`<div class="note"><span><b>Will be removed from releases after the push</b><br>${rm.map(k=>esc(k)+' <a href="#" data-k="'+esc(k)+'" class="uq">cancel</a>').join('<br>')}</span></div>`:''}
  ${rn.length?`<div class="note"><span><b>Will be renamed in releases after the push</b><br>${rn.map(r=>esc(r.old)+' → '+esc(r.new)).join('<br>')}</span></div>`:''}
  ${rc.length?`<div class="note"><span><b>Will move to another category in releases</b><br>${rc.map(r=>esc(r.name)+': '+esc(r.category)+' → '+esc(r.newCategory)).join('<br>')}</span></div>`:''}
  ${P&&P.other&&P.other.length?`<div class="note">${ic('folder_open')}<span><b>Other changed files in the repo (${P.other.length})</b><br>${P.other.slice(0,12).map(l=>esc(l.trim())).join('<br>')}${P.other.length>12?'<br>…':''}<br><label class="chk" style="margin:8px 0 0"><input type="checkbox" id="pOther" checked><span>Commit and push these too</span></label></span></div>`:''}
  <label>Commit message</label><input type="text" id="pMsg" value="${esc(P?P.suggest:'chore: update mods via admin')}">
  <label class="chk"><input type="checkbox" id="pPipe"><span>Also run the Pipeline manually (not needed when mods.json changed, the push starts it)</span></label>
  <div class="dactions"><button class="fit" onclick="dlg.close()">Cancel</button><button class="filled fit" id="pGo">${ic('cloud_upload')}Publish</button></div>`;
 d.querySelectorAll('.uq').forEach(a=>a.onclick=async e=>{e.preventDefault();await api('/api/unqueue',{key:a.dataset.k});d.close();await refresh()});
 $('#pGo').onclick=()=>{const m=$('#pMsg').value,rp=$('#pPipe').checked,io=$('#pOther')?$('#pOther').checked:true;d.close();runJob(api('/api/publish',{message:m,runPipeline:rp,includeOther:io}),'Publish')}};
$('#dlg').addEventListener('close',()=>{$('#dlg').className=''});

/* styles editor (edit panel) */
function stylesSect(entry,c){const rows=entry.styles.map((s,i)=>`<div class="srow" data-i="${i}"><span class="grip" title="Drag to reorder">${ic('drag_indicator')}</span>${s.preview?`<img class="sthumb" loading="lazy" src="${pvT(c,s.preview)}" alt="">`:'<div class="sthumb"></div>'}<input type="text" class="sl" value="${esc(s.label||'')}" aria-label="Style label"><input type="color" class="sc" value="${/^#[0-9a-fA-F]{6}$/.test(s.color||'')?s.color:'#888888'}" aria-label="Style colour"><button type="button" class="icon-btn sUp" aria-label="Move up">${ic('keyboard_arrow_up')}</button><button type="button" class="icon-btn sDn" aria-label="Move down">${ic('keyboard_arrow_down')}</button><button type="button" class="icon-btn danger sRm" aria-label="Delete style">${ic('delete')}</button></div>`).join('');
 return `<section class="sect"><h3>${ic('style')}Styles <span class="chip">${entry.styles.length}</span></h3><div id="stRows">${rows}</div>
  <label class="chk"><input type="checkbox" id="stRmF" checked><span>Deleted styles: also remove their zip files from the releases repo (done on Publish)</span></label>
  <div class="row" style="margin-top:10px"><button class="filled fit" id="stSave">${ic('save')}Save styles</button><span class="muted">Labels and colours only: file names stay as they are.</span></div></section>`}
function wireStyles(c,n){const box=$('#stRows');if(!box)return;let drag=null;const rows=()=>[...box.children];
 box.onclick=e=>{const r=e.target.closest('.srow');if(!r)return;
  if(e.target.closest('.sUp')){if(r.previousElementSibling)box.insertBefore(r,r.previousElementSibling)}
  else if(e.target.closest('.sDn')){if(r.nextElementSibling)box.insertBefore(r.nextElementSibling,r)}
  else if(e.target.closest('.sRm')){if(!r.classList.contains('gone')&&rows().filter(x=>!x.classList.contains('gone')).length<2)return toast('A styled mod needs at least one style');r.classList.toggle('gone')}};
 box.addEventListener('pointerdown',e=>{const g=e.target.closest('.grip');if(g)g.closest('.srow').draggable=true});
 box.addEventListener('dragstart',e=>{const r=e.target.closest('.srow');if(!r||!r.draggable){e.preventDefault();return}drag=r;r.classList.add('dragging');e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain','style')}catch(x){}});
 box.addEventListener('dragover',e=>{if(!drag)return;e.preventDefault();const t=e.target.closest('.srow');if(t&&t!==drag){const b=t.getBoundingClientRect();box.insertBefore(drag,e.clientY>b.top+b.height/2?t.nextSibling:t)}});
 box.addEventListener('dragend',()=>{if(drag){drag.classList.remove('dragging');drag.draggable=false;drag=null}});
 $('#stSave').onclick=async()=>{const live=rows().filter(r=>!r.classList.contains('gone')),gone=rows().length-live.length;
  const order=live.map(r=>({from:+r.dataset.i,label:r.querySelector('.sl').value.trim(),color:r.querySelector('.sc').value}));
  if(gone&&!await ask('Delete '+gone+' style'+(gone>1?'s':'')+'?','Their preview images are deleted'+($('#stRmF').checked?' and their zip files are removed from releases on Publish':'')+'.','Delete',true))return;
  try{const r=await api('/api/mod/styles',{category:c,name:n,styles:order,removeFiles:$('#stRmF').checked});await refresh();openMod(c,n);toast('Styles saved'+(r.dropped?'\n'+r.dropped+' deleted':'')+'\nLocal until you press Publish.')}catch(e){toast(e.message)}}}

/* authors screen */
const nk=t=>translit(String(t)).toLowerCase().replace(/[^a-z0-9]+/g,'');
function authorData(){const m=new Map();(S.authors||[]).forEach(a=>m.set(a.name.toLowerCase(),{name:a.name,url:a.url||'',mods:[],known:true}));
 S.mods.forEach(x=>(x.authors||[]).forEach(a=>{const k=a.toLowerCase();if(!m.has(k))m.set(k,{name:a,url:'',mods:[],known:false});m.get(k).mods.push(x)}));
 return [...m.values()].sort((a,b)=>cmpAZ(a.name,b.name))}
function renderAuthors(openName){const box=$('#authors'),A=authorData(),dup=new Map(),st=$('#panel').scrollTop;
 A.forEach(a=>{const k=nk(a.name);if(k){if(!dup.has(k))dup.set(k,0);dup.set(k,dup.get(k)+1)}});
 box.innerHTML=`<div class="addhead"><h2>Authors</h2></div>
  <section class="sect"><h3>${ic('person_add')}New author</h3><div class="row"><input type="text" id="auNew" placeholder="Name" autocomplete="off"><input type="text" id="auNewUrl" placeholder="https://t.me/…" autocomplete="off"><button class="filled fit" id="auAdd">${ic('add')}Add</button></div></section>
  <div style="margin:12px 12px 0"><label class="field" style="display:flex;margin:0"><span class="ms">search</span><input type="search" id="auQ" placeholder="Filter ${A.length} authors…" autocomplete="off"></label></div>
  <div id="auList">${A.map(a=>`<details class="arow" data-n="${esc(a.name)}"><summary><span class="av">${esc([...a.name][0]||'?').toUpperCase()}</span><span class="grow"><b>${esc(a.name)}</b><small>${a.url?esc(a.url):'no link'}</small></span>${dup.get(nk(a.name))>1?`<span class="chip kd-renamed" title="Looks like another author">${ic('content_copy')}duplicate?</span>`:''}${a.known?'':'<span class="chip warn">not in constants</span>'}<span class="chip">${a.mods.length}</span></summary><div class="abody"></div></details>`).join('')||'<p class="muted" style="padding:20px">No authors yet.</p>'}</div>`;
 const act=async(body,msg)=>{try{const x=await api('/api/authors/save',body);await refresh();renderAuthors(x.name||body.name);toast(msg+(x.changed?'\n'+x.changed+' mod(s) updated':'')+'\nLocal until you press Publish.')}catch(e){toast(e.message)}};
 $('#auAdd').onclick=()=>act({action:'add',name:$('#auNew').value,url:$('#auNewUrl').value},'Author added');
 $('#auQ').oninput=e=>{const q=e.target.value.trim().toLowerCase();box.querySelectorAll('.arow').forEach(r=>r.hidden=!!q&&!r.dataset.n.toLowerCase().includes(q))};
 const fill=(r,a)=>{const others=A.filter(x=>x!==a);
  r.querySelector('.abody').innerHTML=`<label>Link</label><div class="row"><input type="text" class="auUrl" value="${esc(a.url)}" placeholder="https://…"><button class="tonal sm fit auSaveUrl">${ic('save')}Save</button></div>
   <label>Name</label><div class="row"><input type="text" class="auName" value="${esc(a.name)}"><button class="tonal sm fit auRen">${ic('edit')}Rename</button></div>
   ${others.length?`<label>Merge into another author</label><div class="row"><select class="auInto">${others.map(x=>`<option>${esc(x.name)}</option>`).join('')}</select><button class="tonal sm fit auMerge">${ic('merge')}Merge</button></div>`:''}
   <div class="row" style="margin-top:12px"><button class="tonal sm fit auShow">${ic('filter_alt')}Show in catalog</button><button class="danger sm fit auDel"${a.mods.length?' disabled title="Used by mods: merge it into another author instead"':''}>${ic('delete')}Delete</button></div>
   ${a.mods.length?`<label>Mods (${a.mods.length})</label><div class="amods">${a.mods.map(m=>`<div class="amod" data-c="${esc(m.category)}" data-n="${esc(m.name)}">${m.preview?`<img loading="lazy" src="${pvT(m.category,m.preview)}" alt="">`:''}<div class="amn">${esc(m.name)}</div></div>`).join('')}</div>`:''}`;
  const q=s=>r.querySelector(s);
  q('.auSaveUrl').onclick=()=>act({action:'url',name:a.name,url:q('.auUrl').value},'Link saved');
  q('.auRen').onclick=async()=>{const v=q('.auName').value.trim();if(!v||v===a.name)return toast('Type a new name');const clash=A.some(x=>x!==a&&x.name.toLowerCase()===v.toLowerCase());
   if(clash&&!await ask('Merge authors?','“'+v+'” already exists. All mods of “'+a.name+'” will use “'+v+'” and “'+a.name+'” is removed.','Merge'))return;
   act({action:'rename',name:a.name,newName:v,merge:clash},clash?'Authors merged':'Author renamed')};
  const mg=q('.auMerge');if(mg)mg.onclick=async()=>{const into=q('.auInto').value;if(!await ask('Merge into “'+into+'”?','All mods of “'+a.name+'” will use “'+into+'” and “'+a.name+'” is removed.','Merge'))return;act({action:'merge',names:[a.name],into},'Authors merged')};
  q('.auShow').onclick=()=>{$('#q').value='@'+a.name.toLowerCase();renderList();if(innerWidth<=900)closePanel()};
  q('.auDel').onclick=async()=>{if(!await ask('Delete “'+a.name+'”?','Removes the author from constants.json.','Delete',true))return;act({action:'delete',name:a.name},'Author deleted')};
  r.querySelectorAll('.amod').forEach(e=>e.onclick=()=>openMod(e.dataset.c,e.dataset.n))};
 box.querySelectorAll('.arow').forEach(r=>r.addEventListener('toggle',()=>{if(r.open&&!r.dataset.f){r.dataset.f=1;fill(r,A.find(a=>a.name===r.dataset.n))}}));
 if(openName){const r=[...box.querySelectorAll('.arow')].find(x=>x.dataset.n.toLowerCase()===String(openName).toLowerCase());if(r)r.open=true}
 $('#panel').scrollTop=st}
$('#tAuthors').onclick=()=>{SEL=null;markSel();renderAuthors();showPanel('authors')};

const dlg=$('#dlg');refresh().then(()=>{if(!S.mods.length){renderAdd();showPanel('add')}});
</script></body></html>"""


# embedded terrain tool (written to ~/.d2pfx-admin/terrains-tool on use)

TERRAIN_SCRIPT = r'''"""Rebuilds the terrain mod archives (dota.vpk replacement + Guide.txt) from the game's custom map VPKs.

Written and started by admin.py ("Update terrains" button) inside its own venv (pip package: vpk).
Exit code: 0 = everything built, 1 = bad setup, 2 = some terrains were not built.
"""
import argparse
import gc
import json
import logging
import os
import shutil
import sys
import zipfile
from pathlib import Path


log = logging.getLogger("terrains")


def extract_vpk(vpk_path: Path, dest_dir: Path) -> int:
    import vpk

    dest_dir.mkdir(parents=True, exist_ok=True)
    dir_variant = vpk_path.parent / (vpk_path.stem + "_dir.vpk")
    target = dir_variant if dir_variant.exists() else vpk_path
    log.info("  Extracting: %s", target.name)

    count = 0
    pak = vpk.open(str(target))
    for file_path in pak:
        try:
            entry = pak.get_file(file_path)
            out = dest_dir / file_path
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(entry.read())
            count += 1
        except Exception as exc:  # noqa: BLE001
            log.warning("    Skipped %s: %s", file_path, exc)
    gc.collect()
    log.info("  Extracted %d files from %s", count, target.name)
    return count


def remove_extra_vmaps(content_dir: Path, keep_name: str = "dota.vmap_c") -> None:
    removed = 0
    for vmap_file in content_dir.rglob("*.vmap_c"):
        if vmap_file.name != keep_name:
            vmap_file.unlink()
            removed += 1
            log.info("    Removed extra vmap: %s", vmap_file.relative_to(content_dir))
    if removed:
        log.info("  Removed %d extra .vmap_c file(s)", removed)


def build_vpk(source_dir: Path, output_vpk: Path) -> None:
    import vpk

    log.info("  Building VPK from: %s", source_dir.name)
    output_vpk.parent.mkdir(parents=True, exist_ok=True)
    new_pak = vpk.new(str(output_vpk))
    new_pak.read_dir(str(source_dir))
    new_pak.save(str(output_vpk))
    log.info("  VPK saved: %s (%.1f MB)", output_vpk.name, output_vpk.stat().st_size / 1_048_576)


def create_zip(zip_path: Path, dota_vpk: Path, guide_src: Path) -> None:
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    log.info("  Creating archive: %s", zip_path.name)
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.write(dota_vpk, arcname="maps/dota.vpk")
        zf.write(guide_src, arcname="Guide.txt")
    log.info("  Archive ready: %s (%.1f MB)", zip_path.name, zip_path.stat().st_size / 1_048_576)


def process_mod(maps_dir, work_dir, output_dir, guide, base_dir, custom_vpk_name, zip_name) -> bool:
    custom_vpk_path = maps_dir / custom_vpk_name
    if not custom_vpk_path.exists():
        log.warning("Skipping (not found): %s", custom_vpk_name)
        return False

    mod_root = work_dir / Path(zip_name).stem
    mod_work = mod_root / "content"
    maps_out = mod_root / "maps"
    log.info("")
    log.info("Processing: %s -> %s", custom_vpk_name, zip_name)
    try:
        log.info("  Copying base content...")
        shutil.copytree(str(base_dir), str(mod_work), dirs_exist_ok=True)
        extract_vpk(custom_vpk_path, mod_work)
        remove_extra_vmaps(mod_work)
        maps_out.mkdir(parents=True, exist_ok=True)
        build_vpk(mod_work, maps_out / "dota.vpk")
        create_zip(output_dir / zip_name, maps_out / "dota.vpk", guide)
    finally:
        shutil.rmtree(mod_root, ignore_errors=True)  # a full copy of dota.vpk per terrain: free the disk at once
    return True


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    logging.basicConfig(level=logging.INFO, format="%(message)s", handlers=[logging.StreamHandler(sys.stdout)])

    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--maps-dir", type=Path, required=True)
    ap.add_argument("--map-file", type=Path, required=True, help="json: {custom vpk: zip name}")
    ap.add_argument("--output-dir", type=Path, required=True)
    ap.add_argument("--work-dir", type=Path, required=True)
    ap.add_argument("--guide", type=Path, required=True)
    ap.add_argument("--only", nargs="*", default=[], metavar="ZIP", help="build only these archives")
    ap.add_argument("--keep-work", action="store_true")
    a = ap.parse_args()

    vpk_to_zip = json.loads(a.map_file.read_text(encoding="utf-8"))
    selected = {v: z for v, z in vpk_to_zip.items() if not a.only or z in a.only}
    unknown = [z for z in a.only if z not in vpk_to_zip.values()]
    errors = [f"Unknown archive: {z}" for z in unknown]
    if not a.maps_dir.exists():
        errors.append(f"Maps folder not found: {a.maps_dir}")
    elif not (a.maps_dir / "dota.vpk").exists():
        errors.append(f"Base VPK not found: {a.maps_dir / 'dota.vpk'}")
    if not a.guide.exists():
        errors.append(f"Guide.txt not found: {a.guide}")
    try:
        import vpk  # noqa: F401
    except ImportError:
        errors.append("Python package 'vpk' is missing: pip install vpk")
    if errors:
        for m in errors:
            log.error(m)
        sys.exit(1)

    a.output_dir.mkdir(parents=True, exist_ok=True)
    a.work_dir.mkdir(parents=True, exist_ok=True)
    success, failed = [], []
    try:
        log.info("Extracting base dota.vpk")
        base_dir = a.work_dir / "_base"
        extract_vpk(a.maps_dir / "dota.vpk", base_dir)
        log.info("")
        log.info("Processing %d terrain(s)", len(selected))
        for vpk_name, zip_name in selected.items():
            try:
                ok = process_mod(a.maps_dir, a.work_dir, a.output_dir, a.guide, base_dir, vpk_name, zip_name)
            except Exception as exc:  # noqa: BLE001
                log.error("Error processing %s: %s", vpk_name, exc, exc_info=True)
                ok = False
            (success if ok else failed).append(zip_name)
    finally:
        if not a.keep_work:
            shutil.rmtree(a.work_dir, ignore_errors=True)

    log.info("")
    log.info("Built: %d, failed/skipped: %d", len(success), len(failed))
    for z in failed:
        log.warning("  not built: %s", z)
    sys.exit(2 if failed else 0)


if __name__ == "__main__":
    main()
'''

TERRAIN_GUIDE = r"""-----------------------------------------ENGLISH-------------------------------------------

Create a folder dota_123 in steamapps/common/dota 2 beta/game/
Move the maps folder to dota_123 folder: steamapps/common/dota 2 beta/game/dota_123/
In the launch options: -language 123

If you are using minify, place the maps folder in the dota_minify folder
In the launch options: -language minify


-----------------------------------------RUSSIAN--------------------------------------------

Для русского языка, поместите папку maps сюда: steamapps/common/dota 2 beta/game/dota_russian/
В параметрах запуска: -language russian

Для английского языка создайте папку dota_123 в steamapps/common/dota 2 beta/game/
Поместите папку maps сюда: steamapps/common/dota 2 beta/game/dota_123/
В параметрах запуска: -language 123

Если вы используете minify(англ), то положите maps в папку dota_minify
В параметрах запуска: -language minify


-----------------------------------------UKRAINIAN--------------------------------------------

Для української мови, помістіть папку maps сюди: steamapps/common/dota 2 beta/game/dota_ukrainian/
У параметрах запуску: -language ukrainian

Для російської мови, помістіть папку maps сюди: steamapps/common/dota 2 beta/game/dota_russian/
У параметрах запуску: -language russian

Для англійської мови створіть папку dota_123 в steamapps/common/dota 2 beta/game/
Помістіть папку maps сюди: steamapps/common/dota 2 beta/game/dota_123/
У параметрах запуску: -language 123

Якщо ви використовуєте minify (англ.), то помістіть maps в папку dota_minify
У параметрах запуску: -language minify


--------------------------------------OTHER LANGUAGES-----------------------------------------

Move the maps folder to the folder with your game language dota_[LANGUAGE] at the path: 
steamapps/common/dota 2 beta/game/dota_[LANGUAGE]/
In the launch options: -language [LANGUAGE]

[LANGUAGE]:
한국어 (Korean) - koreana
简体中文 (Simplified Chinese) - schinese
繁體中文 (Traditional Chinese) - tchinese
Português Brasileiro (Brazilian Portuguese) - brazilian
Español latinoamericano (Latin American Spanish) - latam
Español (Spanish) - spanish
Français (French) - french
Italiano (Italian) - italian
Deutsch (German) - german
Ελληνικά (Greek) - greek
ไทย (Thai) - thai
日本語 (Japanese) - japanese
Português (Portuguese) - portuguese
Polski (Polish) - polish
Dansk (Danish) - danish
Nederlands (Dutch) - dutch
Suomi (Finnish) - finnish
Norsk (Norwegian) - norwegian
Svenska (Swedish) - swedish
Čeština (Czech)	- czech
Magyar (Hungarian) - hungarian
Română (Romanian) - romanian
Български (Bulgarian) - bulgarian
Türkçe (Turkish) - turkish
Tiếng Việt (Vietnamese) - vietnamese

e.g. for Deutsch:
folder: dota_german
launch options: -language german"""


BG_SCRIPT = r'''import argparse
import gc
import logging
import re
import shutil
import sys
import zipfile
from pathlib import Path


log = logging.getLogger("backgrounds")
BG_DIR = "dota2pornfx"
BG_NAME = "d2pfx_bg.webm"
CHUNK_RE = re.compile(r"_\d{3}\.vpk$", re.I)


def extract_vpk(vpk_path, dest_dir):
    import vpk

    dest_dir.mkdir(parents=True, exist_ok=True)
    pak = vpk.open(str(vpk_path))
    count = 0
    for file_path in pak:
        try:
            entry = pak.get_file(file_path)
            out = dest_dir / file_path
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(entry.read())
            count += 1
        except Exception as exc:
            log.warning("    skipped %s: %s", file_path, exc)
    gc.collect()
    return count


def build_vpk(source_dir, output_vpk):
    import vpk

    output_vpk.parent.mkdir(parents=True, exist_ok=True)
    new_pak = vpk.new(str(output_vpk))
    new_pak.read_dir(str(source_dir))
    new_pak.save(str(output_vpk))


def copy_panorama(src, dest_root):
    if (src / "panorama").is_dir():
        shutil.copytree(src, dest_root, dirs_exist_ok=True)
    else:
        shutil.copytree(src, dest_root / "panorama", dirs_exist_ok=True)


def prepare_content(extracted, panorama_dir):
    webms = sorted(
        (f for f in extracted.rglob("*") if f.is_file() and f.suffix.lower() == ".webm"),
        key=lambda f: f.stat().st_size,
        reverse=True,
    )
    if not webms:
        return None
    if len(webms) > 1:
        log.warning("  %d webm files, using the largest: %s", len(webms), webms[0].name)
    content = extracted.parent / (extracted.name + "_content")
    shutil.rmtree(content, ignore_errors=True)
    content.mkdir(parents=True)
    copy_panorama(panorama_dir, content)
    target = content / BG_DIR / BG_NAME
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(webms[0], target)
    return content


def pack_zip(root, zip_path):
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in sorted(root.rglob("*")):
            if f.is_file():
                zf.write(f, arcname=f.relative_to(root).as_posix())


def process_zip(zip_path, out_dir, work_dir, panorama_dir):
    stem = zip_path.stem
    root = work_dir / "zips" / stem
    vroot = work_dir / "vpk" / stem
    log.info("")
    log.info("Processing: %s", zip_path.name)
    try:
        with zipfile.ZipFile(zip_path) as zf:
            zf.extractall(root)
        vpks = sorted(f for f in root.rglob("*") if f.is_file() and f.suffix.lower() == ".vpk")
        mains = [f for f in vpks if not CHUNK_RE.search(f.name)]
        chunks = [f for f in vpks if CHUNK_RE.search(f.name)]
        if not mains:
            log.warning("  no vpk inside, skipped")
            return False
        rebuilt = 0
        for i, v in enumerate(mains):
            extracted = vroot / f"{i}_{v.stem}"
            extract_vpk(v, extracted)
            content = prepare_content(extracted, panorama_dir)
            if content is None:
                log.warning("  no webm in %s, skipped", v.name)
                continue
            v.unlink()
            build_vpk(content, v)
            rebuilt += 1
            if v.stem.lower().endswith("_dir"):
                base = v.stem[:-4].lower() + "_"
                for c in chunks:
                    if c.parent == v.parent and c.name.lower().startswith(base):
                        c.unlink(missing_ok=True)
            log.info("  rebuilt %s", v.name)
        if not rebuilt:
            return False
        pack_zip(root, out_dir / zip_path.name)
        log.info("  archive ready: %s", zip_path.name)
        return True
    finally:
        shutil.rmtree(root, ignore_errors=True)
        shutil.rmtree(vroot, ignore_errors=True)


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    logging.basicConfig(level=logging.INFO, format="%(message)s", handlers=[logging.StreamHandler(sys.stdout)])
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip-dir", type=Path, required=True)
    ap.add_argument("--out-dir", type=Path, required=True)
    ap.add_argument("--work-dir", type=Path, required=True)
    ap.add_argument("--panorama-dir", type=Path, required=True)
    a = ap.parse_args()

    errors = []
    if not a.zip_dir.is_dir():
        errors.append(f"zip folder not found: {a.zip_dir}")
    if not a.panorama_dir.is_dir():
        errors.append(f"panorama folder not found: {a.panorama_dir}")
    try:
        import vpk
    except ImportError:
        errors.append("Python package 'vpk' is missing: pip install vpk")
    if errors:
        for m in errors:
            log.error(m)
        sys.exit(1)

    a.out_dir.mkdir(parents=True, exist_ok=True)
    a.work_dir.mkdir(parents=True, exist_ok=True)
    zips = sorted(a.zip_dir.glob("*.zip"))
    ok, bad = [], []
    for z in zips:
        try:
            res = process_zip(z, a.out_dir, a.work_dir, a.panorama_dir)
        except Exception as exc:
            log.error("  error: %s", exc)
            res = False
        (ok if res else bad).append(z.name)
    log.info("")
    log.info("Built: %d, skipped/failed: %d", len(ok), len(bad))
    for n in bad:
        log.warning("  not built: %s", n)
    sys.exit(2 if bad else 0)


if __name__ == "__main__":
    main()
'''


# main
def main():
    global APP
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--releases-dir", default="../Dota2PornFx")
    ap.add_argument("--repo", default="h6rd/Dota2PornFx")
    ap.add_argument(
        "--dota-maps-dir",
        default=os.environ.get("D2PFX_DOTA_MAPS")
        or "/home/hrdq/.local/share/Steam/steamapps/common/dota 2 beta/game/dota/maps",
        help="game folder with dota.vpk and the custom dota_*.vpk (for Update terrains)",
    )
    ap.add_argument(
        "--temp-dir",
        default=os.environ.get("D2PFX_TEMP") or "",
        help="where rebuilt backgrounds wait for your check (default: ~/.d2pfx-admin/temp)",
    )
    ap.add_argument(
        "--panorama-dir",
        default=os.environ.get("D2PFX_PANORAMA") or "",
        help="folder with the new panorama files (default: ~/.d2pfx-admin/panorama)",
    )
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument(
        "--fix-manifest",
        action="store_true",
        help="list manifest.json entries whose name has dots instead of the catalog's spaces "
        "(add --apply to rename them, commit and push); then exit",
    )
    ap.add_argument(
        "--apply",
        action="store_true",
        help="with --fix-manifest: write, commit and push",
    )
    a = ap.parse_args()

    if not (Path.cwd() / MODS_REL).exists():
        sys.exit(
            "Run this from the root of the website repo (assets/data/mods.json not found here)."
        )
    for p in (ADD_MOD, MIGRATE):
        if not p.exists():
            sys.exit(f"{p.name} not found next to admin.py")
    APP = App(a)
    if a.fix_manifest:
        n = repair_manifest_names(ConsoleJob(), apply=a.apply, pull=True)
        sys.exit(0 if (a.apply or not n) else 3)
    if not (APP.releases / "manifest.json").exists():
        print(
            f"WARNING: {APP.releases} is not a clone of the releases repo (manifest.json missing); "
            f"uploads will fail. Use --releases-dir."
        )
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), Handler)
    url = f"http://127.0.0.1:{a.port}/"
    print(f"Admin panel: {url}   (Ctrl+C to stop){'   [DRY-RUN]' if a.dry_run else ''}")
    if not a.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nbye")


if __name__ == "__main__":
    main()