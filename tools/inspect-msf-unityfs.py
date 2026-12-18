#!/usr/bin/env python3
"""Read-only UnityFS LZ4 block scan. Usage: python3 tools/inspect-msf-unityfs.py /path/to/project_sources"""
import struct,ctypes,ctypes.util,collections,re,json,os,sys
from pathlib import Path
src=next(Path(sys.argv[1]).glob('*data.gz'))
f=src.open('rb');h=f.read(240);p=20
while p<240:
 o,s,n=struct.unpack_from('<III',h,p);p+=12;name=h[p:p+n].decode();p+=n
 if name=='data.unity3d':base=o
f.seek(base);h=f.read(64);p=8
p+=4
for _ in range(2):p=h.index(0,p)+1
size,cs,us,flags=struct.unpack_from('>QIII',h,p)
lib=ctypes.CDLL(ctypes.util.find_library('lz4'));decomp=lib.LZ4_decompress_safe
decomp.argtypes=[ctypes.c_char_p,ctypes.c_void_p,ctypes.c_int,ctypes.c_int]
def unpack(b,n,flag):
 if flag&63 in (2,3):
  out=ctypes.create_string_buffer(n);v=decomp(b,out,len(b),n);assert v==n,(v,n);return out.raw
 assert flag&63==0,(flag,n)
 return b
f.seek(base+64);info=unpack(f.read(cs),us,flags);p=16
count=struct.unpack_from('>I',info,p)[0];p+=4;blocks=[]
for i in range(count):
 a,b,c=struct.unpack_from('>IIH',info,p);p+=10;blocks.append((a,b,c))
n=struct.unpack_from('>I',info,p)[0];p+=4;nodes=[]
for i in range(n):
 off,sz,fl=struct.unpack_from('>QQI',info,p);p+=20;e=info.index(0,p);name=info[p:e].decode();p=e+1;nodes.append((name,off,sz,fl))
print('UnityFS',size,flags,'blocks',count,'uncompressed',sum(a for a,b,c in blocks),'nodes',nodes[:30])
start=base+64+cs
if flags&0x200:start=(start+15)//16*16
f.seek(start); pats=[b'PD_ABOMINATION_3',b'PD_',b'UniversalCurrency',b'UpdatePlayerBalances',b'ISO8-TIER-0-CURRENCY',b'PLAYERICON_',b'PERK_BW_',b'FRAME_']
hits=collections.Counter(); examples=collections.defaultdict(list);tail=b''
for a,b,c in blocks:
 raw=unpack(f.read(b),a,c); raw=tail+raw
 for pat in pats:
  hits[pat.decode()]+=raw.count(pat)
  if len(examples[pat.decode()])<8:
   for m in re.finditer(re.escape(pat),raw):
    examples[pat.decode()].append(re.sub(rb'[^ -~]',b'.',raw[max(0,m.start()-30):m.start()+85]).decode())
    if len(examples[pat.decode()])>=8:break
 tail=raw[-128:]
print('literal byte counts (block boundary overlap may duplicate hits)',dict(hits))
