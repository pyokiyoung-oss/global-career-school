#!/usr/bin/env python3
"""숏폼 브리핑 제작기: shorts/src/<id>.json(대본·도표) → 음성(타입캐스트) + 세로 영상 + 자막 + 사이트 게재 파일.

  python3 scripts/shorts/render.py shorts/src/ep02.json            # 음성 합성 + 영상
  python3 scripts/shorts/render.py shorts/src/ep02.json --dummy    # 키 없이 화면만 점검(무음)
  python3 scripts/shorts/render.py --changed                       # 대본이 바뀐 편만 다시 만들기

결과: media/shorts/<id>.mp4 · <id>.jpg · <id>.srt, content/shorts/<id>.json(사이트 숏폼 코너가 읽음)
음성: 환경변수 TYPECAST_API_KEY. 목소리·속도·톤은 대본 파일의 "voice"에서 정합니다.
"""
import argparse, hashlib, io, json, math, os, subprocess, sys, tempfile, time, wave
import urllib.request, urllib.error
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
W, H, FPS, SR = 1080, 1920, 30, 44100
PAPER=(246,241,234); INK=(21,19,15); SUB=(93,88,80); RULE=(217,212,204); FL=(217,56,30); SOFT=(236,230,221); BLUE=(40,72,120)
FD = '/usr/share/fonts/opentype/noto/'
SER, SERR, SAN, SANR = FD+'NotoSerifCJK-Bold.ttc', FD+'NotoSerifCJK-Regular.ttc', FD+'NotoSansCJK-Bold.ttc', FD+'NotoSansCJK-Regular.ttc'
_fc = {}
def F(p, s):
    if (p, s) not in _fc: _fc[(p, s)] = ImageFont.truetype(p, s, index=1)
    return _fc[(p, s)]
WEEK = '월화수목금토일'

# ---------- 음성 ----------
DEFAULT_VOICE = {"id": "tc_68d4b115f0486108a7eefb37", "model": "ssfm-v30", "tempo": 1.0, "pitch": 0, "emotion": "normal", "intensity": 1.0}

def typecast(text, v, prev='', nxt=''):
    key = os.environ.get('TYPECAST_API_KEY')
    if not key: sys.exit('TYPECAST_API_KEY가 없습니다. 저장소 Secret에 넣거나 --dummy로 실행하세요.')
    if not v.get('id'): sys.exit('대본 파일 "voice.id"에 타입캐스트 목소리 ID(tc_...)를 넣어 주세요. 후보는 shorts/voices-ko.json')
    body = {"voice_id": v['id'], "text": text, "model": v['model'], "language": "kor",
            "output": {"audio_tempo": v['tempo'], "audio_pitch": v['pitch'], "audio_format": "wav"}}
    if v.get('emotion') == 'smart':
        body['prompt'] = {"emotion_type": "smart", "previous_text": prev, "next_text": nxt}
    elif v.get('emotion'):
        body['prompt'] = {"emotion_type": "preset", "emotion_preset": v['emotion'], "emotion_intensity": v['intensity']}
    req = urllib.request.Request('https://api.typecast.ai/v1/text-to-speech', data=json.dumps(body).encode(),
                                 headers={'X-API-KEY': key, 'Content-Type': 'application/json'})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as r: data = r.read(); break
        except urllib.error.HTTPError as e:
            msg = e.read().decode('utf-8', 'replace')[:300]
            if e.code in (429, 500, 502, 503) and attempt < 3: time.sleep(3 * (attempt + 1)); continue
            sys.exit(f'타입캐스트 오류 {e.code}: {msg}')
    return wav_to_np(data)

def wav_to_np(data):
    with wave.open(io.BytesIO(data)) as w:
        sr, ch, sw = w.getframerate(), w.getnchannels(), w.getsampwidth()
        a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16 if sw == 2 else np.int32).astype(np.float32)
        a /= 32768 if sw == 2 else 2147483648
    if ch > 1: a = a.reshape(-1, ch).mean(axis=1)
    if sr != SR: a = np.interp(np.linspace(0, len(a), int(len(a) * SR / sr), endpoint=False), np.arange(len(a)), a).astype(np.float32)
    return a

def dummy(text, v, prev='', nxt=''):
    return np.zeros(int(SR * max(1.2, len(text) / 7.5)), dtype=np.float32)  # 한국어 낭독 약 7.5자/초

def trim(a, thr=0.01):
    idx = np.where(np.abs(a) > thr)[0]
    return a[max(0, idx[0] - 800): idx[-1] + 2000] if len(idx) else a

