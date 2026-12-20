#!/usr/bin/env python3
"""Build public MSF reference shards from archived game exports and official CSVs.
Inputs contain game definitions only. Inventory counts are optional, for local metrics.
"""
import argparse, csv, glob, hashlib, json, pathlib, re
from collections import Counter, defaultdict
p=argparse.ArgumentParser()
p.add_argument('--input',required=True);p.add_argument('--output',required=True)
p.add_argument('--image-checks');p.add_argument('--evidence');p.add_argument('--catalog');p.add_argument('--inventory');p.add_argument('--metrics')
a=p.parse_args(); root=pathlib.Path(a.input); out=pathlib.Path(a.output);out.mkdir(parents=True,exist_ok=True)
valid=lambda s:isinstance(s,str) and bool(re.fullmatch(r'[A-Za-z0-9_-]{1,180}',s))
items={}; chars={}; conflicts=set(); known=set()
def ensure(i):
 if not valid(i):return None
 return items.setdefault(i,{'id':i,'names':{},'descriptions':{},'sources':{}})
def add_item(x,source):
 if not isinstance(x,dict):return
 i=x.get('id'); r=ensure(i)
 if r is None:return
 known.add(i);r['sources'][source]=True
 for k in ('name','description','icon','tier','stats','characterId','noInv','noDeco'):
  v=x.get(k)
  if v is None or v=='' :continue
  if k=='name':
   old=r['names'].get('archived')
   if old and old!=v:
    conflicts.add((i,'name'));r.setdefault('discrepancies',{})['name']=sorted({old,v})
   elif not r.get('discrepancies',{}).get('name'):r['names']['archived']=v
  elif k=='description':r['descriptions'].setdefault('archived',v)
  elif k=='icon':
   if isinstance(v,str) and re.fullmatch(r'https://assets\.marvelstrikeforce\.com/imgs/[^?#]+',v):
    if r.get('image') and r['image']!=v:
     conflicts.add((i,'image'));r.setdefault('discrepancies',{})['image']=sorted({r['image'],v});r.pop('image',None)
    elif not r.get('discrepancies',{}).get('image'):r['image']=v
  elif k=='stats':
   if isinstance(v,dict):
    value={n:z for n,z in v.items() if isinstance(z,(int,float)) and not isinstance(z,bool)}
    if r.get(k) and r[k]!=value:
     conflicts.add((i,k));r.setdefault('discrepancies',{})[k]=True;r.pop(k,None)
    elif not r.get('discrepancies',{}).get(k):r[k]=value
  else:r[k]=v
def cost(i,k,values):
 r=ensure(i)
 if r is None:return
 rows=sorted([[j,n] for j,n in values if valid(j) and type(n) is int and n>=0])
 if not rows:return
 for j,n in rows:
  child=ensure(j);known.add(j)
  if k=='flatCost':child['listedAsFlatMaterial']=True
 known.add(i)
 if k in r and r[k]!=rows:conflicts.add((i,k));r.pop(k,None)
 elif (i,k) not in conflicts:r[k]=rows
 r['sources']['characterGear']=True
files=sorted(root.glob('gear-*.json'))+sorted(root.glob('retry-*.json'))
if (root/'gear-batches.jsonl').exists():files += [root/'gear-batches.jsonl']
for file in files:
 rows=[json.loads(l) for l in file.read_text().splitlines()] if file.suffix=='.jsonl' else [json.loads(file.read_text())]
 for x in rows:
  for item in x.get('items',[]):add_item(item,'characterGear')
  for i,rec in x.get('recipes',{}).items():
   for k,v in rec.items():
    if k in ('directCost','flatCost'):cost(i,k,v)
  for c,tiers in x.get('slots',{}).items():
   if not valid(c):continue
   dest=chars.setdefault(c,{})
   for tier,slots in tiers.items():
    if str(tier).isdigit() and len(slots)==6:
     if tier in dest and dest[tier]!=slots:conflicts.add((c,'tier'+tier))
     else:dest[tier]=slots
