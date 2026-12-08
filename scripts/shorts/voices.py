#!/usr/bin/env python3
"""타입캐스트 한국어 목소리 목록(shorts/voices-ko.json)과 후보 목소리 샘플(shorts/samples/*.mp3)을 만듭니다.
  python3 scripts/shorts/voices.py                      # 목록만
  python3 scripts/shorts/voices.py --samples tc_a,tc_b  # 지정 목소리로 시작 멘트 샘플
  python3 scripts/shorts/voices.py --samples auto       # 뉴스·내레이션용 후보를 골라 샘플
"""
import argparse, json, os, sys, urllib.request
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
KEY = os.environ.get('TYPECAST_API_KEY') or sys.exit('TYPECAST_API_KEY가 없습니다.')
SAMPLE = '12월 8일 화요일, 서울현대교육재단이 후원하는 잡플레어 뉴스입니다. 10월 취업자는 1년 전보다 13만 9천 명 늘었습니다. 그런데 청년 취업자는 19만 6천 명 줄었습니다.'

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'X-API-KEY': KEY}), timeout=60) as r: return json.load(r)

def tts(vid, model):
    body = {"voice_id": vid, "text": SAMPLE, "model": model, "language": "kor", "output": {"audio_format": "mp3", "audio_tempo": 1.0}}
    req = urllib.request.Request('https://api.typecast.ai/v1/text-to-speech', data=json.dumps(body).encode(), headers={'X-API-KEY': KEY, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=120) as r: return r.read()

ap = argparse.ArgumentParser(); ap.add_argument('--samples', default=''); ap.add_argument('--candidates', action='store_true', help='shorts/voice-candidates.txt 중 샘플 없는 것만'); ap.add_argument('--model', default='ssfm-v30'); a = ap.parse_args()
data = get(f'https://api.typecast.ai/v3/voices?model={a.model}')
voices = data if isinstance(data, list) else data.get('voices', data.get('data', []))
os.makedirs(os.path.join(ROOT, 'shorts'), exist_ok=True)
json.dump(voices, open(os.path.join(ROOT, 'shorts', 'voices-all.json'), 'w'), ensure_ascii=False, indent=1)
def txt(v): return json.dumps(v, ensure_ascii=False).lower()
ko = [v for v in voices if any(k in txt(v) for k in ('kor', '"ko', '한국'))] or voices
json.dump(ko, open(os.path.join(ROOT, 'shorts', 'voices-ko.json'), 'w'), ensure_ascii=False, indent=1)
print(f'목소리 {len(voices)}개, 한국어 후보 {len(ko)}개')
if a.candidates:
    d = os.path.join(ROOT, 'shorts', 'samples')
    lines = [l.split()[0] for l in open(os.path.join(ROOT, 'shorts', 'voice-candidates.txt')) if l.strip() and not l.startswith('#')]
    a.samples = ','.join(v for v in lines if not os.path.exists(os.path.join(d, f'{v}.mp3')))
    if not a.samples: print('새 후보 없음')
if a.samples:
    if a.samples == 'auto':
        pref = [v for v in ko if any(k in txt(v) for k in ('news', 'announc', '아나운서', '뉴스', 'narrat', '내레이'))]
        ids = [v.get('voice_id') or v.get('id') for v in (pref or ko)][:8]
    else:
        ids = [x.strip() for x in a.samples.split(',') if x.strip()]
    d = os.path.join(ROOT, 'shorts', 'samples'); os.makedirs(d, exist_ok=True)
    for vid in ids:
        try:
            open(os.path.join(d, f'{vid}.mp3'), 'wb').write(tts(vid, a.model)); print('샘플', vid)
        except Exception as e:
            print('실패', vid, e)
