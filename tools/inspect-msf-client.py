#!/usr/bin/env python3
"""Read-only inspection of locally supplied MSF Unity WebGL files.
Usage: python3 tools/inspect-msf-client.py /path/to/project_sources
Requires liblz4 for UnityFS block metadata. No network or game execution.
"""
import collections, ctypes, ctypes.util, hashlib, json, os, re, struct, sys
from pathlib import Path

root = Path(sys.argv[1])
framework = next(root.glob("*framework.js*"))
data = next(root.glob("*data.gz"))
wasm = next(root.glob("*wasm.gz"))
for path in (framework, data, wasm):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    print("file", path.name, path.stat().st_size, digest.hexdigest())
with data.open("rb") as stream:
    header = stream.read(240)
    if not header.startswith(b"UnityWebData1.0\0"):
        raise ValueError("Unexpected container")
    end = struct.unpack_from("<I", header, 16)[0]
    stream.seek(0)
    header = stream.read(end)
    entries, pos = {}, 20
    while pos < end:
        offset, size, length = struct.unpack_from("<III", header, pos)
        pos += 12
        name = header[pos:pos+length].decode()
        pos += length
        entries[name] = (offset, size)
    print("UnityWebData entries", json.dumps(entries))
    offset, size = entries["Il2CppData/Metadata/global-metadata.dat"]
    stream.seek(offset)
    meta = stream.read(size)
if struct.unpack_from("<II", meta) != (0xfab11baf, 31):
    raise ValueError("Only IL2CPP metadata v31 supported")
pairs = [struct.unpack_from("<II", meta, i) for i in range(8, 216, 8)]
def table(index, fmt):
    offset, size = pairs[index]
    width = struct.calcsize(fmt)
    if size % width:
        raise ValueError("Unexpected table width")
    return [struct.unpack_from(fmt, meta, p) for p in range(offset, offset+size, width)]
def name(index):
    if index < 0:
        return ""
    pos = pairs[2][0] + index
    return meta[pos:meta.index(0, pos)].decode("utf8", "replace")
types = table(19, "<16i8H2I")
methods = table(5, "<9i")
fields = table(10, "<3i")
properties = table(4, "<5i")
print("metadata v31", dict(types=len(types), methods=len(methods),
                            fields=len(fields), properties=len(properties)))
selected = {"UniversalCurrencyManager", "ShellTopBar", "SeasonsManager",
            "PlayerProfileManager", "ShellPlayerPortraitSettingsMgr",
            "TopBarCurrencyItem", "UniversalResourceData"}
for i, t in enumerate(types):
    if name(t[0]) not in selected:
        continue
    fs, ms, ps = t[8], t[9], t[11]
    mc, pc, fc = t[16:19]
    relevant = [name(x[0]) for x in methods[ms:ms+mc]
                if re.search("currency|balance|resource|portrait|avatar|frame|init|update", name(x[0]), re.I)]
    print("type", json.dumps(dict(index=i, namespace=name(t[1]), name=name(t[0]),
        fields=[name(x[0]) for x in fields[fs:fs+fc]] if fs >= 0 else [],
        properties=[name(x[0]) for x in properties[ps:ps+pc]] if ps >= 0 else [],
        relevantMethods=relevant), ensure_ascii=False))
# WebAssembly section directory. Function bodies are not decompiled.
def leb(stream):
    value = shift = 0
    while True:
        byte = stream.read(1)[0]
        value |= (byte & 127) << shift
        shift += 7
        if byte < 128:
            return value
with wasm.open("rb") as stream:
    if stream.read(8) != b"\0asm\1\0\0\0":
        raise ValueError("Unexpected WASM")
    while stream.tell() < wasm.stat().st_size:
        kind = stream.read(1)[0]
        length = leb(stream)
        start = stream.tell()
        count = leb(stream) if kind in (1, 2, 3, 7, 10, 11) else None
        print("wasm section", kind, start, length, count)
        stream.seek(start+length)