# ---------- 그리기 ----------
def ease(x): x=max(0,min(1,x)); return 1-(1-x)**3
def tw(d,txt,f): b=d.textbbox((0,0),txt,font=f); return b[2]-b[0]
def wrap(d,txt,f,maxw):
    lines=[];cur=""
    for w_ in txt.split(" "):
        test=(cur+" "+w_).strip()
        if tw(d,test,f)<=maxw: cur=test
        else:
            if cur: lines.append(cur)
            cur=w_
    if cur: lines.append(cur)
    return lines
def ctext(d,y,txt,f,fill):
    d.text(((W-tw(d,txt,f))/2,y),txt,font=f,fill=fill)

def masthead(d,sec):
    d.rectangle([0,0,W,H],fill=PAPER)
    d.text((60,70),"잡플레어 뉴스",font=F(SER,92),fill=INK)
    # flame dot
    d.ellipse([W-60-40,108,W-60,148],fill=FL)
    d.text((W-60-40-tw(d,"JOBFLARE NEWS",F(SAN,26))-18,112),"JOBFLARE NEWS",font=F(SAN,26),fill=SUB)
    d.line([60,205,W-60,205],fill=INK,width=5); d.line([60,215,W-60,215],fill=INK,width=1)
    d.text((60,228),cfg["issue"],font=F(SANR,30),fill=SUB)
    d.line([60,280,W-60,280],fill=RULE,width=2)
    # section kicker
    f=F(SAN,34); kw=tw(d,sec,f)
    d.rectangle([60,320,60+kw+40,378],fill=FL); d.text((80,322),sec,font=f,fill=(255,255,255))
    d.text((60+kw+60,326),cfg["kicker"],font=F(SAN,32),fill=FL)

def footer(d,tm):
    # source line
    d.line([60,1530,W-60,1530],fill=RULE,width=2)
    d.text((60,1546),cfg["source"],font=F(SANR,28),fill=SUB)
    # ticker
    d.rectangle([0,1610,W,1720],fill=INK)
    d.rectangle([0,1610,210,1720],fill=FL)
    d.text((26,1632),"속보 브리핑",font=F(SAN,34),fill=(255,255,255))
    txt=cfg["ticker"]; f=F(SANR,32); L=tw(d,txt,f)+120
    x=210+40-((tm*140)%L)
    img_ticker=Image.new("RGB",(W-210,110),INK); dt=ImageDraw.Draw(img_ticker)
    for k in range(3): dt.text((x-210+k*L,22),txt,font=f,fill=(236,232,226))
    return img_ticker

def caption(d,tm,sc):
    cur=None
    for s,e,txt in sc["subs"]:
        if s-0.05<=tm<e+0.3: cur=txt
    if not cur: return
    f=F(SAN,50); lines=wrap(d,cur,f,W-200)
    h=len(lines)*70+50; y0=1505-h-20
    d.rectangle([60,y0,W-60,y0+h],fill=INK); d.rectangle([60,y0,74,y0+h],fill=FL)
    for i,l in enumerate(lines): d.text((110,y0+22+i*70),l,font=f,fill=(255,255,255))

def headline(d,y,txt,size=78,color=INK):
    f=F(SER,size)
    for i,l in enumerate(txt.split("\n")):
        d.text((60,y+i*int(size*1.32)),l,font=f,fill=color)
    return y+len(txt.split("\n"))*int(size*1.32)

# ---------- scene renderers ----------
def r_hook(d,p,sc):
    y=headline(d,420,sc["head"],70)
    cards=sc["cards"]; cw=(W-120-30)//2
    for i,c in enumerate(cards):
        x=60+i*(cw+30); yy=y+40; k=ease((p-0.08-i*0.18)/0.25)
        d.rectangle([x,yy,x+cw,yy+380],fill=SOFT); d.rectangle([x,yy,x+cw,yy+10],fill=FL if c["neg"] else BLUE)
        d.text((x+30,yy+40),c["label"],font=F(SAN,38),fill=SUB)
        val=c["val"]*k; sg=("+" if val>0 else "−" if val<0 else "") if c.get("sign",True) else ""
        s=sg+f"{abs(val):.{c.get('dec',1)}f}"
        d.text((x+30,yy+110),s,font=F(SER,130 if len(s)<=5 else 110),fill=FL if c["neg"] else BLUE)
        d.text((x+30,yy+290),c.get("sub","만 명 (전년 동월 대비)"),font=F(SANR,32),fill=SUB)

