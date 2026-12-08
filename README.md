# 잡플레어 뉴스 (가칭)

직업훈련·고용노동 정책·청년·중장년 취업 정책을 공공기관 원문을 근거로 매일 정리하는 취업 전문 뉴스 사이트입니다. 발행사는 잡플레어입니다.

이 저장소는 원래 "글로벌 커리어 스쿨" 상품 페이지였습니다. 그 내용은 `backup/global-career-school-2026-12-07` 브랜치에 그대로 남아 있습니다.

## 구조
| 경로 | 내용 |
|---|---|
| `content/articles/*.json` | 기사 한 건당 파일 하나. 편집부가 직접 고치거나 추가하는 곳 |
| `data/stats.json` | 메인 고용 지표 띠 |
| `data/deadlines.json` | "다가오는 마감" 목록 (지난 일정은 자동으로 빠짐) |
| `data/sources/` | 자동 수집한 보도자료 원문 (검수할 때 비교용) |
| `site/config.mjs` | 사이트 이름, 주소, 섹션, 베타 안내 문구 |
| `site/style.css` | 디자인 (보고용 시안 v0.1 그대로) |
| `scripts/build.mjs` | 정적 사이트 생성 → `public/` (Vercel이 배포 때 실행) |
| `scripts/collect.mjs` | 고용노동부 보도자료 수집 → 기사 초안 |
| `.github/workflows/daily-news.yml` | 매일 06시·18시(KST) 자동 수집 |

만들어지는 주소: `/`, `/section/<섹션>/`, `/article/<기사>/`, `/about/`, `/rss.xml`, `/sitemap.xml`. 기사마다 NewsArticle 구조화 데이터와 canonical 주소가 들어갑니다.

## 매일 자동 업데이트 흐름
1. GitHub Actions가 하루 두 번 고용노동부 보도자료 게시판(공개 페이지)을 읽습니다. 컴퓨터를 켜 둘 필요가 없습니다.
2. 취업·고용 관련 자료만 골라 섹션을 붙이고 기사 초안을 만듭니다.
   - 저장소 Secret `ANTHROPIC_API_KEY`가 있으면 Claude가 제목·리드·핵심 정리·해설을 씁니다.
   - 없으면 원문을 발췌·정리한 초안을 만듭니다.
3. 초안 속 숫자가 원문에 있는지 자동 대조합니다. 맞지 않으면 `"hold": true`가 붙어 게재되지 않습니다.
4. 초안은 `bot/news-날짜` 브랜치와 PR로 올라오고, Vercel이 미리보기 주소를 만듭니다. 편집자가 확인하고 PR을 병합하면 사이트에 게재됩니다.
   - 저장소 변수 `AUTO_PUBLISH`를 `true`로 두면 PR 없이 바로 게재합니다.

민간 채용 사이트는 수집하지 않습니다. 공공 원문만 씁니다.

## 기사 사진
모든 기사에 사진이 필요하지는 않습니다. 사진은 세 가지 방법으로 들어갑니다.
1. **보도자료 사진(자동)**: 고용노동부 보도자료에 사진(jpg·png)이 첨부돼 있으면 수집기가 `images/기사ID.jpg`로 내려받고 "사진: 고용노동부 제공"을 붙입니다.
2. **AI 생성 이미지(자동, 키 필요)**: 저장소 Secret `OPENAI_API_KEY`가 있으면 사진이 없는 기사에 ChatGPT 이미지 모델로 실사(보도사진 스타일) 이미지를 만듭니다(한 번에 최대 3장, 고용 지표·발행사 소식 제외). 글자·실존 인물·기관 로고는 넣지 않게 지시하고, 화면에는 "AI 생성 이미지"가 항상 표시됩니다.
3. **직접 올리기**: 검수 PR에 사진 없는 기사마다 ChatGPT에 붙여 넣을 문구가 나옵니다. 만든 그림을 `images/기사ID-ai.jpg`로, 직접 찍거나 받은 사진은 `images/기사ID.jpg`로 올리면 다음 빌드에서 자동으로 연결됩니다(GitHub 웹에서 images 폴더 > Add file > Upload files).

캡션·출처를 직접 쓰려면 기사 파일에 `"img": { "src": "/images/파일.jpg", "caption": "설명", "credit": "출처", "ai": false }`를 넣습니다. 이미 있는 기사에 보도자료 사진을 채우려면 Actions > 매일 뉴스 수집 > Run workflow에서 "사진만 채우기"를 켜고 실행합니다.

## 기사 파일 형식
```json
{
  "id": "moel-20353", "sec": "support", "k": "참여기업 모집",
  "t": "제목", "l": "리드", "d": "2026-12-03 12:00",
  "f": [["항목", "내용"]], "b": ["본문 단락"], "tip": "잡플레어의 해설",
  "src": ["원문 이름", "https://원문 주소"],
  "up": "2026-12-08 10:00", "upNote": "정정 내용",
  "auto": true, "ai": true, "hold": false, "pin": false, "sample": false, "pr": false
}
```
`sec`: policy, training, youth, midlife, support, jobs, data, analysis, news. `pin: true`인 기사가 메인 머리기사가 됩니다. `sample: true`는 [예시] 표시, `pr: true`는 발행사 소식 표시입니다.

## 로컬에서 보기
```
npm install
npm run build      # public/ 생성
npx serve public   # 또는 아무 정적 서버
npm test           # 수집기 테스트
node scripts/collect.mjs --dry-run   # 접속·분류만 점검
```

## 다음 단계(키가 필요한 소스)
- 공공데이터포털 공공기관 채용정보 → 채용 속보 섹션 (공공데이터포털 인증키)
- 기업마당 지원사업 공고 → 취업지원사업 섹션 (기업마당 API 키)
- KOSIS 고용동향 → 고용 지표 띠 자동 갱신 (KOSIS 인증키)
