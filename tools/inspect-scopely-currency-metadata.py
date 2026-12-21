#!/usr/bin/env python3
"""Read named IL2CPP v31 metadata entries in a local UnityWebData file.
Usage: python3 tools/inspect-scopely-currency-metadata.py /path/to/msf.data.gz
No network, no game execution. Names alone do not establish call edges.
"""
import argparse
import gzip
import json
import struct
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("data", type=Path)
args = parser.parse_args()
raw = args.data.read_bytes()
if raw[:2] == b"\x1f\x8b":
    raw = gzip.decompress(raw)
if not raw.startswith(b"UnityWebData1.0\0"):
    raise SystemExit("Expected UnityWebData1.0")
end = struct.unpack_from("<I", raw, 16)[0]
pos, meta = 20, None
while pos < end:
    offset, size, length = struct.unpack_from("<III", raw, pos)
    pos += 12
    name = raw[pos:pos + length].decode("utf-8")
    pos += length
    if name == "Il2CppData/Metadata/global-metadata.dat":
        meta = raw[offset:offset + size]
if meta is None or struct.unpack_from("<II", meta) != (0xFAB11BAF, 31):
    raise SystemExit("Expected IL2CPP metadata v31")
pairs = [struct.unpack_from("<II", meta, i) for i in range(8, 216, 8)]

def table(index, fmt):
    offset, size = pairs[index]
    width = struct.calcsize(fmt)
    if size % width:
        raise ValueError("Unexpected table width")
    return [struct.unpack_from(fmt, meta, p)
            for p in range(offset, offset + size, width)]

def name(index):
    if index < 0:
        return ""
    start = pairs[2][0] + index
    return meta[start:meta.index(0, start)].decode("utf-8", "replace")

types = table(19, "<16i8H2I")
methods = table(5, "<9i")
fields = table(10, "<3i")
properties = table(4, "<5i")
selected = {"UniversalCurrency", "UniversalCurrencyManager", "UniversalResourceData",
            "SeasonsManager", "ShellTopBar", "TopBarCurrencyItem"}
for t in types:
    typename = name(t[0])
    if typename not in selected:
        continue
    fs, ms, ps = t[8], t[9], t[11]
    mc, pc, fc = t[16:19]
    print(json.dumps({
        "namespace": name(t[1]), "type": typename,
        "fields": [name(x[0]) for x in fields[fs:fs + fc]] if fs >= 0 else [],
        "properties": [name(x[0]) for x in properties[ps:ps + pc]] if ps >= 0 else [],
        "methods": [name(x[0]) for x in methods[ms:ms + mc]] if ms >= 0 else []
    }, ensure_ascii=False))
