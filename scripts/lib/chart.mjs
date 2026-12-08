// 기사용 막대그래프(서버에서 SVG로 그림, 자바스크립트 없음)
// 기사 파일: "charts": [{ "title": "...", "unit": "억 원", "source": "...", "items": [{ "label": "2026", "value": 988, "text": "988억 원" }, { "label": "2027", "value": 4895, "hi": true }] }]
// - 한 계열만 그립니다(범례 없음). 강조할 막대(hi)만 불꽃 빨강, 나머지는 회색.
// - 막대 끝에 값을 적고, 표로 보기(<details>)를 함께 둡니다.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n).toLocaleString('ko-KR', { maximumFractionDigits: 2 });

// 한글 폭 대략 계산(라벨 칸 너비 정하기용)
const textWidth = (s, size) => [...String(s)].reduce((w, ch) => w + (/[ㄱ-힝]/.test(ch) ? size : /[A-Z0-9%]/.test(ch) ? size * 0.62 : size * 0.52), 0);

export function barChart(c, idx = 0) {
  const items = c.items || [];
  if (!items.length) return '';
  const W = 640, row = 40, bar = 22, top = 8, fs = 14;
  const labelW = Math.min(220, Math.max(...items.map(i => textWidth(i.label, fs))) + 14);
  const texts = items.map(i => i.text || `${fmt(i.value)}${c.unit || ''}`);
  const valueW = Math.max(...texts.map(t => textWidth(t, fs))) + 12;
  const plotW = W - labelW - valueW;
  const max = Math.max(...items.map(i => i.value), 0);
  const min = Math.min(...items.map(i => i.value), 0); // 음수가 있으면 0 기준선 왼쪽으로 그림
  const scale = plotW / ((max - min) || 1);
  const zeroX = labelW + (-min) * scale;
  const H = top + items.length * row + 4;
  const anyHi = items.some(i => i.hi);
  const id = `ch${idx}`;
  const rows = items.map((it, k) => {
    const y = top + k * row;
    const neg = it.value < 0;
    const w = Math.max(2, Math.abs(it.value) * scale);
    const cy = y + row / 2;
    const hi = anyHi ? it.hi : k === items.length - 1;
    const r = Math.min(4, w / 2);
    // 값 쪽 끝만 둥글게(기준선 쪽은 각지게)
    const d = neg
      ? `M${zeroX},${cy - bar / 2}h-${w - r}a${r},${r} 0 0 0 -${r},${r}v${bar - 2 * r}a${r},${r} 0 0 0 ${r},${r}h${w - r}z`
      : `M${zeroX},${cy - bar / 2}h${w - r}a${r},${r} 0 0 1 ${r},${r}v${bar - 2 * r}a${r},${r} 0 0 1 -${r},${r}h-${w - r}z`;
    const tx = neg ? zeroX + 8 : zeroX + w + 8;
    return `<g class="row"><title>${esc(it.label)}: ${esc(texts[k])}</title><rect x="0" y="${y}" width="${W}" height="${row}" fill="transparent"/><text x="${labelW - 10}" y="${cy}" text-anchor="end" dominant-baseline="central" class="cl">${esc(it.label)}</text><path d="${d}" class="${hi ? 'bh' : 'bn'}"/><text x="${tx}" y="${cy}" dominant-baseline="central" class="${hi ? 'cvh' : 'cv'}">${esc(texts[k])}</text></g>`;
  }).join('');
  const table = `<table><thead><tr><th>항목</th><th>값</th></tr></thead><tbody>${items.map((it, k) => `<tr><td>${esc(it.label)}</td><td>${esc(texts[k])}</td></tr>`).join('')}</tbody></table>`;
  return `<figure class="chart" aria-labelledby="${id}t">
<figcaption id="${id}t"><b>${esc(c.title)}</b>${c.unit ? `<span>단위: ${esc(c.unit)}</span>` : ''}</figcaption>
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.title)}: ${items.map((it, k) => `${esc(it.label)} ${esc(texts[k])}`).join(', ')}"><line x1="${zeroX}" y1="${top - 4}" x2="${zeroX}" y2="${H - 2}" class="ax"/>${rows}</svg>
<div class="cfoot">${c.source ? `<span>자료: ${esc(c.source)}</span>` : ''}${c.note ? `<span>${esc(c.note)}</span>` : ''}</div>
<details class="ctab"><summary>표로 보기</summary>${table}</details>
</figure>`;
}

export const renderCharts = a => (a.charts || []).map((c, i) => barChart(c, `${a.id}-${i}`)).join('');