for i,c,name in json.loads((root/'star-links.json').read_text()):
 r=ensure(i)
 if r is None or not valid(c):continue
 known.add(i);r['sources']['characterStarItems']=True
 r.setdefault('characterIds',[])
 if c not in r['characterIds']:r['characterIds'].append(c)
for file in sorted(root.glob('costumes-*.json')):
 for i,c,index in json.loads(file.read_text()):
  r=ensure(i)
  if r is None or not valid(c):continue
  known.add(i);r['sources']['characterCostumes']=True
  r.setdefault('characterIds',[])
  if c not in r['characterIds']:r['characterIds'].append(c)
  if str(index).isdigit():r['costumeIndex']=int(index)
if a.evidence:
 for line in open(a.evidence):
  for entry in json.loads(line):
   if isinstance(entry.get('data'),dict):add_item(entry['data'],'gameItemArchive')
if a.image_checks:
 checks={x['url']:x for l in open(a.image_checks) if (x:=json.loads(l)).get('status')=='decoded'}
 for r in items.values():
  x=checks.get(r.get('image'))
  if x:r['imageCheck']={k:x[k] for k in ('status','sha256','width','height')}
manifest=json.loads((root/'localization-manifest.json').read_text())
loc=defaultdict(dict)
for table,langs in sorted(manifest.items()):
 for lang in ('fr','en'):
  path=root/f'{table}-{lang}.csv'
  if not path.exists():continue
  with path.open(encoding='utf-8-sig',newline='') as f:
   for row in csv.DictReader(f):
    key=row.get('id','');v=row.get('translation','')
    m=re.fullmatch(r'ID_([A-Za-z0-9_-]+)_(NAME|DESCRIPTION)',key)
    if not m or not v:continue
    i,field=m.groups()
    loc[i].setdefault((lang,field),[]).append((table,key,v))
# Include archive-confirmed identities and resource categories with official
# localization keys. A key alone is marked as a candidate, never an API ID proof.
prefix=re.compile(r'^(GEAR_|SHARD_|RS_|ISOITEM_|ABILITY_|CONSUMABLE_|ISO8-TIER-.*-CURRENCY$|PERK_BW_|FRAME_|PLAYERICON_|COSTUME_|ORB_)')
for i,fields in sorted(loc.items()):
 if i not in items and not prefix.match(i) and i not in ('SC','HC'):continue
 r=ensure(i)
 if r is None:continue
 for (lang,field),values in sorted(fields.items()):
  values=sorted(values)
  if len({v for _,_,v in values})!=1:conflicts.add((i,lang+field));continue
  table,key,value=values[0]
  r['names' if field=='NAME' else 'descriptions'][lang]=value
  r['sources'].setdefault('localization',{})[lang+field]=[table,key]
# Gear can be both equipped and consumed. Roles come from explicit slots
# and recipe edges, independently of the identifier prefix.
roles=defaultdict(set)
for tiers in chars.values():
 for slots in tiers.values():
  for i,level in slots:
   if i.startswith('GEAR_'):roles[i].add('equipment')
for i,r in items.items():
 if i.startswith('GEAR_') and r.get('directCost'):roles[i].add('recipe')
 for child,n in r.get('directCost',[]):
  if child.startswith('GEAR_'):roles[child].add('ingredient')
for i,values in roles.items():
 if i in items:items[i]['roles']=sorted(values)
# A character association is a proven relationship, while a label made from
# the character name is explicitly derived and never an official item name.
character_labels={}
for item,character,_ in json.loads((root/'star-links.json').read_text()):
 if item.startswith('SHARD_') and item in items:
  names=items[item].get('names',{})
  if names.get('fr') or names.get('en'):
   character_labels[character]={'id':character,'shardId':item,
     'names':{k:names[k] for k in ('fr','en') if names.get(k)}}
for i,r in items.items():
 if i.startswith(('PD_','RS_','COSTUME_')):
  labels=[character_labels[c] for c in r.get('characterIds',[]) if c in character_labels]
  if labels:r['characterLabels']=labels
 r['identityBasis']='archived-game-id' if i in known else 'localization-key'
 if 'characterIds' in r:r['characterIds'].sort()
 if r.get('discrepancies',{}).get('name'):r['names'].pop('archived',None)
 if not r['names']:r.pop('names')
 if not r['descriptions']:r.pop('descriptions')
 if not r['sources']:r.pop('sources')
