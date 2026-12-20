// 아직 병합되지 않은 수집 PR(bot/news-*)에 이미 올라간 글을 다시 올리지 않도록,
// 그 브랜치들의 data/collected.json을 지금 수집 기록에 합칩니다.
// 워크플로가 열린 수집 PR마다 out/pending/<번호>.json으로 받아 두면 collect.mjs가 읽습니다.
import fs from 'node:fs';
import path from 'node:path';

// state에 없는 항목만 더합니다(이미 있는 기록은 그대로 둡니다). 더한 개수를 돌려줍니다.
export function mergePending(state, other) {
  let n = 0;
  for (const k of ['moel', 'seen']) {
    state[k] ||= {};
    for (const [key, v] of Object.entries(other?.[k] || {})) {
      if (!(key in state[k])) { state[k][key] = { ...v, pendingPr: true }; n++; }
    }
  }
  return n;
}

export function loadPending(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => {
    try { return { name: f.replace(/\.json$/, ''), state: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) }; }
    catch { return null; }
  }).filter(Boolean);
}

// 저장하기 전에 다른 PR에서 빌려 온 기록을 뺍니다. 그 PR이 병합되면 그쪽 기록이 main에 들어가고,
// 병합되지 않고 닫히면 다음 수집 때 다시 후보로 올라옵니다.
export function stripPending(state) {
  for (const k of ['moel', 'seen']) for (const [key, v] of Object.entries(state[k] || {})) if (v?.pendingPr) delete state[k][key];
  return state;
}
