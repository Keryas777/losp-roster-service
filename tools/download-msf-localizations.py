#!/usr/bin/env python3
"""Download only official localization URLs listed in the archived manifest."""
import argparse, concurrent.futures, hashlib, json, pathlib, re, urllib.request
p=argparse.ArgumentParser()
p.add_argument('--manifest',required=True)
p.add_argument('--output',required=True)
a=p.parse_args()
root=pathlib.Path(a.output);root.mkdir(parents=True,exist_ok=True)
manifest=json.loads(pathlib.Path(a.manifest).read_text())
def download(job):
 table,lang,url=job
 if not url:return
 if not re.fullmatch(r'[A-Za-z0-9_]+',table):raise ValueError('invalid table')
 if not re.fullmatch(r'https://assets\.marvelstrikeforce\.com/loc/[\w/.-]+\.([a-f0-9]{32})\.csv',url):
  raise ValueError('invalid official URL')
 expected=url.rsplit('.',2)[1]
 path=root/f'{table}-{lang}.csv'
 data=path.read_bytes() if path.exists() else b''
 if hashlib.md5(data).hexdigest()!=expected:
  with urllib.request.urlopen(url,timeout=45) as response:data=response.read(10000000)
 if hashlib.md5(data).hexdigest()!=expected:raise ValueError('localization hash mismatch')
 path.write_bytes(data)
jobs=[(t,l,v.get(l)) for t,v in manifest.items() for l in ('fr','en')]
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:list(pool.map(download,jobs))
