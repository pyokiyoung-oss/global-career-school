// 고용노동부 보도자료 외 기사 발굴처 (보도계획서 1순위 17곳 중 GitHub 서버에서 자동 수집이 되는 11곳)
//  mode 'draft' : RSS에 본문이 함께 오는 곳 → 기사 초안까지 만듦
//  mode 'lead'  : 본문이 첨부파일(HWP·PDF)에 있거나 공고성 글 → "취재 후보"로 PR에 올리고 data/leads.json에 쌓음
// 자동 수집이 안 되는 곳(키 필요·수동)은 MANUAL에 이유와 함께 적어 둡니다.
import { decode, htmlToText } from './moel.mjs';

export const SOURCES = [
  { id: 'moel-notice', name: '고용노동부 알려드립니다', credit: '고용노동부', type: 'rss', url: 'https://www.moel.go.kr/rss/notice.do', mode: 'lead' },
  { id: 'moel-policy', name: '고용노동부 정책자료', credit: '고용노동부', type: 'rss', url: 'https://www.moel.go.kr/rss/policy.do', mode: 'lead' },
  { id: 'moel-law', name: '고용노동부 입법·행정예고', credit: '고용노동부', type: 'rss', url: 'https://www.moel.go.kr/rss/lawinfo.do', mode: 'lead', sec: 'policy' },
  { id: 'keis', name: '한국고용정보원 보도자료', credit: '한국고용정보원', type: 'board', url: 'https://www.keis.or.kr/keis/ko/bbs/225/list.do', mode: 'lead', sec: 'labor' },
  { id: 'hrdk', name: '한국산업인력공단 공지사항', credit: '한국산업인력공단', type: 'board', url: 'https://www.hrdkorea.or.kr/3/1/1', mode: 'lead' },
  // 직업능력심사평가원(https://www.ksqa.or.kr/?pid=HP010201)은 GitHub 서버에서 접속이 안 돼(2026-12-08 확인) MANUAL로 둠
  { id: 'kopo', name: '한국폴리텍대학 공지사항', credit: '한국폴리텍대학', type: 'board', url: 'https://www.kopo.ac.kr/board.do?menu=115', mode: 'lead',
    link: a => { const id = a.match(/fn_board_detail\('(\d+)'\)/)?.[1]; return id && `https://www.kopo.ac.kr/board.do?menu=115&mode=view&post=${id}`; } },
  { id: 'seoul', name: '서울시 일자리 소식', credit: '서울특별시', type: 'rss', url: 'https://news.seoul.go.kr/economy/archives/category/jobplan-news_c1/news_job-news-n1/feed', mode: 'draft', sec: 'support' },
  { id: '50plus', name: '서울시50플러스재단 공지사항', credit: '서울시50플러스재단', type: 'board', url: 'https://www.50plus.or.kr/notice.do', mode: 'lead', sec: 'midlife' },
  { id: 'mods', name: '국가데이터처 보도자료', credit: '국가데이터처', type: 'rss', url: 'https://mods.go.kr/board.es?mid=a10301010000&bid=a103010100&act=rss', mode: 'lead', strict: true },
  { id: 'kli', name: '한국노동연구원 보도자료', credit: '한국노동연구원', type: 'board', url: 'https://www.kli.re.kr/kli/nscvrgList.es?mid=a10305000000', mode: 'lead', sec: 'labor' },
  // 정책브리핑 정책뉴스 API(공공데이터포털). Secret DATA_GO_KR_KEY가 있어야 돌고, 고용노동부 글은 기존 수집기와 겹쳐 뺌.
  // 각 부처 보도자료(GroupingCode brief)는 본문이 오므로 초안, 정책브리핑 기사는 취재 후보로만.
  { id: 'korea', name: '대한민국 정책브리핑', credit: '대한민국 정책브리핑', type: 'api', mode: 'draft', strict: true, keyEnv: 'DATA_GO_KR_KEY',
    url: 'https://apis.data.go.kr/1371000/policyNewsService2/policyNewsList2', skipMinister: /고용노동부/ },
  { id: 'krivet', name: '한국직업능력연구원 보도', credit: '한국직업능력연구원', type: 'board', url: 'https://www.krivet.re.kr/kor/sub.do?menuSn=23', mode: 'lead', sec: 'training' },
];

