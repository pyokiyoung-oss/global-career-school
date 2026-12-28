// 매일 실행되는 수집기
//  1) 고용노동부 보도자료 → 기사 초안(content/articles/moel-번호.json)
//  2) 다른 발굴처(scripts/lib/sources.mjs) → 본문이 있으면 기사 초안, 아니면 "취재 후보"(data/leads.json)
//   node scripts/collect.mjs              수집하고 파일로 저장
//   node scripts/collect.mjs --dry-run    접속·분류만 확인하고 저장하지 않음
//   node scripts/collect.mjs --fixtures tests/fixtures   인터넷 대신 저장된 HTML로 실행(테스트용)
// 환경변수: ANTHROPIC_API_KEY(있으면 AI 초안), MAX_NEW(한 번에 만들 최대 기사 수, 기본 6), LOOKBACK_DAYS(기본 7)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOEL_BASE, moelViewUrl, parseList, parseView } from './lib/moel.mjs';
import { classify, excerptDraft, aiDraft } from './lib/draft.mjs';
import { SECTIONS } from '../site/config.mjs';
import { verifyNumbers } from './lib/verify.mjs';
import { SOURCES, MANUAL, NOISE, parseRss, parseBoard, parseKoreaApi, koreaApiUrl, itemKey } from './lib/sources.mjs';
import { mergePending, loadPending, stripPending } from './lib/pending.mjs';
import { findPhotos, captionFromName, download, aiImage, imagePrompt, findLocalImage } from './lib/images.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const FIX = args.includes('--fixtures') ? path.resolve(args[args.indexOf('--fixtures') + 1]) : null;
const MAX_NEW = Number(process.env.MAX_NEW || 6);
const LOOKBACK = Number(process.env.LOOKBACK_DAYS || 7);
const IMAGES_ONLY = args.includes('--images-only');
const MAX_AI_IMAGES = Number(process.env.MAX_AI_IMAGES || 3);
// AI 이미지를 만들 섹션(발행사 소식은 제외)
const AI_IMAGE_SECTIONS = (process.env.AI_IMAGE_SECTIONS || 'policy,training,youth,midlife,support,labor,analysis').split(',');
let aiMade = 0;
const UA = 'Mozilla/5.0 (compatible; JobFlareNewsBot/0.1; +https://shedu.shop/about/)';

async function get(url, fixtureName) {
  if (FIX) return fs.readFileSync(path.join(FIX, fixtureName), 'utf8');
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ko-KR,ko;q=0.9' }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      // 일부 기관 누리집은 EUC-KR로 내려옵니다
      const buf = Buffer.from(await r.arrayBuffer());
      const head = buf.subarray(0, 3000).toString('latin1');
      const euc = /euc-kr|ks_c_5601/i.test((r.headers.get('content-type') || '') + head);
      return new TextDecoder(euc ? 'euc-kr' : 'utf-8').decode(buf);
    } catch (e) {
      if (i === 2) throw new Error(`${url} 접속 실패: ${e.message}`);
      await new Promise(res => setTimeout(res, 3000 * (i + 1)));
    }
  }
}

const kst = () => new Date(Date.now() + 9 * 3600e3);
const kstStamp = () => kst().toISOString().slice(0, 16).replace('T', ' ');
const statePath = path.join(ROOT, 'data/collected.json');
// --fixtures(테스트)는 저장소의 수집 기록과 무관하게 빈 상태로 돌립니다
const state = !FIX && fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : { moel: {} };
state.seen ||= {};
// 열린 수집 PR에 이미 올라간 글은 건너뜁니다(PENDING_DIR, 워크플로가 채움)
const pending = FIX ? [] : loadPending(process.env.PENDING_DIR || path.join(ROOT, 'out/pending'));
const pendingAdded = pending.reduce((n, p) => n + mergePending(state, p.state), 0);
if (pending.length) console.log(`열린 수집 PR ${pending.length}건(${pending.map(p => '#' + p.name).join(', ')})의 기록 ${pendingAdded}건을 반영해 중복을 건너뜁니다.`);
const leadsPath = path.join(ROOT, 'data/leads.json');
const leads = !FIX && fs.existsSync(leadsPath) ? JSON.parse(fs.readFileSync(leadsPath, 'utf8')) : [];
const MAX_LEADS = Number(process.env.MAX_LEADS || 40);
const report = { added: [], held: [], skipped: [], errors: [], photos: [], noImage: [], leads: [], sources: [] };

