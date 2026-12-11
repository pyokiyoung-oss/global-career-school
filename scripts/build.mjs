// 정적 사이트 생성기: content/articles/*.json + data/*.json → public/
// 실행: node scripts/build.mjs   (Vercel이 배포할 때 npm run build로 자동 실행)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE, SECTIONS, HOME_BLOCKS, YOUTH, PUB } from '../site/config.mjs';
import { findLocalImage } from './lib/images.mjs';
import { renderCharts } from './lib/chart.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public');
const readJson = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

// ---------- 데이터 ----------
function loadArticles(dir = path.join(ROOT, 'content/articles')) {
  const all = fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => {
    const a = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (!a.id) a.id = f.replace(/\.json$/, '');
    // images/기사ID.jpg 또는 images/기사ID-ai.jpg 를 올리면 자동 연결
    if (!a.img) {
      const loc = findLocalImage(path.join(ROOT, 'images'), a.id);
      if (loc) a.img = { src: '/images/' + path.basename(loc.file), ai: loc.ai, credit: loc.ai ? '' : `${SITE.name}` };
    }
    return a;
  });
  // 숫자 대조에 걸린 기사(hold)는 게재하지 않음
  return all.filter(a => !a.hold).sort((x, y) => y.d.localeCompare(x.d));
}
const A = loadArticles();
// 숏폼 브리핑: content/shorts/*.json (최신 편이 맨 앞). 영상 파일은 media/shorts/, 유튜브에 올린 뒤 "youtube" 칸에 영상 ID를 넣으면 유튜브 플레이어로 바뀜
function loadShorts(dir = path.join(ROOT, 'content/shorts')) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))
    .filter(v => !v.hold).sort((x, y) => y.d.localeCompare(x.d));
}
const V = loadShorts();
const STATS = readJson('data/stats.json');
const DUE = readJson('data/deadlines.json');

const sec = id => SECTIONS.find(s => s.id === id) || SECTIONS[0];
const of = id => A.filter(a => a.sec === id);

// ---------- 유틸 ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = d => d.slice(0, 10).replace(/-/g, '.');
const iso = d => d.replace(' ', 'T') + ':00+09:00';
const srcList = a => Array.isArray(a.src?.[0]) ? a.src : [a.src];
const artUrl = a => `/article/${a.id}/`;
const secUrl = id => `/section/${id}/`;
const shortUrl = v => `/shorts/${v.id}/`;
const dur = n => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
const kstNow = () => new Date(Date.now() + 9 * 3600e3);
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const todayLabel = () => { const d = kstNow(); return `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${WEEK[d.getUTCDay()]}요일`; };

// 마감일까지 남은 날 (예: D-3). 지난 항목은 목록에서 빠짐
function dueList() {
  const t = kstNow(); const today = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
  return DUE.map(x => {
    const [y, m, d] = x.date.split('-').map(Number);
    const n = Math.round((Date.UTC(y, m - 1, d) - today) / 864e5);
    return { ...x, n, dd: n === 0 ? 'D-day' : `D-${n}`, md: `${m}.${d}` };
  }).filter(x => x.n >= 0).sort((a, b) => a.n - b.n);
}

const spark = '<svg class="sp" viewBox="0 0 100 100" aria-hidden="true"><g fill="#ff6a4a"><circle cx="70" cy="30" r="5"/><circle cx="52" cy="18" r="2.6"/><circle cx="84" cy="50" r="3"/><circle cx="88" cy="16" r="2"/><circle cx="60" cy="46" r="1.8"/></g><g stroke="#ff6a4a" stroke-width="2" stroke-linecap="round"><path d="M70 14v6M70 40v6M54 30h6M80 30h6"/></g></svg>';
const photo = (a, sm) => `<div class="thumb ph${sm ? ' sm' : ''}${a.img.poster ? ' top' : ''}"><img src="${esc(a.img.src)}" alt="${esc(a.img.alt || a.t)}" loading="lazy" decoding="async">${a.img.ai ? '<span class="aitag">AI 생성 이미지</span>' : ''}</div>`;
const thumb = (a, sm) => a.img ? photo(a, sm) : `<div class="thumb${sm ? ' sm' : ''}">${spark}<span class="k">[${esc(a.k)}]</span><span class="t">${esc(a.t)}</span><span class="b"><span>${SITE.name}</span><span>${esc(sec(a.sec).desk)} · ${day(a.d)}</span></span></div>`;
const mt = a => `<span class="meta">${esc(sec(a.sec).desk)} · <span class="d">${day(a.d)}</span></span>`;
const ttl = a => `<span class="tag">[${esc(a.k)}]</span> ${esc(a.t)}${a.sample ? ' <span class="closed">예시</span>' : ''}${a.closed ? '<span class="closed">마감</span>' : ''}`;
const li = a => `<li><a href="${artUrl(a)}"><span class="hl">${ttl(a)}</span></a>${mt(a)}</li>`;
const dueBox = (n = 4) => { const L = dueList().slice(0, n); return `<div class="due"><h2>다가오는 마감</h2><ul class="list">${L.map(d => `<li><span class="dd">${d.dd}</span><span>${d.url ? `<a href="${esc(d.url)}">${esc(d.title)}</a>` : esc(d.title)} <span class="meta d">${d.md}</span></span></li>`).join('') || '<li><span></span><span class="meta">이번 주 마감 일정이 없습니다.</span></li>'}</ul></div>`; };

