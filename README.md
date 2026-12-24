# 잡플레어 뉴스 (가칭)

직업훈련·고용노동 정책·청년·중장년 취업 정책을 공공기관 원문을 근거로 매일 정리하는 취업 전문 뉴스 사이트입니다. 발행사는 잡플레어입니다.

이 저장소는 원래 "글로벌 커리어 스쿨" 상품 페이지였습니다. 그 내용은 `backup/global-career-school-2026-12-07` 브랜치에 그대로 남아 있습니다.

## 구조
| 경로 | 내용 |
|---|---|
| `content/articles/*.json` | 기사 한 건당 파일 하나. 편집부가 직접 고치거나 추가하는 곳 |
| `data/stats.json` | 메인 고용 지표 띠 (KOSIS 키가 있으면 새 달 자료가 나올 때 자동 갱신) |
| `data/kosis/employment.json` | 노동시장 리포트 그래프용 최근 25개월 고용 시계열 (KOSIS) |
| `data/deadlines.json` | "다가오는 마감" 목록 (지난 일정은 자동으로 빠짐) |
| `data/sources/` | 자동 수집한 보도자료 원문 (검수할 때 비교용) |
| `data/leads.json` | 다른 발굴처에서 모은 "취재 후보" (최근 90일) |
| `site/config.mjs` | 사이트 이름, 주소, 섹션, 베타 안내 문구 |
| `site/style.css` | 디자인 (보고용 시안 v0.1 그대로) |
| `scripts/build.mjs` | 정적 사이트 생성 → `public/` (Vercel이 배포 때 실행) |
| `scripts/collect.mjs` | 고용노동부 보도자료 수집 → 기사 초안, 다른 발굴처 → 초안 또는 취재 후보 |
| `scripts/lib/sources.mjs` | 발굴처 목록 (보도계획서 1순위). 여기에 한 줄 더하면 수집 대상이 늘어남 |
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
5. 같은 때 다른 발굴처 12곳(고용노동부 RSS 3종, 한국고용정보원, 한국산업인력공단, 한국폴리텍대학, 서울시 일자리 소식, 서울시50플러스재단, 국가데이터처, 한국노동연구원, 대한민국 정책브리핑, 한국직업능력연구원)도 읽습니다.
   - 본문이 함께 오는 서울시 일자리 소식과 정책브리핑의 각 부처 보도자료는 기사 초안까지 만듭니다. 정책브리핑은 Secret `DATA_GO_KR_KEY`(공공데이터포털 「정책브리핑 정책뉴스 API」 인증키)가 있어야 돌고, 고용노동부 글은 기존 수집기와 겹쳐 빼며, 정책브리핑이 직접 쓴 기사는 취재 후보로만 올립니다.
   - 본문이 첨부파일에 있는 보도자료나 공고는 PR에 "취재 후보"로 올리고 `data/leads.json`에 쌓습니다. 기사로 쓸 글은 링크를 주고 기사화를 요청하면 됩니다.
   - 한 곳이 접속되지 않아도 나머지는 계속 수집하고, PR의 "발굴처별 수집 현황"에 실패 이유를 적습니다.
6. Secret `KOSIS_API_KEY`가 있으면 KOSIS 「연령별 경제활동인구 총괄」(DT_1DA7002S)에서 취업자, 고용률(15~64세), 실업률, 청년 고용률(15~29세)을 받아 메인 고용 지표 띠를 갱신합니다(`scripts/stats.mjs`).
   - 새 달 자료가 나왔을 때만 바꾸고, 같은 PR에 "고용 지표(KOSIS)"로 바뀐 값을 적습니다. 같은 달이면 편집자가 고친 메모 문구를 건드리지 않습니다.
   - 접속에 실패하면 기존 값을 그대로 둡니다.

민간 채용 사이트는 수집하지 않습니다. 공공 원문만 씁니다.

## 기사 사진
모든 기사에 사진이 필요하지는 않습니다. 사진은 세 가지 방법으로 들어갑니다.
1. **보도자료 사진(자동)**: 고용노동부 보도자료에 사진(jpg·png)이 첨부돼 있으면 수집기가 `images/기사ID.jpg`로 내려받고 "사진: 고용노동부 제공"을 붙입니다.
2. **AI 생성 이미지(자동, 키 필요)**: 저장소 Secret `OPENAI_API_KEY`가 있으면 사진이 없는 기사에 ChatGPT 이미지 모델로 실사(보도사진 스타일) 이미지를 만듭니다(한 번에 최대 3장, 발행사 소식 제외). 글자·실존 인물·기관 로고는 넣지 않게 지시하고, 화면에는 "AI 생성 이미지"가 항상 표시됩니다.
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
`sec`: policy, training, youth, midlife, support, jobs, data, analysis, news. `pin: true`인 기사는 게재 후 24시간 동안 메인 머리기사로 고정되고(`pin: "2026-12-10 18:00"`처럼 시각을 주면 그때까지), 그 뒤에는 가장 최신 기사가 머리기사가 됩니다. `sample: true`는 [예시] 표시, `pr: true`는 발행사 소식 표시입니다.

## 로컬에서 보기
```
npm install
npm run build      # public/ 생성
npx serve public   # 또는 아무 정적 서버
npm test           # 수집기 테스트
node scripts/collect.mjs --dry-run   # 접속·분류만 점검
```

## 다음 단계(키가 필요한 소스)
- 기업마당 지원사업 공고 → 취업지원사업 섹션 (기업마당 API 키)

## 숏폼 브리핑 (유튜브 쇼츠 + 사이트 숏폼 코너)
주 2회(화·금) 고용 동향·정책을 1분 안팎 세로 영상으로 만듭니다. 음성과 영상이 GitHub에서 한 번에 만들어집니다.
1. `shorts/src/epNN.json`에 대본과 도표 숫자를 씁니다(형식은 `ep01.json` 참고). 시작 멘트("M월 D일 X요일, 잡플레어 뉴스입니다.")와 끝의 사이트 안내는 자동으로 붙습니다. 후원 문구는 넣지 않습니다. 화면·멘트 구성을 바꾸면 `render.py`의 `FORMAT`을 올려 모든 편을 다시 만듭니다.
2. 이 파일을 고치는 PR을 올리면 Actions 「숏폼 제작」이 타입캐스트 음성(Secret `TYPECAST_API_KEY`)으로 `media/shorts/epNN.mp4`·`.jpg`·`.srt`와 `content/shorts/epNN.json`을 만들어 같은 PR에 커밋합니다.
3. 미리보기에서 영상을 확인하고 PR을 병합하면 메인 "숏폼 브리핑"과 `/shorts/`에 게재됩니다. `media/shorts/epNN.mp4`를 받아 유튜브에 올리고, 영상 ID를 `shorts/src/epNN.json`의 `"youtube"`에 넣으면 사이트도 유튜브 플레이어로 바뀝니다.

목소리는 대본 파일의 `"voice"`(타입캐스트 목소리 ID, 속도 `tempo`, 음높이 `pitch`, 감정 `emotion`)로 정합니다. 후보는 Actions > 숏폼 제작 > Run workflow에서 mode `voices`로 실행하면 `shorts/voices-ko.json`과 `shorts/samples/*.mp3`로 나옵니다. 키 없이 화면만 점검하려면 `python3 scripts/shorts/render.py shorts/src/ep01.json --dummy`.
