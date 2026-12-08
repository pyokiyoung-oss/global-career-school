// KOSIS(국가통계포털) 공유서비스 OpenAPI로 경제활동인구조사 월별 수치를 받아
// 메인의 고용 지표 띠(data/stats.json)와 그래프용 시계열(data/kosis/employment.json)을 만듭니다.
// 통계표: 국가데이터처 「연령별 경제활동인구 총괄」 DT_1DA7002S (월, 천명·%)

export const TABLE = { orgId: '101', tblId: 'DT_1DA7002S', name: '연령별 경제활동인구 총괄' };
export const TABLE_PAGE = `https://kosis.kr/statHtml/statHtml.do?orgId=${TABLE.orgId}&tblId=${TABLE.tblId}`;

// 비교·연속 하락 계산에 쓸 기간(개월). 60개월이면 최대 48개월 연속까지 셉니다.
export const PERIODS = 60;

export function kosisUrl(key, periods = PERIODS) {
  const q = new URLSearchParams({
    method: 'getList', apiKey: key, orgId: TABLE.orgId, tblId: TABLE.tblId,
    objL1: 'ALL', itmId: 'ALL', prdSe: 'M', newEstPrdCnt: String(periods), format: 'json', jsonVD: 'Y',
  });
  return `https://kosis.kr/openapi/Param/statisticsParameterData.do?${q}`;
}

// 연령 이름은 표에 "15 - 64세"처럼 띄어 쓰여 있어 공백·물결·줄표를 맞춰 비교합니다.
const norm = s => String(s || '').replace(/\s+/g, '').replace(/[~∼〜－–—]/g, '-');
export const AGE = { all: '15세이상전체', a1564: '15-64세', a1529: '15-29세' };

/** API 응답(JSON 배열)을 { '15세이상전체': { '취업자': { '202610': 29179, ... } } } 꼴로 바꿉니다. */
export function parseKosis(json) {
  const rows = typeof json === 'string' ? JSON.parse(json) : json;
  if (!Array.isArray(rows)) {
    const msg = rows && (rows.errMsg || rows.err) ? `${rows.err || ''} ${rows.errMsg || ''}`.trim() : '알 수 없는 응답';
    throw new Error(`KOSIS 응답 오류: ${msg}`);
  }
  const out = {};
  for (const r of rows) {
    const age = norm(r.C1_NM), item = norm(r.ITM_NM), v = Number(String(r.DT).replace(/,/g, ''));
    if (!age || !item || !/^\d{6}$/.test(r.PRD_DE) || !Number.isFinite(v)) continue;
    ((out[age] ||= {})[item] ||= {})[r.PRD_DE] = v;
  }
  return out;
}

const prevYear = p => `${Number(p.slice(0, 4)) - 1}${p.slice(4)}`;
const round1 = x => Math.round(x * 10) / 10;
const sign = x => (x > 0 ? '+' : x < 0 ? '-' : '');
const man = thousands => `${(thousands / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}만`;

/** 최근 시점부터 전년 동월 대비 같은 방향(하락/상승)이 몇 개월 이어졌는지 셉니다. */
export function streak(series, latest) {
  const periods = Object.keys(series).sort();
  const yoy = p => (series[p] != null && series[prevYear(p)] != null ? round1(series[p] - series[prevYear(p)]) : null);
  const first = yoy(latest);
  if (!first) return { dir: 0, n: 0, capped: false };
  const dir = Math.sign(first);
  let n = 0, i = periods.indexOf(latest);
  for (; i >= 0; i--) {
    const d = yoy(periods[i]);
    if (d == null || Math.sign(d) !== dir) break;
    n++;
  }
  // 가장 오래된 비교 가능 시점까지 이어졌다면 실제로는 더 길 수 있습니다.
  const capped = i >= 0 ? yoy(periods[i]) == null : true;
  return { dir, n, capped };
}