def r_big(d,p,sc):
    y=headline(d,420,sc["head"],78)
    k=ease(p/0.3); v=sc["big"]*k
    d.text((60,y-10),f"{v:.{sc.get('dec',1)}f}"+sc.get("suffix","%"),font=F(SER,180),fill=FL)
    d.text((60,y+220),sc["bigsub"],font=F(SAN,40),fill=INK)
    # bars
    bars=sc.get("bars",[]); base=y+530; mx=50; bw=200; gap=(W-120-3*bw)//2
    for i,(lab,val) in enumerate(bars):
        kk=ease((p-0.25-i*0.08)/0.3); hgt=(val-35)/(mx-35)*200*kk
        x=60+i*(bw+gap); col=FL if i==len(bars)-1 else (180,172,160)
        d.rectangle([x,base-hgt,x+bw,base],fill=col)
        if kk>0.9: ctxt=f"{val}%"; d.text((x+(bw-tw(d,ctxt,F(SAN,40)))/2,base-hgt-58),ctxt,font=F(SAN,40),fill=INK)
        d.text((x+(bw-tw(d,lab,F(SANR,32)))/2,base+14),lab,font=F(SANR,32),fill=SUB)
    if bars: d.line([60,base,W-60,base],fill=INK,width=3)

def r_div(d,p,sc):
    y=headline(d,420,sc["head"],74)+30
    rows=sc["rows"]; mx=max(abs(v) for _,v in rows); cx=W//2+60; half=(W-120)//2-200
    d.text((60,y),sc.get("unit","단위: 만 명, 전년 동월 대비"),font=F(SANR,30),fill=SUB); y+=60
    rh=sc.get("rh",120)
    d.line([cx,y-10,cx,y+len(rows)*rh],fill=INK,width=3)
    for i,(lab,v) in enumerate(rows):
        k=ease((p-0.1-i*0.06)/0.3); L=abs(v)/mx*half*k; yy=y+i*rh
        col=BLUE if v>0 else FL; bh=rh-46
        if v>0: d.rectangle([cx,yy,cx+L,yy+bh],fill=col)
        else: d.rectangle([cx-L,yy,cx,yy+bh],fill=col)
        fl=F(SAN,38)
        lx= cx-20-tw(d,lab,fl) if v>0 else cx+20
        d.text((lx,yy+bh/2-30),lab,font=fl,fill=INK)
        if k>0.85:
            vs=("+" if v>0 else "−")+f"{abs(v):.1f}"; fv=F(SER,44)
            vx= cx+L+14 if v>0 else cx-L-14-tw(d,vs,fv)
            d.text((vx,yy+bh/2-34),vs,font=fv,fill=col)

def r_quote(d,p,sc):
    y=headline(d,420,sc["head"],74)+60
    d.text((60,y-40),"“",font=F(SER,260),fill=FL)
    for i,item in enumerate(sc["items"]):
        k=ease((p-0.15-i*0.15)/0.25)
        if k<=0: continue
        yy=y+190+i*130; x=60+int((1-k)*80)
        d.rectangle([x,yy,x+12,yy+100],fill=FL)
        d.text((x+40,yy+12),item,font=F(SER,64),fill=INK)
    d.text((60,y+190+len(sc["items"])*130+20),sc["attr"],font=F(SANR,34),fill=SUB)

def r_end(d,p,sc):
    ctext(d,560,"더 자세한 기사는",F(SANR,48),SUB)
    ctext(d,650,"잡플레어 뉴스",F(SER,130),INK)
    d.line([300,840,W-300,840],fill=FL,width=6)
    ctext(d,880,sc["url"],F(SAN,56),FL)
    ctext(d,990,"노동시장 리포트 · 주 2회 숏폼 브리핑",F(SANR,38),SUB)

def r_sponsor(d,p,sc):
    d.rectangle([0,300,W,1530],fill=PAPER)
    ctext(d,600,"이 영상은",F(SANR,60),SUB)
    k=ease(p/0.35)
    ctext(d,700,"서울현대교육재단이",F(SER,104),INK)
    d.line([W/2-300*k,870,W/2+300*k,870],fill=FL,width=6)
    ctext(d,910,"후원합니다.",F(SER,80),INK)

def r_intro(d,p,sc):
    k=ease(p/0.3)
    ctext(d,520,sc["date"],F(SAN,46),FL)
    d.line([W/2-200*k,600,W/2+200*k,600],fill=INK,width=3)
    ctext(d,650,"서울현대교육재단이 후원하는",F(SANR,48),SUB)
    ctext(d,730,"잡플레어 뉴스",F(SER,140),INK)
    ctext(d,930,"숏폼 브리핑 · "+cfg["issue"].split(" · ")[0].replace("숏폼 브리핑 ",""),F(SAN,40),SUB)
    ctext(d,1010,"오늘의 주제 : "+sc["topic"],F(SER,52),INK)