# FNV-1a, ASCII identifiers. Keep shards small and independently cacheable.
def shard(s,n):
 h=2166136261
 for b in s.encode('ascii'):h=((h^b)*16777619)&0xffffffff
 return h%n
def write(name,obj):
 (out/name).write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'),sort_keys=True)+'\n')
buckets=[{} for _ in range(64)]
for i,r in sorted(items.items()):buckets[shard(i,64)][i]=r
for n,b in enumerate(buckets):write(f'items-{n:02x}.json',b)
cb=[{} for _ in range(16)]
for c,t in sorted(chars.items()):cb[shard(c,16)][c]=t
for n,b in enumerate(cb):write(f'characters-{n:02x}.json',b)
sources={t:{**{l:v.get(l) for l in ('fr','en') if v.get(l)},'archiveSha256':v.get('sha256'),'checkedAt':v.get('checkedAt')} for t,v in sorted(manifest.items())}
used={v[0] for r in items.values() for v in r.get('sources',{}).get('localization',{}).values()}
write('localization-sources.json',{t:sources[t] for t in sorted(used)})
category=lambda i: ('currency' if i in ('SC','HC') or i.startswith('ISO8-TIER-') else i.split('_')[0] if '_' in i else 'other')
metrics={'resources':len(items),'archiveConfirmed':len(known),'localizedFr':sum(bool(r.get('names',{}).get('fr')) for r in items.values()),'localizedEn':sum(bool(r.get('names',{}).get('en')) for r in items.values()),'images':sum(bool(r.get('image')) for r in items.values()),'directRecipes':sum(bool(r.get('directCost')) for r in items.values()),'flatRecipes':sum(bool(r.get('flatCost')) for r in items.values()),'characters':len(chars),'tiers':sum(len(v) for v in chars.values()),'slots':sum(len(v)*6 for v in chars.values()),'imageDecoded':sum(bool(r.get('imageCheck')) for r in items.values()),'linkedCharacters':sum(bool(r.get('characterIds')) for r in items.values()),'conflicts':len(conflicts),'categories':dict(Counter(category(i) for i in items))}
if a.inventory:
 counts=Counter()
 for l in open(a.inventory):
  for i,n in json.loads(l):counts[i]+=n
 def measure(predicate):
  found={i for i in counts if i in items and predicate(items[i])}
  return {'unique':len(found),'lines':sum(counts[i] for i in found)}
 metrics['inventory']={'unique':len(counts),'lines':sum(counts.values()),'reference':measure(lambda r:True),'name':measure(lambda r:bool(r.get('names',{}).get('fr') or r.get('names',{}).get('en') or r.get('names',{}).get('archived'))),'fr':measure(lambda r:bool(r.get('names',{}).get('fr'))),'en':measure(lambda r:bool(r.get('names',{}).get('en'))),'image':measure(lambda r:bool(r.get('image'))),'directCost':measure(lambda r:bool(r.get('directCost'))),'imageDecoded':measure(lambda r:bool(r.get('imageCheck'))),'characterLinks':measure(lambda r:bool(r.get('characterIds'))),'descriptionFr':measure(lambda r:bool(r.get('descriptions',{}).get('fr'))),'byPrefix':{}}
 for prefix in sorted({i.split('_')[0] for i in counts}):
  ids={i for i in counts if i.split('_')[0]==prefix}
  named={i for i in ids if items.get(i,{}).get('names')}
  metrics['inventory']['byPrefix'][prefix]={'unique':len(ids),'named':len(named),'lines':sum(counts[i] for i in ids),'namedLines':sum(counts[i] for i in named)}
if a.metrics:pathlib.Path(a.metrics).write_text(json.dumps(metrics,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:v for k,v in metrics.items() if k not in ('inventory','categories')},ensure_ascii=False))