// 청소년보호책임자 칸이 비어 있으면 눈에 띄는 [미정] 표시
const yv = (v, label) => v ? esc(v) : `<mark class="todo">[${label} 미정]</mark>`;
const rv = v => v ? esc(v) : '<mark class="todo">[등록 후 기재]</mark>';
const people = () => PUB.publisher === PUB.editor ? `발행인·편집인 ${esc(PUB.publisher)}` : `발행인 ${esc(PUB.publisher)} · 편집인 ${esc(PUB.editor)}`;
const pubLine = () => `${esc(PUB.title)} · 발행소 ${esc(PUB.company)} · ${esc(PUB.address)} · ${people()} · 청소년보호책임자 ${yv(YOUTH.name, '성명')} · 등록번호 ${rv(PUB.regNo)} · 등록일 ${rv(PUB.regDate)}`;

const LOGO = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4c2 9 11 12 11 23a11 11 0 0 1-22 0c0-6 4-9 5-14 2 4 4 5 6 6-1-6-2-10 0-15z" fill="var(--fl)"/><path d="M24 26c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 3-5 5-10z" fill="var(--bg)"/><g stroke="var(--fl)" stroke-width="2.4" stroke-linecap="round"><path d="M40 10l4-4M42 20h5M6 14L2 10"/></g></svg>';

// ---------- 공통 레이아웃 ----------
function layout({ title, desc, canonical, cur, body, ld = [], og = {} }) {
  const full = title ? `${title} | ${SITE.name}` : `${SITE.name} | 취업·고용 정책 전문 뉴스`;
  const url = SITE.url + canonical;
  const orgLd = { '@context': 'https://schema.org', '@type': 'NewsMediaOrganization', name: SITE.name, alternateName: SITE.nameEn, url: SITE.url + '/', publishingPrinciples: SITE.url + '/about/' };
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(full)}</title>
<meta name="description" content="${esc(desc || SITE.description)}">
<link rel="canonical" href="${esc(url)}">
<meta name="robots" content="max-image-preview:large">
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta property="og:type" content="${og.type || 'website'}">
<meta property="og:title" content="${esc(title || SITE.name)}">
<meta property="og:description" content="${esc(desc || SITE.description)}">
<meta property="og:url" content="${esc(url)}">
${og.extra || ''}<link rel="alternate" type="application/rss+xml" title="${esc(SITE.name)}" href="/rss.xml">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@500;700;900&family=Noto+Sans+KR:wght@400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/style.css">
<script type="application/ld+json">${JSON.stringify([orgLd, ...ld]).replace(/</g, '\\u003c')}</script>
</head>
<body>
<a class="skip" href="#view">본문 바로가기</a>
${SITE.betaNotice ? `<div class="proto"><div class="wrap"><b>베타</b><span>${esc(SITE.betaNotice.replace(/^베타 운영 중 · /, ''))}</span><a href="/about/">편집원칙</a></div></div>` : ''}
<div class="wrap">
  <div class="top"><span>${todayLabel()}</span><span>취업·고용 정책 전문 뉴스</span></div>
  <div class="mast">
    <a class="logo" href="/" aria-label="${esc(SITE.name)} 홈">${LOGO}<span class="nm">잡플레어<span>뉴스</span></span></a>
    <p>${esc(SITE.tagline)}</p>
  </div>
