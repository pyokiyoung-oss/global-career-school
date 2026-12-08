// 메인 고용 지표 띠(data/stats.json)를 KOSIS 최신 월 수치로 갱신합니다.
// 필요: 저장소 Secret KOSIS_API_KEY. 없으면 건너뜁니다.
// 사용: node scripts/stats.mjs [--dry-run] [--fixture 파일.json]
//  - 새 달 자료가 나왔을 때만 stats.json을 바꿉니다(같은 달이면 편집자가 손본 메모를 그대로 둠).
//  - 그래프용 시계열은 data/kosis/employment.json에 씁니다.
//  - 결과는 out/collect-report.md 끝에 덧붙여 검수 PR에 함께 보입니다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kosisUrl, parseKosis, buildStats, buildSeries, TABLE_PAGE } from './lib/kosis.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const FIX = args.includes('--fixture') ? path.resolve(args[args.indexOf('--fixture') + 1]) : null;
const KEY = process.env.KOSIS_API_KEY;
const statsPath = path.join(ROOT, 'data/stats.json');
const seriesPath = path.join(ROOT, 'data/kosis/employment.json');
const lines = ['', '### 고용 지표(KOSIS)'];
const say = s => { lines.push(s); console.log(s); };

async function fetchTable() {
  if (FIX) return fs.readFileSync(FIX, 'utf8');
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(kosisUrl(KEY), { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) {
      // 주소에 인증키가 들어 있으므로 주소는 남기지 않습니다.
      if (i === 2) throw new Error(`KOSIS 접속 실패: ${e.message}`);
      await new Promise(res => setTimeout(res, 3000 * (i + 1)));
    }
  }
}

try {
  if (!KEY && !FIX) {
    say('- KOSIS_API_KEY가 없어 건너뜀 (저장소 Settings > Secrets에 넣으면 자동 갱신)');
  } else {
    const table = parseKosis(await fetchTable());
    const exists = slug => fs.existsSync(path.join(ROOT, 'content/articles', `${slug}.json`));
    const { latest, ...stats } = buildStats(table, { articleExists: exists });
    const old = fs.existsSync(statsPath) ? JSON.parse(fs.readFileSync(statsPath, 'utf8')) : {};
    const summary = stats.items.map(x => `${x.label} ${x.value}(${x.change})`).join(' · ');
    if (old.period === stats.period) {
      say(`- ${stats.period} 자료 그대로 (변경 없음): ${summary}`);
    } else {
      say(`- **${old.period || '없음'} → ${stats.period} 갱신**: ${summary}`);
      say(`- 원표: ${TABLE_PAGE} · 메모 문구는 자동이므로 필요하면 \`data/stats.json\`에서 고치세요.`);
      if (!DRY) fs.writeFileSync(statsPath, JSON.stringify(stats, null, 2) + '\n');
      if (!DRY) {
        const t = path.join(ROOT, 'out/collect-title.txt');
        const title = fs.existsSync(t) ? fs.readFileSync(t, 'utf8').trim() : '';
        fs.mkdirSync(path.dirname(t), { recursive: true });
        fs.writeFileSync(t, title ? `${title}·고용 지표 ${stats.period} 갱신` : `고용 지표 ${stats.period} 갱신`);
      }
    }
    if (!DRY) {
      fs.mkdirSync(path.dirname(seriesPath), { recursive: true });
      fs.writeFileSync(seriesPath, JSON.stringify(buildSeries(table), null, 2) + '\n');
    }
  }
} catch (e) {
  // 지표 갱신이 실패해도 기사 수집 PR은 그대로 올라가게 합니다.
  say(`- 오류: ${e.message} (기존 stats.json 유지)`);
  if (process.env.GITHUB_ACTIONS) console.log(`::warning::${e.message}`);
} finally {
  const rep = path.join(ROOT, 'out/collect-report.md');
  if (!DRY && fs.existsSync(rep)) fs.appendFileSync(rep, lines.join('\n') + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
}
