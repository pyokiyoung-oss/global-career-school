// 고용노동부 보도자료 게시판(공공기관 공개 페이지) 읽기
// 목록: https://www.moel.go.kr/news/enews/report/enewsList.do
// 본문: https://www.moel.go.kr/news/enews/report/enewsView.do?news_seq=번호
export const MOEL_BASE = 'https://www.moel.go.kr/news/enews/report/';
export const moelViewUrl = seq => `${MOEL_BASE}enewsView.do?news_seq=${seq}`;

const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", middot: '·', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', hellip: '…', bull: '•', ndash: '–', mdash: '—', times: '×', rarr: '→', larr: '←', sim: '∼' };
export function decode(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e.toLowerCase()] ?? m;
  });
}

export function htmlToText(html) {
  const t = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return decode(t).split('\n').map(l => l.replace(/[ \t ]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// 목록 페이지 → [{ seq, title, date: 'YYYY-MM-DD' }]
export function parseList(html) {
  const out = [];
  const re = /news_seq=(\d+)"[^>]*?title="([^"]*)"[\s\S]*?aria-label="등록일">\s*([\d.]+)\s*</g;
  for (const m of html.matchAll(re)) out.push({ seq: m[1], title: decode(m[2]).replace(/\s+/g, ' ').trim(), date: m[3].replace(/\./g, '-') });
  return out;
}

// class 속성에 name이 들어간 첫 div의 안쪽 HTML (중첩 div 고려)
function innerDiv(html, name) {
  const start = html.search(new RegExp(`<div[^>]*class="[^"]*\\b${name}\\b[^"]*"[^>]*>`));
  if (start < 0) return null;
  const open = html.indexOf('>', start) + 1;
  let depth = 1, i = open;
  const tag = /<\/?div\b[^>]*>/gi; tag.lastIndex = open;
  for (let m; (m = tag.exec(html));) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (depth === 0) { i = m.index; break; }
  }
  return html.slice(open, i);
}

// 본문 페이지 → { title, date, body }
export function parseView(html) {
  const dd = [...html.matchAll(/<dt[^>]*>\s*([^<]+?)\s*<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)].map(m => [m[1].trim(), htmlToText(m[2])]);
  const get = k => dd.find(x => x[0] === k)?.[1] || '';
  const content = innerDiv(html, 'news_content') ?? innerDiv(html, 'b_content');
  return { title: get('제목').replace(/\s+/g, ' '), date: get('등록일').slice(0, 10), body: content ? htmlToText(content) : '' };
}