</div>
<nav class="nav" aria-label="섹션"><div class="wrap"><a href="/"${cur === 'home' ? ' class="on"' : ''}>홈</a>${SECTIONS.map(s => `<a href="${secUrl(s.id)}"${cur === s.id ? ' class="on"' : ''}>${esc(s.name)}</a>`).join('')}<a href="/shorts/"${cur === 'shorts' ? ' class="on"' : ''}>숏폼</a></div></nav>
<main class="wrap" id="view">
${body}
</main>
<footer><div class="wrap g">
  <div><b>${esc(PUB.title)}</b>${pubLine()}<br>자동 수집 기사는 공공기관 보도자료·공고 원문을 근거로 작성하고 편집부 검수 후 게재합니다.<br>청소년보호책임자 연락처: ${yv(YOUTH.phone, '전화')} · ${yv(YOUTH.email, '이메일')} · <a class="in" href="/youth-policy/">청소년보호정책</a><br>ⓒ ${esc(PUB.company)}. 기사에 인용한 공공저작물의 권리는 각 기관에 있습니다.</div>
  <div><b>섹션</b>${SECTIONS.map(s => `<a href="${secUrl(s.id)}">${esc(s.name)}</a>`).join('')}</div>
  <div><b>안내</b><a href="/shorts/">숏폼 브리핑</a><a href="/about/">소개·편집원칙</a><a href="/about/#ai">AI 활용 원칙</a><a href="/about/#correction">정정 원칙</a><a href="/youth-policy/"><b class="in">청소년보호정책</b></a><a href="/rss.xml">RSS</a><a href="/sitemap.xml">사이트맵</a></div>