// 1순위지만 아직 자동 수집하지 않는 곳 (PR 보고서 끝에 안내)
export const MANUAL = [
  ['고용노동부 보도자료', '기존 수집기(moel-번호)로 계속 수집'],
  ['KOSIS 국가통계포털', '기사 수집이 아니라 메인 고용 지표 띠 갱신에 씀(scripts/stats.mjs, KOSIS_API_KEY)'],
  ['고용행정통계', '매월 고용노동부 보도자료(「고용행정 통계로 본 노동시장 동향」)로 들어옴'],
  ['직업능력심사평가원', 'GitHub 서버에서 접속이 막힘(해외 접속 차단으로 보임). 사람이 주 2회 심사평가공고 확인'],
  ['고용24', '목록이 스크립트로만 열려 자동 수집 불가. 사람이 주 1회 확인'],
  ['의안정보시스템', '검색 화면 방식이라 사람이 주 2회 키워드(고용, 근로, 직업훈련) 검색'],
  ['빅카인즈', '수집 대상이 아닌 이슈 점검 도구. 사람이 매일 키워드 검색'],
];

// 기사 소재가 아닌 기관 운영 공지
export const NOISE = /서비스\s*(일시\s*)?중단|시스템\s*(정기\s*)?점검|사칭|운영\s*시간|직원\s*채용|채용\s*공고|기간제|계약직|입찰|낙찰|용역|수탁|위탁기관|구입|배부내역|차량\s*2부제|개인정보|휴관|이전\s*안내|홈페이지\s*개편|개원\s*\d+주년|창립\s*\d+주년|봉사활동|기부|나눔\s*행사|김장|공모\s*직위|직위\s*공개모집/;

const clean = s => decode(String(s).replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const ymd = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const DATE = /(20\d\d)\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})/;

// RSS 2.0 → [{ title, url, date, body }]
export function parseRss(xml) {
  const out = [];
  for (const [, it] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const tag = n => it.match(new RegExp(`<${n}\\b[^>]*>([\\s\\S]*?)<\\/${n}>`, 'i'))?.[1] ?? '';
    const title = clean(tag('title'));
    const url = clean(tag('link'));
    const rawDate = clean(tag('pubDate') || tag('dc:date'));
    let date = '';
    const m = rawDate.match(DATE) || rawDate.match(/^(20\d\d)(\d\d)(\d\d)/);
    if (m) date = ymd(m[1], m[2], m[3]);
    else if (rawDate && !isNaN(Date.parse(rawDate))) date = new Date(Date.parse(rawDate) + 9 * 3600e3).toISOString().slice(0, 10);
    const html = tag('content:encoded') || tag('description');
    const body = htmlToText(html.replace(/<!\[CDATA\[|\]\]>/g, ''));
    if (title && url) out.push({ title, url, date, body });
  }
  return out;
}

