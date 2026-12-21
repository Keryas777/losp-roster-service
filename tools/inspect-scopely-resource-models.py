"""Read-only IL2CPP v31 declarations from a local MSF UnityWebData file.
Usage: python3 tools/inspect-scopely-resource-models.py PATH_TO_DATA
Type indices not present in the type-definition table remain unresolved.
No method bodies or network requests are inspected.
"""
import struct,pathlib,json,sys,collections
raw=pathlib.Path(sys.argv[1]).read_bytes()
assert raw.startswith(b'UnityWebData1.0\0')
end=struct.unpack_from('<I',raw,16)[0];p=20;m=None
while p<end:
 off,size,n=struct.unpack_from('<III',raw,p);p+=12
 path=raw[p:p+n].decode();p+=n
 if path=='Il2CppData/Metadata/global-metadata.dat':m=raw[off:off+size]
assert m and struct.unpack_from('<II',m)==(0xfab11baf,31)
pairs=[struct.unpack_from('<II',m,i) for i in range(8,216,8)]
def table(i,fmt):
 o,s=pairs[i];w=struct.calcsize(fmt);assert s%w==0
 return [struct.unpack_from(fmt,m,j) for j in range(o,o+s,w)]
def name(i):
 if i<0:return ''
 p=pairs[2][0]+i
 return m[p:m.index(0,p)].decode('utf8','replace')
types=table(19,'<16i8H2I');methods=table(5,'<9i')
fields=table(11,'<3i');params=table(10,'<3i')
def full(t):
 ns=name(t[1]);return (ns+'.' if ns else '')+name(t[0])
names={t[2]:full(t) for t in types if t[2]>=0}
def typename(i):return names.get(i,'type-index:'+str(i))

targets={'ResourcesStatus','ResourcesType','Resources','Resource','ResourcesManager','ResourceManager','PlayerResources','ResourceData','ResourcesService','ResourcesSystem','UniversalCurrency','UniversalCurrencyManager','SeasonsManager','TopBarCurrencyTypes','TopBarCurrencyItem','CurrencyItem','ShellTopBar','ResourceStatus','ResourcesAPI','ResourceConversion','HeroCurrencyConversionData','ResourceBalance','PlayerBalance','PlayerBalances','CurrencyConversionModel','CurrencyConversionModels'}
for t in types:
 n=name(t[0]);ns=name(t[1])
 if n not in targets or ns.startswith(('UnityEngine','UnityEditor','System','Microsoft','Mono')):continue
 fs,ms=t[8],t[9];mc,pc,fc=t[16:19]
 fsout=[];msout=[]
 for fi in range(fs,fs+fc) if fs>=0 else []:
  f=fields[fi];r={'name':name(f[0]),'type':typename(f[1])}
  fsout.append(r)
 for a in methods[ms:ms+mc] if ms>=0 else []:
  mn=name(a[0])
  if n=='ShellTopBar' and not any(q in mn.lower() for q in ('currency','resource','balance')):continue
  start=a[4];count=(a[8]>>16)&65535
  ps=params[start:start+count] if start>=0 and count else []
  msout.append({'name':mn,'return':typename(a[2]),'parameters':[{'name':name(p[0]),'type':typename(p[2])} for p in ps]})
 print(json.dumps({'type':full(t),'fields':fsout,'methods':msout},ensure_ascii=False))
