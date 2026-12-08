// 숫자 대조: 기사 초안에 나온 숫자가 원문에 그대로 있는지 확인합니다.
// 원문에 없는 숫자가 하나라도 있으면 그 기사는 게재 보류(hold) 대상입니다.

// "2026.12.4" 같은 날짜는 2026, 12, 4로 나누고 "10.5" 같은 소수는 그대로 둡니다. 쉼표는 지웁니다.
export function numbers(text) {
  const out = new Set();
  for (const m of String(text).matchAll(/\d+(?:[.,]\d+)*/g)) {
    const raw = m[0].replace(/,/g, '').replace(/\.$/, '');
    const parts = raw.split('.');
    if (parts.length > 2) parts.forEach(p => p && out.add(String(Number(p))));
    else out.add(parts.length === 2 ? `${Number(parts[0])}.${parts[1]}` : String(Number(raw)));
  }
  return out;
}

// 원문이 "12.10.(목)"처럼 월.일로 쓴 날짜와 "12월 10일"처럼 쓴 날짜를 모두 받아들이도록 쪼갠 값도 넣습니다.
function sourceNumbers(source) {
  const s = numbers(source);
  for (const v of [...s]) if (v.includes('.')) v.split('.').forEach(p => s.add(String(Number(p))));
  return s;
}

export function draftText(a) {
  return [a.t, a.l, ...(a.f || []).map(r => r[1]), ...(a.b || []), a.tip || '', ...(a.charts || []).flatMap(c => c.items.map(i => i.text))].join('\n');
}

// 반환: { ok, missing: [숫자...] }
export function verifyNumbers(article, source, { year } = {}) {
  const src = sourceNumbers(source);
  const y = Number(year || (article.d || '').slice(0, 4)) || new Date().getFullYear();
  const okYears = new Set([y - 1, y, y + 1].map(String));
  const text = draftText(article);
  // "12.24(목)"처럼 단위 없이 쓴 '월.일'은 원문에 월과 일이 각각 있으면 통과. "10.5만"처럼 단위가 붙은 소수는 그대로 대조
  const dateLike = new Set();
  for (const m of text.matchAll(/(\d{1,2})\.(\d{1,2})(?![\d.,]*\s*[만억조천%점배명원개곳건년월일시분p])/g)) dateLike.add(`${Number(m[1])}.${m[2]}`);
  const missing = [...numbers(text)].filter(n => {
    if (src.has(n) || okYears.has(n)) return false;
    if (dateLike.has(n)) { const [mo, d] = n.split('.'); return !(src.has(String(Number(mo))) && src.has(String(Number(d)))); }
    return true;
  });
  return { ok: missing.length === 0, missing };
}