// 게시판 목록(표 또는 목록형) → [{ title, url, date }]
// 날짜가 있는 줄마다 가장 긴 링크 글을 제목으로 봅니다. 링크가 스크립트면 source.link로 주소를 만듭니다.
export function parseBoard(html, source) {
  let rows = (html.match(/<tr[\s>][\s\S]*?<\/tr>/gi) || []).filter(r => DATE.test(clean(r)));
  if (rows.length < 3) rows = (html.match(/<li[\s>][\s\S]*?<\/li>/gi) || []).filter(r => DATE.test(clean(r)));
  const seen = new Set(), out = [];
  for (const row of rows) {
    const r = row.replace(/<!--[\s\S]*?-->/g, '');
    let best = null;
    for (const m of r.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const head = m[2].match(/<(h\d|strong)\b[^>]*class="[^"]*title[^"]*"[^>]*>([\s\S]*?)<\/\1>/i)?.[2];
      const title = clean(head ?? m[2]).replace(DATE, '').replace(/\s+N$/, '').replace(/^\([^)]{0,12}보도자료\)\s*/, '').trim();
      if (title.length >= 6 && (!best || title.length > best.title.length)) best = { attrs: m[1], title };
    }
    if (!best) continue;
    const d = clean(r).match(DATE);
    const href = decode(best.attrs.match(/href="([^"]*)"/)?.[1] || '');
    let url = source.link ? source.link(best.attrs) : null;
    if (!url && href && !/^(#|javascript:)/i.test(href)) url = new URL(href, source.url).href;
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({ title: best.title, url, date: ymd(d[1], d[2], d[3]) });
  }
  return out;
}

// 정책브리핑 정책뉴스 API 주소(최근 days일). 키는 Decoding 키를 권장하지만 Encoding 키를 넣어도 되게 풀어서 씁니다.
export function koreaApiUrl(base, key, now = new Date(), days = 3) {
  const d = n => new Date(now.getTime() + 9 * 3600e3 - n * 864e5).toISOString().slice(0, 10).replace(/-/g, '');
  const k = /%[0-9A-F]{2}/i.test(key) ? decodeURIComponent(key) : key;
  return `${base}?${new URLSearchParams({ serviceKey: k, startDate: d(days - 1), endDate: d(0) })}`;
}

// 정책브리핑 정책뉴스 API(XML) → [{ title, url, date, body, brief, minister, kogl }]
export function parseKoreaApi(xml) {
  const code = xml.match(/<resultCode>([^<]*)<\/resultCode>/)?.[1] ?? xml.match(/<returnReasonCode>([^<]*)</)?.[1];
  if (code && code !== '00' && code !== '0') {
    const msg = xml.match(/<resultMsg>([^<]*)</)?.[1] || xml.match(/<returnAuthMsg>([^<]*)</)?.[1] || '';
    throw new Error(`정책브리핑 API 오류 ${code} ${msg}`.trim());
  }
  const out = [];
  for (const [, it] of xml.matchAll(/<NewsItem\b[^>]*>([\s\S]*?)<\/NewsItem>/g)) {
    const raw = n => (it.match(new RegExp(`<${n}\\b[^>]*>([\\s\\S]*?)<\\/${n}>`))?.[1] ?? '').replace(/<!\[CDATA\[|\]\]>/g, '');
    const title = clean(raw('Title'));
    const url = clean(raw('OriginalUrl'));
    const m = clean(raw('ApproveDate')).match(/^(\d\d)\/(\d\d)\/(20\d\d)/);
    let html = raw('DataContents');
    if (/&lt;/.test(html)) html = decode(html);
    const subs = ['SubTitle1', 'SubTitle2', 'SubTitle3'].map(n => clean(raw(n))).filter(Boolean);
    const body = [...subs.map(x => `- ${x} -`), htmlToText(html)].join('\n');
    if (title && url) out.push({ title, url, date: m ? ymd(m[3], m[1], m[2]) : '', body, brief: clean(raw('GroupingCode')) === 'brief', minister: clean(raw('MinisterCode')), kogl: clean(raw('KoglType')) });
  }
  return out;
}

// 같은 글을 다시 올리지 않도록 쓰는 키 (주소에서 페이지 번호 같은 부가 인자는 뺌)
export function itemKey(source, url) {
  const u = new URL(url);
  for (const p of ['pageIndex', 'pageItm', 'pageNo', 'nPage', 'b_list', 'searchOrderSort', 'searchGbn', 'searchType', 'searchText', 'keyYear', 'keyField', 'keyWord', 'tag', 'ref_bid']) u.searchParams.delete(p);
  return `${source.id}:${u.pathname}${u.search}`;
}