R={"intro":r_intro,"hook":r_hook,"big":r_big,"div":r_div,"quote":r_quote,"end":r_end,"sponsor":r_sponsor}

def build_audio(scenes, tts, voice, tail):
    flat = [(si, txt) for si, sc in enumerate(scenes) for txt in sc['lines']]
    t, audio, k = 0.0, [], 0
    for sc in scenes:
        sc['start'] = t; sc['subs'] = []
        for i, line in enumerate(sc['lines']):
            say, shown = (line if isinstance(line, list) else [line, line])
            prev = flat[k - 1][1] if k else ''; nxt = flat[k + 1][1] if k + 1 < len(flat) else ''
            prev = prev if isinstance(prev, str) else prev[0]; nxt = nxt if isinstance(nxt, str) else nxt[0]
            a = trim(tts(say, voice, prev, nxt)); k += 1
            d = len(a) / SR
            sc['subs'].append((t, t + d, shown)); audio.append(a); t += d
            gap = 0.35 if i < len(sc['lines']) - 1 else 0.55
            audio.append(np.zeros(int(SR * gap), dtype=np.float32)); t += gap
        sc['end'] = t
    audio.append(np.zeros(int(SR * tail), dtype=np.float32)); t += tail; scenes[-1]['end'] = t
    return np.concatenate(audio), t

def _ko(n):
    """날짜 숫자를 한글로 읽기(1~31). 음성이 '22일'을 '20일'처럼 흘려 읽는 일을 막는다."""
    u = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구']
    t, o = divmod(n, 10)
    return ((u[t] if t > 1 else '') + ('십' if t else '') + u[o]) or '영'

