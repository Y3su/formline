"""Extract starting players from the fixed two-column UEFA tactical lineup, above substitutes."""
from pathlib import Path
from datetime import datetime, timezone
import json, re, hashlib, pymupdf as pdf

def extract(file):
    record=json.loads(file.read_text(encoding='utf8'))
    data=file.with_suffix('.pdf').read_bytes()
    if hashlib.sha256(data).hexdigest()!=record['sha256']:
        raise ValueError("Document changed")
    with pdf.open(stream=data,filetype="pdf") as doc:
        page=doc[0]
        words=page.get_text('words')
        dates=[datetime.strptime(doc.metadata[k][2:].replace("'",""),'%Y%m%d%H%M%S%z')
               for k in ('creationDate','modDate') if doc.metadata.get(k)]
        footer=page.get_text(clip=pdf.Rect(460,710,596,800)).strip().replace('CET','+0100')
        printed=datetime.strptime(' '.join(footer.split()),'%H:%M:%S%z %d %b %Y')
        if not dates or abs((dates[0]-printed).total_seconds())>120:
            raise ValueError('Unclear PDF time')
        teams=[]
        for offset in [0,274]:
            shirts=[(y,w) for x,y,_,_,w,*_ in words if 179<y<(340 if record["id"]=="2046276" else 296) and 60+offset<x<85+offset and w.isdigit()]
            names=[' '.join(w for x,y,_,_,w,*_ in words if 90+offset<x<305+offset and abs(y-row)<3.5).strip() for row,_ in sorted(shirts)]
            if len(set(names))!=11 or len(names)!=11 or len(set(n for _,n in shirts))!=11 or not all(names):
                raise ValueError('Unclear XI')
            teams.append(names)
        timestamps=[t.astimezone(timezone.utc).isoformat() for t in [printed,*dates]]
        return dict(record,source="UEFA",players=teams,printed=timestamps[0],created=timestamps[1],revised=timestamps[-1])

records=[]
for file in sorted(Path('.cache/uefa-sheets').glob('[0-9]*.json')):
    try:
        records.append(extract(file))
    except ValueError as error:
        print(file.stem,error)
Path('.cache/uefa-extracted.json').write_text(json.dumps(records),encoding='utf8')
print('Parsed',len(records))
