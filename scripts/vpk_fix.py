import hashlib
import os
import shutil
import struct
import sys
import tempfile
import zipfile
import zlib

VPK_SIG = 0x55AA1234


def build_crc_tables():
    table = []
    for n in range(256):
        c = n
        for _ in range(8):
            c = (c >> 1) ^ 0xEDB88320 if c & 1 else c >> 1
        table.append(c)
    return table, {c >> 24: n for n, c in enumerate(table)}


CRC_TABLE, CRC_INDEX = build_crc_tables()


def restore_head(body, crc):
    state = crc ^ 0xFFFFFFFF
    for byte in reversed(bytes(4) + body[4:]):
        n = CRC_INDEX[state >> 24]
        state = (((state ^ CRC_TABLE[n]) << 8) | (n ^ byte)) & 0xFFFFFFFF
    return struct.pack("<I", state ^ 0xFFFFFFFF) + body[4:]


def read_tree(buf):
    pos = 0

    def read_str():
        nonlocal pos
        end = buf.index(b"\0", pos)
        value = buf[pos:end]
        pos = end + 1
        return value

    entries = []
    while ext := read_str():
        while folder := read_str():
            while name := read_str():
                crc, pre_len, archive, offset, length, term = struct.unpack_from(
                    "<IHHIIH", buf, pos
                )
                pos += 18
                preload = buf[pos : pos + pre_len]
                pos += pre_len
                if term != 0xFFFF:
                    raise ValueError("bad entry terminator")
                entries.append(
                    (ext, folder, name, crc, archive, offset, length, preload)
                )
    return entries, pos


def repair_vpk(data, label):
    tree_size, data_size, arch_md5, _, signature = struct.unpack_from("<5I", data, 8)
    if arch_md5 or signature:
        return None

    base = 28 + tree_size
    try:
        entries, used = read_tree(bytes(data[28:base]) + bytes(2))
    except (ValueError, struct.error):
        print(f"  [warn] {label}: tree is unreadable")
        return None

    if any(e[4] != 0x7FFF for e in entries):
        return None

    broken = used > tree_size
    if broken:
        print(f"  [repair] {label}: tree is truncated")

    tree = {}
    blob = bytearray()
    for ext, folder, name, crc, _, offset, length, preload in entries:
        body = bytes(preload) + bytes(data[base + offset : base + offset + length])
        if zlib.crc32(body) != crc:
            full_name = (folder + b"/" + name + b"." + ext).decode("utf-8", "replace")
            fixed = None
            if ext.endswith(b"_c") and len(body) >= 16 and body[:4] == bytes(4):
                fixed = restore_head(body, crc)
                if (
                    not 16 <= struct.unpack_from("<I", fixed)[0] <= len(body)
                    or zlib.crc32(fixed) != crc
                ):
                    fixed = None
            if fixed:
                body = fixed
                broken = True
                print(f"  [repair] {label}: restored header of {full_name}")
            else:
                print(f"  [warn] {label}: CRC mismatch, cannot restore {full_name}")
        tree.setdefault(ext, {}).setdefault(folder, []).append(
            (name, crc, len(blob), len(body))
        )
        blob += body

    if not broken:
        return None

    out_tree = bytearray()
    for ext, folders in tree.items():
        out_tree += ext + b"\0"
        for folder, items in folders.items():
            out_tree += folder + b"\0"
            for name, crc, offset, length in items:
                out_tree += (
                    name
                    + b"\0"
                    + struct.pack("<IHHIIH", crc, 0, 0x7FFF, offset, length, 0xFFFF)
                )
            out_tree += b"\0"
        out_tree += b"\0"
    out_tree += b"\0"

    result = (
        struct.pack("<7I", VPK_SIG, 2, len(out_tree), len(blob), 0, 48, 0)
        + out_tree
        + blob
    )
    result += hashlib.md5(out_tree).digest() + hashlib.md5(b"").digest()
    return result + hashlib.md5(result).digest()


def write_with_backup(path, content):
    shutil.copy2(path, path + ".bak2")
    with open(path, "wb") as f:
        f.write(content)
    print(f"  [fixed] {os.path.basename(path)}")


def fix_vpk(path):
    with open(path, "rb") as f:
        data = bytearray(f.read())

    sig, ver = struct.unpack_from("<II", data, 0)
    if sig != VPK_SIG or ver != 2:
        print(f"  [skip] {os.path.basename(path)}: no VPK v2")
        return False

    repaired = repair_vpk(data, os.path.basename(path))
    if repaired:
        write_with_backup(path, repaired)
        return True

    tree, filedata, arch_md5, other_md5, signature = struct.unpack_from("<5I", data, 8)
    if other_md5 == 48:
        print(f"  [ok] {os.path.basename(path)}: already fixed")
        return False
    if other_md5 != 0 or arch_md5 != 0 or signature != 0:
        print(f"  [skip] {os.path.basename(path)}: non-standard sections - skip")
        return False

    tree_start = 28
    tree_md5 = hashlib.md5(data[tree_start : tree_start + tree]).digest()
    arch_sec_md5 = hashlib.md5(b"").digest()

    struct.pack_into("<I", data, 20, 48)
    body = bytes(data) + tree_md5 + arch_sec_md5
    whole_md5 = hashlib.md5(body).digest()
    result = body + whole_md5

    write_with_backup(path, result)
    return True


def fix_zip(path):
    with tempfile.TemporaryDirectory() as tmp:
        with zipfile.ZipFile(path) as z:
            infos = z.infolist()
            z.extractall(tmp)
        changed = False
        for root, _, fs in os.walk(tmp):
            for fn in fs:
                if fn.lower().endswith(".vpk"):
                    p = os.path.join(root, fn)
                    if fix_vpk(p):
                        changed = True
                        os.remove(p + ".bak2")
        if not changed:
            return False
        shutil.copy2(path, path + ".bak2")
        new = path + ".tmp"
        with zipfile.ZipFile(new, "w", zipfile.ZIP_DEFLATED) as z:
            for i in infos:
                if i.is_dir():
                    continue
                z.write(os.path.join(tmp, i.filename), i.filename)
        os.replace(new, path)
        print(f"  [fixed zip] {os.path.basename(path)}")
    return True


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    files = sys.argv[1:] or [
        os.path.join(here, f)
        for f in sorted(os.listdir(here))
        if f.lower().endswith((".vpk", ".zip"))
    ]
    for p in files:
        print(f"== {p}")
        if p.lower().endswith(".zip"):
            fix_zip(p)
        elif p.lower().endswith(".vpk"):
            fix_vpk(p)
    print("Done.")


if __name__ == "__main__":
    main()