def render(spec_path, use_dummy=False):
    global cfg
    raw = open(spec_path, 'rb').read(); cfg = json.loads(raw)
    vid = cfg['id']; no = cfg['no']
    y, m, d = map(int, cfg['date'].split('-'))
    import datetime as _dt
    wd = WEEK[_dt.date(y, m, d).weekday()]
    cfg.setdefault('issue', f'숏폼 브리핑 제{no}호 · {y}년 {m}월 {d}일({wd})')
    scenes = cfg['scenes']
    # 고정 순서: 시작 멘트(날짜 + 후원) → 본문 → 사이트 안내 → 후원 멘트 (기영 지시)
    sponsor = cfg.get('sponsor', '서울현대교육재단')
    scenes.insert(0, {"type": "intro", "date": f"{y}년 {m}월 {d}일 {wd}요일", "topic": cfg['topic'],
                      "lines": [[f"{_ko(m)}월 {_ko(d)}일 {wd}요일, {sponsor}이 후원하는 잡플레어 뉴스입니다.",
                                 f"{m}월 {d}일 {wd}요일, {sponsor}이 후원하는 잡플레어 뉴스입니다."]]})
    scenes.append({"type": "end", "url": "shedu.shop", "lines": ["자세한 내용은 잡플레어 뉴스에서 확인하세요."]})
    scenes.append({"type": "sponsor", "sec": "후원", "lines": [f"이 영상은 {sponsor}이 후원합니다."]})
    voice = {**DEFAULT_VOICE, **cfg.get('voice', {})}
    if not use_dummy and (not os.environ.get('TYPECAST_API_KEY') or not voice.get('id')):
        why = 'Secret TYPECAST_API_KEY가 없어' if not os.environ.get('TYPECAST_API_KEY') else '대본 파일 voice.id가 비어 있어'
        print(f'::warning::{vid}: {why} 건너뜁니다. 목소리 후보는 Run workflow > voices로 만듭니다.'); return
    a, total = build_audio(scenes, dummy if use_dummy else typecast, voice, cfg.get('tail', 1.0))
    tmp = tempfile.mkdtemp()
    raw_wav, voice_wav = os.path.join(tmp, 'raw.wav'), os.path.join(tmp, 'voice.wav')
    a = a / max(1e-6, float(np.abs(a).max())) * 0.9
    with wave.open(raw_wav, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((a * 32767).astype(np.int16).tobytes())
    af = 'anull' if use_dummy else 'acompressor=threshold=-20dB:ratio=2.5:attack=5:release=100,loudnorm=I=-15:TP=-1.5'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', raw_wav, '-af', af, '-ar', str(SR), voice_wav], check=True)

    out_dir = os.path.join(ROOT, 'media', 'shorts'); os.makedirs(out_dir, exist_ok=True)
    mp4 = os.path.join(out_dir, f'{vid}.mp4')
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                           '-i', voice_wav, '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-pix_fmt', 'yuv420p',
                           '-c:a', 'aac', '-b:a', '160k', '-af', 'apad', '-shortest', '-movflags', '+faststart', mp4], stdin=subprocess.PIPE)
    N = int(math.ceil(total * FPS)); poster = None
    for fi in range(N):
        tm = fi / FPS
        sc = next((s for s in scenes if s['start'] <= tm < s['end']), scenes[-1])
        p = (tm - sc['start']) / max(0.01, sc['end'] - sc['start'])
        im = Image.new('RGB', (W, H), PAPER); dr = ImageDraw.Draw(im)
        masthead(dr, sc.get('sec', cfg['sec']))
        R[sc['type']](dr, p, sc)
        if sc['type'] != 'sponsor': caption(dr, tm, sc)
        tk = footer(dr, tm); im.paste(tk, (210, 1610)); dr.line([60, 1760, W - 60, 1760], fill=RULE, width=2)
        ctext(dr, 1780, 'ⓒ 잡플레어 뉴스 · 무단 전재 및 재배포 금지', F(SANR, 26), SUB)
        fade = min(1, (tm - sc['start']) / 0.2)
        if fade < 1 and sc is not scenes[0]: im = Image.blend(Image.new('RGB', (W, H), PAPER), im, fade)
        ff.stdin.write(im.tobytes())
        if poster is None and sc is scenes[1] and p > 0.8: poster = im.copy()
    ff.stdin.close(); ff.wait()
    if ff.returncode: sys.exit('ffmpeg 실패')
    (poster or im).resize((540, 960)).save(os.path.join(out_dir, f'{vid}.jpg'), quality=82)
    def ts(x): return f'{int(x//3600):02}:{int(x%3600//60):02}:{int(x%60):02},{int((x%1)*1000):03}'
    subs = [s for sc in scenes for s in sc['subs']]
    with open(os.path.join(out_dir, f'{vid}.srt'), 'w') as f:
        for n, (s, e, txt) in enumerate(subs, 1): f.write(f'{n}\n{ts(s)} --> {ts(e)}\n{txt}\n\n')
    site = {"id": vid, "no": no, "d": f"{cfg['date']} {cfg.get('time', '07:00')}", "sec": cfg.get('siteSec', 'labor'), "k": cfg['sec'],
            "t": cfg['title'], "l": cfg['summary'], "video": f"/media/shorts/{vid}.mp4", "poster": f"/media/shorts/{vid}.jpg",
            "dur": round(total), "youtube": cfg.get('youtube', ''), "script": [s[2] for s in subs], "src": cfg['src'],
            "sponsor": sponsor, "aiVoice": True, "srcHash": hashlib.sha256(raw).hexdigest()[:16]}
    if use_dummy: site['hold'] = True  # 무음 점검본은 사이트에 올리지 않음
    os.makedirs(os.path.join(ROOT, 'content', 'shorts'), exist_ok=True)
    with open(os.path.join(ROOT, 'content', 'shorts', f'{vid}.json'), 'w') as f: json.dump(site, f, ensure_ascii=False, indent=2); f.write('\n')
    print(f'{vid}: {total:.1f}초, {len(subs)}문장 → {mp4}')
    if total > 60: print(f'::warning::{vid}가 {total:.0f}초로 1분을 넘습니다. 대본을 줄이거나 voice.tempo를 올리세요.')

def changed():
    src = os.path.join(ROOT, 'shorts', 'src'); out = []
    for fn in sorted(os.listdir(src)):
        if not fn.endswith('.json'): continue
        raw = open(os.path.join(src, fn), 'rb').read(); vid = json.loads(raw)['id']
        meta = os.path.join(ROOT, 'content', 'shorts', f'{vid}.json')
        old = json.load(open(meta)).get('srcHash') if os.path.exists(meta) else None
        if old != hashlib.sha256(raw).hexdigest()[:16]: out.append(os.path.join(src, fn))
    return out

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('spec', nargs='*'); ap.add_argument('--dummy', action='store_true'); ap.add_argument('--changed', action='store_true')
    a = ap.parse_args()
    specs = changed() if a.changed else a.spec
    if not specs: print('다시 만들 편이 없습니다.')
    for s in specs: render(s, a.dummy)