async function main() {
  const cutoff = new Date(kst().getTime() - LOOKBACK * 864e5).toISOString().slice(0, 10);
  const items = [];
  for (const page of [1, 2]) {
    const html = await get(`${MOEL_BASE}enewsList.do?pageIndex=${page}`, `moel-list-${page}.html`).catch(e => { if (page === 1) throw e; return ''; });
    items.push(...parseList(html));
  }
  if (!items.length) throw new Error('보도자료 목록을 읽지 못했습니다. 게시판 구조가 바뀌었는지 확인이 필요합니다.');
  console.log(`목록 ${items.length}건 확인 (기준일 ${cutoff} 이후만 처리)`);

  const fresh = items.filter(x => x.date >= cutoff && !state.moel[x.seq] && !fs.existsSync(path.join(ROOT, `content/articles/moel-${x.seq}.json`)));
  let made = 0;
  for (const it of fresh.reverse()) {
    if (made >= MAX_NEW) break;
    let view, raw;
    try { raw = await get(moelViewUrl(it.seq), `moel-view-${it.seq}.html`); view = parseView(raw); }
    catch (e) { report.errors.push(`${it.title}: ${e.message}`); continue; }
    if (!view.body) { report.errors.push(`${it.title}: 본문을 찾지 못함`); continue; }
    const item = { ...it, title: view.title || it.title, body: view.body };
    const sec = classify(item.title);

    let draft = null, how = 'excerpt';
    if (process.env.ANTHROPIC_API_KEY && !DRY) {
      try { draft = await aiDraft(item); how = 'ai'; if (!draft) { mark(it, 'AI 판단: 취업·고용과 관련 적음'); continue; } }
      catch (e) { report.errors.push(`${item.title}: AI 초안 실패, 발췌로 대체 (${e.message})`); }
    }
    if (!draft) {
      if (!sec) { mark(it, '분류 규칙에 맞지 않음(취업·고용 관련 적음)'); continue; }
      if (DRY) { report.added.push({ id: `moel-${it.seq}`, sec, title: item.title, how: 'dry-run' }); await attachImage({ id: `moel-${it.seq}`, t: item.title, sec }, raw); continue; }
      draft = excerptDraft(item, sec);
    }

    const article = {
      id: `moel-${it.seq}`, ...draft, d: `${it.date} ${kstStamp().slice(11)}`,
      src: [`고용노동부 보도자료 「${item.title}」 (${it.date.replace(/-/g, '.')})`, moelViewUrl(it.seq)],
      auto: true, collectedAt: kstStamp(),
    };
    if (it.date !== kstStamp().slice(0, 10)) article.d = `${it.date} 18:00`;
    const check = verifyNumbers(article, item.title + '\n' + item.body, { year: it.date.slice(0, 4) });
    if (!check.ok) { article.hold = true; article.holdReasons = [`원문에 없는 숫자: ${check.missing.join(', ')}`]; }

    await attachImage(article, raw);
    fs.mkdirSync(path.join(ROOT, 'data/sources'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, `data/sources/moel-${it.seq}.txt`), `${item.title}\n${it.date}\n${moelViewUrl(it.seq)}\n\n${item.body}\n`);
    fs.writeFileSync(path.join(ROOT, `content/articles/${article.id}.json`), JSON.stringify(article, null, 2) + '\n');
    state.moel[it.seq] = { date: it.date, status: article.hold ? 'held' : 'drafted', how };
    (article.hold ? report.held : report.added).push({ id: article.id, sec: article.sec, title: article.t, how, why: article.holdReasons?.[0] });
    made++;
  }
}

