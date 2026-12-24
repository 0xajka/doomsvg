"""Packs engine, shareware data and page script into out/doom.svg and out/web/."""
import base64,gzip,io,json,os,tarfile
R=os.path.dirname(os.path.abspath(__file__)); p=lambda *a:os.path.join(R,*a)
rd=lambda *a:open(p(*a),'rb').read(); b64=lambda b:base64.b64encode(b).decode()
gz=lambda b:gzip.compress(b,9,mtime=0)
wasm,wad=rd('build','doom.wasm'),rd('doom1.wad')
js=(rd('port','host.js')+rd('port','app.js')).decode(); assert ']]>' not in js and '</script' not in js
poster=b64(rd('build','e1m1.png'))
names=['README.md','COPYING','build.sh','pack.py','patch.py']+[d+'/'+f for d in('engine','opl','port') for f in sorted(os.listdir(p(d)))]
buf=io.BytesIO()
with tarfile.open(fileobj=buf,mode='w') as t:
    for n in names:
        i=tarfile.TarInfo('doom-svg/'+n); b=rd(n); i.size=len(b); t.addfile(i,io.BytesIO(b))
src=gz(buf.getvalue()); os.makedirs(p('out','web'),exist_ok=True); open(p('out','source.tar.gz'),'wb').write(src)
svg=f'''<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="960" height="720" viewBox="0 0 960 720" style="background:#000">
<title>DOOM</title>
<!-- The original Doom engine (GPL v2) and the shareware episode, playable in any modern web browser.
     Doom (c) 1993-1996 id Software. Source code: metadata id="source", a base64 .tar.gz. -->
<g id="poster">
<rect width="960" height="720" fill="#000"/>
<image width="960" height="720" preserveAspectRatio="none" style="image-rendering:pixelated" xlink:href="data:image/png;base64,{poster}"/>
<rect y="250" width="960" height="120" fill="#000" fill-opacity=".8"/>
<text x="480" y="325" text-anchor="middle" font-family="Impact,sans-serif" font-size="42" fill="#fff">Open this file in a web browser to play</text>
</g>
<metadata id="wasm">{b64(gz(wasm))}</metadata>
<metadata id="wad">{b64(gz(wad))}</metadata>
<metadata id="source">{b64(src)}</metadata>
<script><![CDATA[
{js}
{{
  // Swap the SVG root for an ordinary page: canvases nested in SVG repaint slowly.
  const text = {{}}; for (const id of ['wasm', 'wad']) text[id] = document.getElementById(id).textContent;
  const X = 'http://www.w3.org/1999/xhtml', el = (tag, style, attrs = {{}}) => {{
    const e = document.createElementNS(X, tag); if (style) e.setAttribute('style', style);
    for (const k in attrs) e.setAttribute(k, attrs[k]); return e;
  }};
  const html = el('html', 'height:100%;background:#000;color-scheme:dark'), head = el('head'), root = el('div', 'position:fixed;inset:0');
  const title = el('title'); title.textContent = 'DOOM';
  head.append(title, el('meta', '', {{ name: 'viewport', content: 'width=device-width,initial-scale=1,maximum-scale=1' }}));
  const body = el('body', 'margin:0;height:100%;overflow:hidden;background:#000'); body.append(root); html.append(head, body);
  document.replaceChild(html, document.documentElement);
  const unpack = async id => {{
    const s = atob(text[id]), b = new Uint8Array(s.length);
    for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i);
    delete text[id];
    return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  }};
  startApp(root, async () => ({{ wasm: await unpack('wasm'), wad: await unpack('wad') }}));
}}
]]></script>
</svg>
'''
open(p('out','doom.svg'),'w').write(svg)
# web page: same script, data beside it
lines=lambda b:[b64(b[i:i+48000]) for i in range(0,len(b),48000)]
json.dump([{'name':'engine','data':d} for d in lines(wasm)]+[{'name':'episode','data':d} for d in lines(wad)],open(p('out','web','game-data.json'),'w'),separators=(',',':'))
size=os.path.getsize(p('out','web','game-data.json'))
open(p('out','web','doom.js'),'w').write(js)
open(p('out','web','source.txt'),'w').write(''.join(f'==== {n} ====\n'+rd(n).decode('latin-1')+'\n' for n in names))
open(p('out','web','index.html'),'w').write(f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Doom shareware</title>
<meta name="claude:search" content="The original 1993 Doom, shareware episode, running in the page. Play the first-person shooter with keyboard and mouse, or with on-screen touch controls on a phone. A black page with the 4:3 game picture filling it.">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{{margin:0;height:100%;background:#000;color-scheme:dark;overflow:hidden;overscroll-behavior:none}}#app{{position:fixed;inset:0}}</style></head>
<body><div id="app"></div>
<!-- Doom (c) 1993-1996 id Software. Engine under GPL v2; its full source is in source.txt beside this page. -->
<script src="doom.js"></script>
<script>
startApp(document.getElementById('app'), async progress => {{
  const res = await fetch('game-data.json'); if (!res.ok) throw new Error('download failed');
  const parts = []; let got = 0;
  for (const r = res.body.getReader();;) {{
    const {{ done, value }} = await r.read(); if (done) break;
    parts.push(value); got += value.length; progress('Loading ' + Math.min(100, Math.round(got / {size} * 100)) + '%');
  }}
  const rows = JSON.parse(await new Blob(parts).text());
  const join = name => {{
    const bin = rows.filter(r => r.name === name).map(r => atob(r.data)), out = new Uint8Array(bin.reduce((n, s) => n + s.length, 0));
    let o = 0; for (const s of bin) for (let i = 0; i < s.length; i++) out[o++] = s.charCodeAt(i);
    return out;
  }};
  return {{ wasm: join('engine'), wad: join('episode') }};
}});
</script></body></html>
''')