/** 파싱한 표에서 메인 고용 지표 띠 내용을 만듭니다. 값이 하나라도 없으면 오류를 냅니다. */
export function buildStats(table, { articleExists = () => false } = {}) {
  const pick = (age, item) => {
    const s = table[norm(age)]?.[norm(item)];
    if (!s) throw new Error(`KOSIS 표에서 "${age} / ${item}" 행을 찾지 못했습니다`);
    return s;
  };
  const emp = pick(AGE.all, '취업자');
  const rate1564 = pick(AGE.a1564, '고용률');
  const unemp = pick(AGE.all, '실업률');
  const youth = pick(AGE.a1529, '고용률');

  const latest = Object.keys(emp).sort().at(-1);
  const prev = prevYear(latest);
  for (const [n, s] of [['취업자', emp], ['고용률 15~64세', rate1564], ['실업률', unemp], ['청년 고용률', youth]]) {
    if (s[latest] == null || s[prev] == null) throw new Error(`${n}: ${latest} 또는 전년 동월 값이 없습니다`);
  }
  const y = latest.slice(0, 4), m = Number(latest.slice(4));
  const d = (s) => round1(s[latest] - s[prev]);

  const dEmp = s => s[latest] - s[prev];
  const yStreak = streak(youth, latest);
  const youthNote = yStreak.n >= 2
    ? `15~29세, ${yStreak.n}개월${yStreak.capped ? ' 이상' : ''} 연속 ${yStreak.dir < 0 ? '하락' : '상승'}`
    : '15~29세, 전년 동월 대비';

  const slug = `employment-${y}-${String(m).padStart(2, '0')}`;
  const hasArticle = articleExists(slug);
  return {
    period: `${y}년 ${m}월`,
    source: `국가데이터처 「경제활동인구조사」 ${y}년 ${m}월 (KOSIS 자동 갱신)`,
    link: hasArticle ? `/article/${slug}/` : '/section/labor/',
    linkLabel: hasArticle ? '고용동향 기사 보기' : '노동시장 리포트 보기',
    items: [
      { label: '취업자', value: man(emp[latest]), change: `${sign(dEmp(emp))}${man(Math.abs(dEmp(emp)))}`, good: dEmp(emp) >= 0, note: `${m}월, 전년 동월 대비` },
      { label: '고용률 15~64세', value: `${rate1564[latest].toFixed(1)}%`, change: `${sign(d(rate1564))}${Math.abs(d(rate1564)).toFixed(1)}%p`, good: d(rate1564) >= 0, note: '전년 동월 대비' },
      { label: '실업률', value: `${unemp[latest].toFixed(1)}%`, change: `${sign(d(unemp))}${Math.abs(d(unemp)).toFixed(1)}%p`, good: d(unemp) <= 0, note: '전년 동월 대비' },
      { label: '청년 고용률', value: `${youth[latest].toFixed(1)}%`, change: `${sign(d(youth))}${Math.abs(d(youth)).toFixed(1)}%p`, good: d(youth) >= 0, note: youthNote },
    ],
    latest,
  };
}

/** 노동시장 리포트 그래프용 최근 25개월 시계열 */
export function buildSeries(table, months = 25) {
  const s = (age, item) => table[norm(age)]?.[norm(item)] || {};
  const pick = { '취업자(천명)': s(AGE.all, '취업자'), '고용률 15~64세(%)': s(AGE.a1564, '고용률'), '실업률(%)': s(AGE.all, '실업률'), '청년 고용률 15~29세(%)': s(AGE.a1529, '고용률'), '청년 실업률 15~29세(%)': s(AGE.a1529, '실업률') };
  const periods = Object.keys(pick['취업자(천명)']).sort().slice(-months);
  return {
    source: `국가데이터처 「${TABLE.name}」 (${TABLE.tblId})`,
    sourceUrl: TABLE_PAGE,
    periods: periods.map(p => `${p.slice(0, 4)}.${p.slice(4)}`),
    series: Object.fromEntries(Object.entries(pick).map(([k, v]) => [k, periods.map(p => v[p] ?? null)])),
  };
}