// 다른 발굴처: 목록을 읽어 관련 글만 고르고, 본문이 있으면 초안, 없으면 취재 후보로
async function collectOthers() {
  const cutoff = new Date(kst().getTime() - LOOKBACK * 864e5).toISOString().slice(0, 10);
  let made = 0, leadCount = 0;
  for (const src of SOURCES) {
    let items;
    if (src.keyEnv && !process.env[src.keyEnv] && !FIX) { report.sources.push({ name: src.name, n: 0, why: `${src.keyEnv} 키가 없어 건너뜀` }); continue; }
    try {
      const url = src.type === 'api' ? koreaApiUrl(src.url, process.env[src.keyEnv] || '') : src.url;
      const raw = await get(url, `src-${src.id}.${src.type === 'board' ? 'html' : 'xml'}`);
      items = src.type === 'rss' ? parseRss(raw) : src.type === 'api' ? parseKoreaApi(raw) : parseBoard(raw, src);
      if (src.skipMinister) items = items.filter(it => !src.skipMinister.test(it.minister || ''));
    } catch (e) {
      if (FIX && e.code === 'ENOENT') continue;
      // 인증키가 든 주소는 보고서에 남기지 않습니다
      const why = src.keyEnv ? e.message.replace(/https?:\/\/\S+/g, src.url) : e.message;
      report.sources.push({ name: src.name, n: 0, why }); continue;
    }
    // API는 정상 응답에 글이 0건일 수 있음(주말·연휴). 게시판·RSS의 0건은 구조 변경을 의심
    if (!items.length) { report.sources.push({ name: src.name, n: 0, ...(src.type === 'api' ? { note: '최근 3일 새 글 없음' } : { why: '목록을 읽지 못함(누리집 구조가 바뀌었는지 확인 필요)' }) }); continue; }
    report.sources.push({ name: src.name, n: items.length });
    for (const it of items) {
      if (!it.date || it.date < cutoff) continue;
      const key = itemKey(src, it.url);
      if (state.seen[key]) continue;
      if (NOISE.test(it.title)) { state.seen[key] = { date: it.date, status: 'noise' }; continue; }
      const sec = classify(it.title) || (src.strict ? null : src.sec || null);
      if (!sec) { state.seen[key] = { date: it.date, status: 'skipped' }; continue; }

      // 정책브리핑: 부처 보도자료(공공누리 1유형)만 초안, 정책브리핑 자체 기사는 취재 후보
      const draftable = src.type !== 'api' || (it.brief && /1/.test(it.kogl || '1'));
      if (src.mode === 'draft' && draftable && it.body && made < MAX_NEW) {
        const draft = excerptDraft(it, sec);
        if (draft.b.length) {
          const id = `${src.id}-${(it.url.match(/(\d+)\/?$/) || it.url.match(/newsId=(\d+)/) || [, Date.now()])[1]}`;
          if (DRY) { report.added.push({ id, sec, title: it.title, how: 'dry-run' }); continue; }
          const credit = it.minister ? `${it.minister}(${src.credit})` : src.credit;
          const article = { id, ...draft, d: `${it.date} 18:00`, src: [`${credit} 「${it.title}」 (${it.date.replace(/-/g, '.')})`, it.url], auto: true, collectedAt: kstStamp() };
          const check = verifyNumbers(article, it.title + '\n' + it.body, { year: it.date.slice(0, 4) });
          if (!check.ok) { article.hold = true; article.holdReasons = [`원문에 없는 숫자: ${check.missing.join(', ')}`]; }
          await attachImage(article, null);
          fs.mkdirSync(path.join(ROOT, 'data/sources'), { recursive: true });
          fs.writeFileSync(path.join(ROOT, `data/sources/${id}.txt`), `${it.title}\n${it.date}\n${it.url}\n\n${it.body}\n`);
          fs.writeFileSync(path.join(ROOT, `content/articles/${id}.json`), JSON.stringify(article, null, 2) + '\n');
          state.seen[key] = { date: it.date, status: article.hold ? 'held' : 'drafted' };
          (article.hold ? report.held : report.added).push({ id, sec, title: article.t, how: 'excerpt', why: article.holdReasons?.[0] });
          made++;
          continue;
        }
      }
      if (leadCount >= MAX_LEADS) break;
      const lead = { key, source: it.minister ? `${src.credit}·${it.minister}` : src.credit, title: it.title, url: it.url, date: it.date, sec, found: kstStamp().slice(0, 10) };
      report.leads.push(lead);
      if (!DRY) { leads.push(lead); state.seen[key] = { date: it.date, status: 'lead' }; }
      leadCount++;
    }
  }
  // 취재 후보는 90일치만 보관
  const keep = new Date(kst().getTime() - 90 * 864e5).toISOString().slice(0, 10);
  if (!DRY && !FIX) fs.writeFileSync(leadsPath, JSON.stringify(leads.filter(l => l.date >= keep).sort((a, b) => b.date.localeCompare(a.date)), null, 2) + '\n');
}