</div></footer>
</body>
</html>
`;
}

// ---------- 페이지 ----------
function blk(id) {
  const s = sec(id), L = of(id); if (!L.length) return '';
  const [h, ...r] = L;
  return `<section class="blk"><h2>${esc(s.name)}<a href="${secUrl(id)}">더 보기 ›</a></h2><div class="top1"><a href="${artUrl(h)}">${thumb(h, 1)}</a><div><a href="${artUrl(h)}"><span class="hl">${ttl(h)}</span></a><p>${esc(h.l)}</p>${mt(h)}</div></div><ul class="list">${r.slice(0, 4).map(li).join('')}</ul></section>`;
}

function heroThumb(h) {
  if (!h.hero || h.img) return thumb(h);
  return `<div class="thumb">${spark}<span class="k">[${esc(h.hero.k || h.k)}]</span><span><span class="hv">${esc(h.hero.big).replace('→', '<i>→</i>')}</span><span class="hs">${esc(h.hero.sub || '')}</span></span><span class="b"><span>${SITE.name}</span><span>${esc(sec(h.sec).desk)} · ${day(h.d)}</span></span></div>`;
}

// ---------- 숏폼 브리핑 ----------
function player(v) {
  if (v.youtube) return `<div class="vplay"><iframe src="https://www.youtube-nocookie.com/embed/${esc(v.youtube)}?rel=0" title="${esc(v.t)}" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`;
  return `<div class="vplay"><video controls playsinline preload="metadata" poster="${esc(v.poster)}"><source src="${esc(v.video)}" type="video/mp4">브라우저가 영상 재생을 지원하지 않습니다.</video></div>`;
}
const vmeta = v => `<span class="meta">숏폼 브리핑 제${v.no}호 · <span class="d">${day(v.d)}</span> · ${dur(v.dur)}</span>`;
const sponsorLine = v => v.sponsor ? `<p class="vsp">이 영상은 ${esc(v.sponsor)}이 후원합니다.</p>` : '';
function shortsBlock() {
  if (!V.length) return '';
  const [v, ...past] = V;
  return `<section class="vblk"><h2>숏폼 브리핑<a href="/shorts/">지난 편 보기 ›</a></h2><div class="vlatest">${player(v)}<div><span class="tag">[${esc(v.k)}]</span><a href="${shortUrl(v)}"><h3 class="hl">${esc(v.t)}</h3></a><p>${esc(v.l)}</p>${vmeta(v)}${sponsorLine(v)}${past.length ? `<ul class="list">${past.slice(0, 3).map(p => `<li><a href="${shortUrl(p)}"><span class="hl">제${p.no}호 ${esc(p.t)}</span></a><span class="meta d">${day(p.d)}</span></li>`).join('')}</ul>` : ''}<p class="meta">매주 화·금 1분 안에 고용 동향과 정책을 정리합니다.</p></div></div></section>`;
}
const vcard = v => `<li><a href="${shortUrl(v)}"><div class="vthumb"><img src="${esc(v.poster)}" alt="" loading="lazy" decoding="async"><span class="vdur">${dur(v.dur)}</span></div><span class="tag">[${esc(v.k)}]</span> <span class="hl">${esc(v.t)}</span></a>${vmeta(v)}</li>`;
function videoLd(v) {
  return { '@context': 'https://schema.org', '@type': 'VideoObject', name: v.t, description: v.l, thumbnailUrl: [SITE.url + v.poster], uploadDate: iso(v.d), duration: `PT${v.dur}S`,
    ...(v.youtube ? { embedUrl: `https://www.youtube.com/embed/${v.youtube}` } : { contentUrl: SITE.url + v.video }),
    publisher: { '@type': 'NewsMediaOrganization', name: SITE.name, url: SITE.url + '/' } };
}
function shortsList() {
  const body = `<div class="crumb"><a href="/">홈</a> › 숏폼 브리핑</div><div class="sechead"><h1>숏폼 브리핑</h1><p>매주 화요일과 금요일, 고용 동향과 정책 기사를 1분 안에 정리한 세로 영상입니다. 지난 편을 모두 다시 볼 수 있습니다.</p><div class="by meta">담당: 노동시장팀 · 영상 ${V.length}편</div></div>
 <ul class="vgrid">${V.map(vcard).join('') || '<li><p class="empty">아직 영상이 없습니다.</p></li>'}</ul>`;
  return layout({ title: '숏폼 브리핑', desc: '고용 동향과 정책 기사를 1분 안에 정리한 잡플레어 뉴스 숏폼 영상 모음', canonical: '/shorts/', cur: 'shorts', body,
    ld: [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: '숏폼 브리핑', url: SITE.url + '/shorts/' }] });
}
function shortPage(v) {
  const i = V.indexOf(v), prev = V[i + 1], next = V[i - 1];
  const srcs = srcList(v);
  const body = `<div class="crumb"><a href="/">홈</a> › <a href="/shorts/">숏폼 브리핑</a></div>
 <div class="vpage">${player(v)}<div><span class="tag">[${esc(v.k)}]</span><h1>${esc(v.t)}</h1><p class="l">${esc(v.l)}</p>${vmeta(v)}
 ${v.script?.length ? `<h3>영상 대본</h3><ol class="vscript">${v.script.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
 <div class="src"><b>자료</b> ${srcs.map(x => x[1] ? `<a href="${esc(x[1])}" target="_blank" rel="noopener">${esc(x[0])}</a>` : esc(x[0])).join('<br>')}</div>
 ${sponsorLine(v)}${v.aiVoice ? '<p class="ai">이 영상의 음성은 AI 합성 음성입니다. 수치는 원문 자료와 대조해 편집부가 검수했습니다.</p>' : ''}
 <div class="vnav">${prev ? `<a href="${shortUrl(prev)}">‹ 이전 편: 제${prev.no}호</a>` : '<span></span>'}<a href="/shorts/">전체 목록</a>${next ? `<a href="${shortUrl(next)}">다음 편: 제${next.no}호 ›</a>` : '<span></span>'}</div></div></div>`;
  return layout({ title: `${v.t} (숏폼 브리핑 제${v.no}호)`, desc: v.l, canonical: shortUrl(v), cur: 'shorts', body, ld: [videoLd(v)],
    og: { type: 'video.other', extra: `<meta property="og:image" content="${esc(SITE.url + v.poster)}">\n` } });
}

function home() {
  const news = A.filter(a => !a.pr);
  // pin은 기본 24시간만 머리기사로 고정(pin: "YYYY-MM-DD HH:mm"이면 그 시각까지). 지나면 최신 기사가 머리기사
  const pinActive = a => {
    if (!a.pin) return false;
    const until = typeof a.pin === 'string' ? new Date(a.pin.replace(' ', 'T') + ':00+09:00') : new Date(new Date(a.d.replace(' ', 'T') + ':00+09:00').getTime() + 24 * 3600e3);
    return Date.now() < until.getTime();
  };
  const h = news.find(pinActive) || news.find(a => !a.sample) || news[0];
  const latest = news.filter(a => a !== h && !a.sample).slice(0, 6);
  const body = `<h1 class="skip">${esc(SITE.name)}</h1><div class="front"><div class="lead"><a href="${artUrl(h)}" class="hero">${heroThumb(h)}</a><a href="${artUrl(h)}"><h2 class="hl" style="font-size:clamp(28px,3.4vw,42px);line-height:1.18;margin:16px 0 10px">${esc(h.t)}</h2></a><p class="l">${esc(h.l)}</p>${mt(h)}</div>
 <div class="side"><h2>최신 기사</h2><ul class="list">${latest.map(li).join('')}</ul>${dueBox(4)}</div></div>
 <div class="stats-h"><b>고용 지표 · ${esc(STATS.period)}</b><a class="meta" href="${esc(STATS.link)}">${esc(STATS.linkLabel)} ›</a></div>
 <div class="stats">${STATS.items.map(s => `<a href="${esc(STATS.link)}"><div class="s">${esc(s.label)}</div><div class="v">${esc(s.value)}</div><div class="c ${s.good ? 'up' : 'down'}">${esc(s.change)}</div><div class="s">${esc(s.note)}</div></a>`).join('')}</div>
 ${shortsBlock()}
 <div class="blks">${HOME_BLOCKS.map(blk).join('')}</div>
 ${of('news').length ? `<div class="band-co"><div class="lab">잡플레어 소식<small>발행사 소식</small></div><ul>${of('news').slice(0, 4).map(a => `<li><a href="${artUrl(a)}"><span class="hl">${esc(a.t)}</span></a><br>${mt(a)}</li>`).join('')}</ul></div>` : ''}`;
  return layout({ canonical: '/', cur: 'home', body });
}

function list(id) {
  const s = sec(id), L = of(id);
  const body = `<div class="crumb"><a href="/">홈</a> › ${esc(s.name)}</div><div class="sechead"><h1>${esc(s.name)}</h1><p>${esc(s.intro)}</p><div class="by meta">담당: ${esc(s.desk)} · 기사 ${L.length}건</div></div>
 ${id === 'news' ? '<div class="pr" style="margin-top:14px">이 섹션의 글은 발행사 잡플레어의 소식으로, 보도 기사와 구분해 표기합니다.</div>' : ''}
 <ul class="rows">${L.map(a => `<li><div><a href="${artUrl(a)}"><span class="hl">${ttl(a)}</span></a><p>${esc(a.l)}</p>${mt(a)}</div><a href="${artUrl(a)}" aria-hidden="true" tabindex="-1">${thumb(a, 1)}</a></li>`).join('') || '<li><p class="empty">아직 기사가 없습니다. 공고와 보도자료가 나오는 대로 채워집니다.</p></li>'}</ul>`;
  const ld = [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: s.name, url: SITE.url + secUrl(id) }];
  return layout({ title: s.name, desc: s.intro, canonical: secUrl(id), cur: id, body, ld });
}

function newsLd(a) {
  const s = sec(a.sec);
  return [{
    '@context': 'https://schema.org', '@type': 'NewsArticle', headline: a.t, description: a.l,
    datePublished: iso(a.d), dateModified: iso(a.up || a.d),
    author: { '@type': 'Organization', name: `${SITE.name} ${s.desk}` },
    publisher: { '@type': 'NewsMediaOrganization', name: SITE.name, url: SITE.url + '/' },
    image: a.img ? [SITE.url + a.img.src] : undefined,
    articleSection: s.name, mainEntityOfPage: SITE.url + artUrl(a), isBasedOn: srcList(a).map(x => x[1]).find(u => u?.startsWith('http')),
  }, {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: '홈', item: SITE.url + '/' },
      { '@type': 'ListItem', position: 2, name: s.name, item: SITE.url + secUrl(s.id) },
      { '@type': 'ListItem', position: 3, name: a.t },
    ],
  }];
}

function figure(a) {
  if (!a.img) return '';
  const cap = [a.img.caption, a.img.ai ? 'AI 생성 이미지 · 실제 장면이 아닌 기사 내용을 표현한 그림입니다' : a.img.credit ? `사진: ${a.img.credit}` : ''].filter(Boolean).map(esc).join(' · ');
  return `<figure class="fig${a.img.poster ? ' poster' : ''}"><img src="${esc(a.img.src)}" alt="${esc(a.img.alt || a.img.caption || a.t)}" decoding="async">${a.img.ai ? '<span class="aitag">AI 생성 이미지</span>' : ''}${cap ? `<figcaption>${cap}</figcaption>` : ''}</figure>`;
}

const slot = () => `<div class="slot"><div><small>잡플레어 서비스 안내</small><b>내 상황에 맞는 지원사업, 1:1로 찾아 드립니다</b></div><a class="btn" href="${secUrl('news')}">알아보기</a></div>`;

function aiNote(a) {
  if (a.pr) return '';
  if (a.auto && a.ai) return '<p class="ai">이 기사는 공공기관 원문을 바탕으로 AI를 활용해 초안을 작성했고, 본문 숫자를 원문과 자동 대조한 뒤 편집부가 검수해 게재했습니다. 오류 제보는 <a href="/about/#correction" style="text-decoration:underline">정정 원칙</a>을 따릅니다.</p>';
  if (a.auto) return '<p class="ai">이 기사는 공공기관 보도자료 원문을 발췌·정리해 편집부 검수 후 게재했습니다. 오류 제보는 <a href="/about/#correction" style="text-decoration:underline">정정 원칙</a>을 따릅니다.</p>';
  return '<p class="ai">이 기사는 공공기관 원문을 바탕으로 작성했고, 잡플레어 뉴스 편집부가 사실 확인 후 게재했습니다. 오류 제보는 <a href="/about/#correction" style="text-decoration:underline">정정 원칙</a>을 따릅니다.</p>';
}

function art(a) {
  const s = sec(a.sec);
  const rel = A.filter(x => x !== a && !x.pr).sort((x, y) => (y.sec === a.sec) - (x.sec === a.sec)).slice(0, 4);
  const srcs = srcList(a);
  const body = `<div class="art"><article><div class="crumb"><a href="/">홈</a> › <a href="${secUrl(s.id)}">${esc(s.name)}</a></div>
 <header>${a.pr ? '<div class="pr">발행사 소식 · 이 글은 보도 기사가 아닌 잡플레어의 공지입니다.</div>' : ''}${a.sample ? '<div class="pr">화면 구성을 보여 주는 예시 기사입니다. 실제 공고·수치가 아닌 부분이 있습니다.</div>' : ''}<span class="tag">[${esc(a.k)}]</span>${a.closed ? '<span class="closed">마감</span>' : ''}<h1>${esc(a.t)}</h1><p class="l">${esc(a.l)}</p>
 <div class="byl"><span><b>${SITE.name} ${esc(s.desk)}</b></span><span>입력 <span class="d">${esc(a.d)}</span></span>${a.up ? `<span>수정 <span class="d">${esc(a.up)}</span></span>` : ''}</div></header>
 ${figure(a)}
 <div class="body">${a.f?.length ? `<table class="facts">${a.f.map(r => `<tr><th>${esc(r[0])}</th><td>${esc(r[1])}</td></tr>`).join('')}</table>` : ''}
 ${renderCharts(a)}
 ${(a.b || []).map((p, i) => `<p>${esc(p)}</p>${i === 0 && a.b.length > 1 && !a.pr ? slot() : ''}`).join('')}
 ${a.tip ? `<h3>잡플레어의 해설</h3><p>${esc(a.tip)}</p>` : ''}
 <div class="src"><b>원문</b> ${srcs.map(x => x[1]?.startsWith('http') ? `<a href="${esc(x[1])}" target="_blank" rel="noopener">${esc(x[0])}</a>` : x[1] ? `<a href="${esc(x[1])}">${esc(x[0])}</a>` : esc(x[0])).join('<br>')}</div>
 ${a.upNote ? `<p class="upd">수정 내역: ${esc(a.upNote)}</p>` : ''}
 ${aiNote(a)}
 ${(a.b || []).length < 2 && !a.pr ? slot() : ''}</div>
 <section class="rel"><h2>관련 기사</h2><div class="relg">${rel.map(r => `<a href="${artUrl(r)}"><span class="hl">${ttl(r)}</span>${mt(r)}</a>`).join('')}</div></section>
 </article>
 <aside class="rail"><div class="side"><h2>최신 기사</h2><ul class="list">${A.filter(x => x !== a && !x.pr && !x.sample).slice(0, 5).map(li).join('')}</ul></div>${dueBox(3)}</aside></div>`;
  const ogImg = a.img ? `<meta property="og:image" content="${esc(SITE.url + a.img.src)}">\n` : '';
  const og = { type: 'article', extra: ogImg + `<meta property="article:published_time" content="${iso(a.d)}">\n<meta property="article:modified_time" content="${iso(a.up || a.d)}">\n<meta property="article:section" content="${esc(s.name)}">\n` };
  return layout({ title: a.t, desc: a.l, canonical: artUrl(a), cur: s.id, body, ld: newsLd(a), og });
}

function about() {
  const body = `<div class="crumb"><a href="/">홈</a> › 소개·편집원칙</div><div class="sechead"><h1>소개·편집원칙</h1><p>${esc(SITE.name)}는 직업훈련, 고용노동 정책, 청년·중장년 취업 정책의 흐름을 공공기관 원문을 근거로 매일 정리하는 취업 전문 매체입니다. 발행사 잡플레어의 이름은 불꽃이 튄다는 뜻에서 왔습니다.</p></div>
 <div class="prose"><h2>부서와 담당 섹션</h2><div class="tbl"><table><thead><tr><th>부서</th><th>섹션</th><th>생산 방식</th></tr></thead><tbody>${SECTIONS.map(s => `<tr><td style="white-space:nowrap">${esc(s.desk)}</td><td><a href="${secUrl(s.id)}" style="text-decoration:underline">${esc(s.name)}</a></td><td>${['analysis', 'news'].includes(s.id) ? '편집진 작성' : '자동 수집 + 편집부 검수'}</td></tr>`).join('')}</tbody></table></div>
 <h2>기사는 이렇게 만들어집니다</h2><ol><li>매일 오전·오후 두 차례 고용노동부 보도자료 등 공공기관 원문을 자동으로 수집합니다.</li><li>취업·고용과 관련된 자료만 골라 섹션을 나누고 기사 초안을 만듭니다.</li><li>초안 속 숫자가 원문에 그대로 있는지 자동 대조하고, 맞지 않으면 게재를 보류합니다.</li><li>편집부가 초안과 원문을 비교해 승인한 기사만 사이트에 게재됩니다.</li></ol>
 <h2>취재 원칙</h2><ul><li>고용노동부·국가데이터처 보도자료, 공공데이터포털, 기업마당, 고용24 등 공공 원문만 자동 기사의 소스로 씁니다.</li><li>민간 채용 사이트의 공고를 수집하거나 다른 언론의 기사를 바꿔 쓰지 않습니다.</li><li>모든 기사 하단에 원문 링크를 붙입니다.</li></ul>
 <h2 id="ai">AI 활용 원칙</h2><ul><li>마감일, 인원, 금액, 자격 같은 숫자와 날짜는 원문에 있는 그대로만 씁니다.</li><li>AI는 제목, 요약 리드, 해설 단락 초안만 작성하고, 편집부가 사실을 대조해 승인한 뒤 게재합니다.</li><li>본문 숫자가 원문과 다르면 자동으로 게재가 보류됩니다.</li><li>AI를 활용한 기사에는 하단에 그 사실을 표시합니다.</li></ul>
 <h2 id="correction">정정 원칙</h2><p>사실 오류를 확인하면 기사를 지우지 않고 바로잡은 뒤, 수정 시각과 정정 내용을 기사에 남깁니다. 마감된 공고 기사는 삭제하지 않고 "마감" 표시를 붙여 보존합니다.</p>
 <h2>발행 정보</h2><p>${pubLine()} · 사이트 주소: ${esc(SITE.url.replace(/^https?:\/\//, ''))} (임시)</p></div>`;
  return layout({ title: '소개·편집원칙', desc: `${SITE.name}의 취재 원칙, AI 활용 원칙, 정정 원칙`, canonical: '/about/', cur: 'about', body });
}

function youthPolicy() {
  const co = esc(YOUTH.company);
  const body = `<div class="crumb"><a href="/">홈</a> › 청소년보호정책</div><div class="sechead"><h1>청소년보호정책</h1><p>${co}가 운영하는 ${esc(SITE.name)}(이하 "회사")는 청소년이 유해한 정보로부터 보호받고 건전한 인격체로 성장할 수 있도록 「청소년 보호법」 및 「정보통신망 이용촉진 및 정보보호 등에 관한 법률」에 따라 다음과 같이 청소년보호정책을 시행합니다.</p></div>
 <div class="prose">
 <h2>1. 유해정보에 대한 청소년 접근 제한 및 관리</h2><p>회사는 청소년에게 유해한 음란·폭력·사행성 정보 등이 게재되지 않도록 관리하며, 청소년유해매체물로 판단되는 정보는 게재하지 않거나 청소년의 접근을 제한합니다.</p>
 <h2>2. 유해정보 게재 방지</h2><p>${esc(SITE.name)}는 이용자 게시판과 댓글 기능을 운영하지 않으며, 모든 기사와 콘텐츠는 편집 책임자의 검토를 거쳐 게재합니다. 게재된 콘텐츠 중 청소년에게 유해한 내용이 확인되면 즉시 수정하거나 삭제합니다.</p>
 <h2>3. 광고 관리</h2><p>회사는 청소년에게 유해한 내용의 광고를 게재하지 않으며, 제휴 광고에 대해서도 같은 기준을 적용합니다.</p>
 <h2>4. 내부 교육 및 관리</h2><p>기사 작성 및 편집 담당자에게 청소년 보호 관련 법령과 기준을 안내하여 유해정보가 게재되지 않도록 합니다.</p>
 <h2>5. 신고 및 상담</h2><p>청소년 유해정보를 발견하시거나 피해를 입으신 경우 아래 청소년보호책임자에게 연락해 주시면 신속히 조치하겠습니다.</p>
 <h2 id="officer">6. 청소년보호책임자</h2><div class="tbl"><table><tbody><tr><th>성명</th><td>${yv(YOUTH.name, '성명')}</td></tr><tr><th>직책</th><td>${yv(YOUTH.title, '직책')}</td></tr><tr><th>전화</th><td>${yv(YOUTH.phone, '전화번호')}</td></tr><tr><th>이메일</th><td>${YOUTH.email ? `<a href="mailto:${esc(YOUTH.email)}" style="text-decoration:underline">${esc(YOUTH.email)}</a>` : yv('', '이메일')}</td></tr></tbody></table></div>
 <h2>7. 시행일</h2><p>본 정책은 ${yv(YOUTH.effective, '시행일')}부터 시행합니다.</p></div>`;
  return layout({ title: '청소년보호정책', desc: `${SITE.name} 청소년보호정책과 청소년보호책임자 안내`, canonical: '/youth-policy/', cur: 'youth', body });
}

function notFound() {
  return layout({ title: '페이지를 찾을 수 없습니다', canonical: '/404', cur: '', body: `<div class="sechead"><h1>페이지를 찾을 수 없습니다</h1><p>주소가 바뀌었거나 삭제된 페이지입니다. <a href="/" style="text-decoration:underline">홈으로 가기</a></p></div>` });
}

const xmlEsc = s => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
function rss() {
  const items = A.slice(0, 50).map(a => `<item><title>${xmlEsc(`[${a.k}] ${a.t}`)}</title><link>${SITE.url}${artUrl(a)}</link><guid isPermaLink="true">${SITE.url}${artUrl(a)}</guid><description>${xmlEsc(a.l)}</description><category>${xmlEsc(sec(a.sec).name)}</category><pubDate>${new Date(iso(a.d)).toUTCString()}</pubDate></item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${xmlEsc(SITE.name)}</title><link>${SITE.url}/</link><description>${xmlEsc(SITE.description)}</description><language>ko</language>\n${items}\n</channel></rss>\n`;
}
function sitemap() {
  const u = (loc, mod) => `<url><loc>${SITE.url}${loc}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ''}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[u('/', A[0] && iso(A[0].up || A[0].d)), ...SECTIONS.map(s => u(secUrl(s.id))), u('/about/'), u('/youth-policy/'), ...(V.length ? [u('/shorts/', iso(V[0].d))] : []), ...V.map(v => u(shortUrl(v), iso(v.d))), ...A.map(a => u(artUrl(a), iso(a.up || a.d)))].join('\n')}\n</urlset>\n`;
}

// ---------- 쓰기 ----------
function write(rel, content) {
  const p = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}

fs.rmSync(OUT, { recursive: true, force: true });
write('index.html', home());
for (const s of SECTIONS) write(`section/${s.id}/index.html`, list(s.id));
for (const a of A) write(`article/${a.id}/index.html`, art(a));
write('about/index.html', about());
write('youth-policy/index.html', youthPolicy());
write('shorts/index.html', shortsList());
for (const v of V) write(`shorts/${v.id}/index.html`, shortPage(v));
write('404.html', notFound());
write('rss.xml', rss());
write('sitemap.xml', sitemap());
write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE.url}/sitemap.xml\n`);
fs.copyFileSync(path.join(ROOT, 'site/style.css'), path.join(OUT, 'style.css'));
if (fs.existsSync(path.join(ROOT, 'images'))) fs.cpSync(path.join(ROOT, 'images'), path.join(OUT, 'images'), { recursive: true });
if (fs.existsSync(path.join(ROOT, 'media'))) fs.cpSync(path.join(ROOT, 'media'), path.join(OUT, 'media'), { recursive: true });
write('favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path d="M24 4c2 9 11 12 11 23a11 11 0 0 1-22 0c0-6 4-9 5-14 2 4 4 5 6 6-1-6-2-10 0-15z" fill="#d9381e"/></svg>`);
console.log(`built ${A.length} articles, ${V.length} shorts, ${SECTIONS.length} sections → public/`);