// 사진 붙이기: 보도자료 사진 → (키가 있으면) AI 이미지 → 없으면 PR에 ChatGPT용 프롬프트 안내
async function attachImage(article, raw) {
  if (article.img || findLocalImage(path.join(ROOT, 'images'), article.id)) return;
  const dest = path.join(ROOT, 'images', article.id);
  const found = raw ? findPhotos(raw) : [];
  if (DRY || FIX) { if (found.length) report.photos.push({ id: article.id, title: article.t, how: `점검만: 보도자료 사진 ${found.length}개 발견` }); return; }
  for (const p of found.slice(0, 3)) {
    try {
      const file = await download(p.url, dest, { ua: UA });
      const caption = captionFromName(p.name);
      article.img = { src: '/images/' + path.basename(file), caption, credit: '고용노동부 제공', alt: caption || article.t };
      report.photos.push({ id: article.id, title: article.t, how: '보도자료 사진' });
      return;
    } catch (e) { report.errors.push(`${article.t}: 사진 내려받기 실패 (${e.message})`); }
  }
  if (process.env.OPENAI_API_KEY && !DRY && aiMade < MAX_AI_IMAGES && AI_IMAGE_SECTIONS.includes(article.sec) && !article.pr) {
    try {
      const file = await aiImage(article, dest + '-ai');
      if (file) { aiMade++; article.img = { src: '/images/' + path.basename(file), ai: true, alt: article.t }; report.photos.push({ id: article.id, title: article.t, how: 'AI 생성 이미지' }); return; }
    } catch (e) { report.errors.push(`${article.t}: AI 이미지 실패 (${e.message})`); }
  }
  if (!article.pr) report.noImage.push({ id: article.id, title: article.t, prompt: imagePrompt(article) });
}

// 이미 있는 기사에 사진 채우기 (node scripts/collect.mjs --images-only)
async function backfillImages() {
  const dir = path.join(ROOT, 'content/articles');
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
    const p = path.join(dir, f);
    const a = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (a.img || a.sample || findLocalImage(path.join(ROOT, 'images'), a.id)) continue;
    const seq = a.id.match(/^moel-(\d+)$/)?.[1] || (Array.isArray(a.src?.[0]) ? a.src : [a.src]).map(x => x?.[1]?.match(/news_seq=(\d+)/)?.[1]).find(Boolean);
    let raw = null;
    if (seq) { try { raw = await get(moelViewUrl(seq), `moel-view-${seq}.html`); } catch (e) { report.errors.push(`${a.t}: ${e.message}`); } }
    await attachImage(a, raw);
    if (a.img && !DRY) fs.writeFileSync(p, JSON.stringify(a, null, 2) + '\n');
  }
}

function mark(it, why) { state.moel[it.seq] = { date: it.date, status: 'skipped', why }; report.skipped.push({ title: it.title, why }); }

function summary() {
  const L = [];
  L.push(IMAGES_ONLY ? `## 잡플레어 뉴스 기사 사진 채우기` : `## 잡플레어 뉴스 자동 수집 결과 (${kstStamp()} KST)`);
  L.push(`새 초안 ${report.added.length}건 · 게재 보류 ${report.held.length}건 · 취재 후보 ${report.leads.length}건 · 제외 ${report.skipped.length}건 · 사진 ${report.photos.length}건 · 오류 ${report.errors.length}건`, '');
  if (report.photos.length) { L.push('### 사진을 붙인 기사'); report.photos.forEach(x => L.push(`- ${x.title} — ${x.how} (\`images/\`)`)); L.push(''); }
  if (report.added.length) { L.push('### 새 기사 초안 (병합하면 사이트에 게재)'); report.added.forEach(a => L.push(`- [${a.sec}] ${a.title} — \`content/articles/${a.id}.json\` (${a.how === 'ai' ? 'AI 초안' : a.how === 'dry-run' ? '점검만' : '원문 발췌'})`)); L.push(''); }
  if (report.held.length) { L.push('### 게재 보류 (숫자 대조 불일치, 파일에서 고친 뒤 hold 줄을 지우면 게재)'); report.held.forEach(a => L.push(`- ${a.title} — ${a.why}`)); L.push(''); }
  if (report.skipped.length) { L.push('<details><summary>제외한 보도자료</summary>', ''); report.skipped.forEach(s => L.push(`- ${s.title} (${s.why})`)); L.push('', '</details>', ''); }
  if (report.noImage.length) {
    L.push('### 사진이 없는 기사 (선택)', '사진을 넣고 싶으면 아래 문구를 ChatGPT에 붙여 넣어 그림을 만든 뒤, 이 PR 브랜치의 `images/` 폴더에 `기사ID-ai.jpg` 이름으로 올리세요(직접 찍은 사진은 `기사ID.jpg`). AI 그림에는 사이트에 "AI 생성 이미지"가 자동 표시됩니다.', '');
    report.noImage.forEach(x => L.push(`<details><summary>${x.title} → <code>images/${x.id}-ai.jpg</code></summary>`, '', '```', x.prompt, '```', '</details>'));
    L.push('');
  }
  if (report.leads.length) {
    const SN = Object.fromEntries(SECTIONS.map(x => [x.id, x.name]));
    L.push('### 취재 후보 (본문이 첨부파일에 있거나 공고성 글이라 초안 없이 모음)', '기사로 쓸 글은 Claude에게 링크를 주고 기사화를 요청하세요. 목록은 `data/leads.json`에도 쌓입니다.', '');
    for (const src of [...new Set(report.leads.map(l => l.source))]) {
      L.push(`**${src}**`);
      report.leads.filter(l => l.source === src).forEach(l => L.push(`- ${l.date} [${SN[l.sec] || l.sec}] [${l.title}](${l.url})`));
      L.push('');
    }
  }
  if (report.sources.length) {
    L.push('<details><summary>발굴처별 수집 현황</summary>', '');
    report.sources.forEach(x => L.push(`- ${x.name}: ${x.why ? `실패 (${x.why})` : x.note || `목록 ${x.n}건 확인`}`));
    L.push('', '자동 수집하지 않는 1순위 발굴처:', '');
    MANUAL.forEach(([n, w]) => L.push(`- ${n}: ${w}`));
    L.push('', '</details>', '');
  }
  if (report.errors.length) { L.push('### 오류'); report.errors.forEach(e => L.push(`- ${e}`)); L.push(''); }
  L.push('검수 방법: 각 기사 파일과 `data/sources/`의 원문을 비교하고, 미리보기 사이트에서 화면을 확인한 뒤 병합하세요.');
  return L.join('\n');
}

try {
  if (IMAGES_ONLY) await backfillImages(); else {
    await main().catch(e => { report.errors.push(e.message); process.exitCode = 1; });
    await collectOthers();
  }
} catch (e) {
  report.errors.push(e.message);
  process.exitCode = 1;
} finally {
  if (!DRY && !IMAGES_ONLY && !FIX) fs.writeFileSync(statePath, JSON.stringify(stripPending(state), null, 2) + '\n');
  const md = summary();
  console.log(md);
  fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'out/collect-report.md'), md + '\n');
  fs.writeFileSync(path.join(ROOT, 'out/collect-count.txt'), String(report.added.length + report.held.length));
  fs.writeFileSync(path.join(ROOT, 'out/collect-title.txt'), `뉴스 초안 ${report.added.length + report.held.length}건${report.leads.length ? `·취재 후보 ${report.leads.length}건` : ''} 자동 수집`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
}
