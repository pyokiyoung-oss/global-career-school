import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseList, parseView } from '../scripts/lib/moel.mjs';
import { classify, excerptDraft, splitRelease } from '../scripts/lib/draft.mjs';
import { verifyNumbers, numbers } from '../scripts/lib/verify.mjs';
import { findPhotos, captionFromName, imagePrompt } from '../scripts/lib/images.mjs';

const fx = n => fs.readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');

test('보도자료 목록을 읽는다', () => {
  const L = parseList(fx('moel-list-1.html'));
  assert.equal(L.length, 2);
  assert.deepEqual(L[1], { seq: '20349', title: '2027년 대학일자리플러스센터 신규·전환 대학 모집', date: '2026-12-03' });
});

test('보도자료 본문을 읽고 문의처를 떼어 낸다', () => {
  const v = parseView(fx('moel-view-20349.html'));
  assert.equal(v.date, '2026-12-03');
  assert.match(v.body, /12월 24일\(목\)까지/);
  assert.doesNotMatch(v.body, /iframe/);
  const { subs, paras } = splitRelease(v.body);
  assert.deepEqual(subs, ['재학생부터 졸업생·지역 청년까지 원스톱 지원']);
  assert.ok(paras.every(p => !/문\s*의/.test(p)));
});

test('취업 관련 자료만 섹션을 붙인다', () => {
  assert.equal(classify('2027년 대학일자리플러스센터 신규·전환 대학 모집'), 'youth');
  assert.equal(classify('(참고) 정부, 정년연장 특위 법안 발의 결정 존중'), 'midlife');
  assert.equal(classify('청년과 함께 클 기업을 찾습니다! 2027년 K-뉴딜 아카데미 참여기업 모집'), 'training');
  assert.equal(classify('노사발전재단, 택배노동자의 따뜻하고 안전한 겨울나기 지원'), null);
  assert.equal(classify('국민 아이디어로 더 안전한 건설현장 만든다'), null);
  assert.equal(classify('「노동감독관 직무집행법」 시행으로, 노동이 존중받고 안전한 일터를 만들어 나가겠습니다.'), null);
  assert.equal(classify('국민취업지원제도, 멈췄던 내일이 다시 출근합니다'), 'support');
  assert.equal(classify('2026년 10월 사업체노동력조사 결과'), 'labor');
  assert.equal(classify('2026년 10월 고용행정 통계로 본 노동시장 동향'), 'labor');
  assert.equal(classify('2026년 10월 고용동향'), 'labor');
});

test('숫자 대조: 원문에 없는 숫자를 잡는다', () => {
  const src = parseView(fx('moel-view-20349.html')).body;
  const good = { d: '2026-12-03 12:00', t: '신규·전환 100개교 내외 모집', l: '12월 24일까지 접수', f: [['접수', '2026.12.3 ~ 12.24(목)'], ['설명회', '12.10(목) 14시']], b: ['신규 20개교 내외, 유형전환 80개교 내외'] };
  assert.deepEqual(verifyNumbers(good, src), { ok: true, missing: [] });
  const bad = { ...good, t: '신규·전환 120개교 모집', b: ['신규 25개교'] };
  assert.deepEqual(verifyNumbers(bad, src).missing.sort(), ['120', '25']);
  assert.ok(numbers('1조 4,639억 원, 10.5만 명').has('4639'));
  assert.ok(!verifyNumbers({ d: '2026-12-03 12:00', t: '지원 인원 10.3만 명', l: '', b: [] }, '10만 명, 3개 사업').ok, '단위가 붙은 소수는 월.일로 보지 않는다');
});

test('발췌 초안은 원문 숫자만 쓴다', () => {
  const v = parseView(fx('moel-view-20349.html'));
  const d = excerptDraft({ title: v.title, body: v.body }, 'youth');
  assert.equal(d.ai, false);
  assert.ok(verifyNumbers({ ...d, d: '2026-12-03 00:00' }, v.title + v.body).ok);
});

test('발췌 리드는 숫자 속 점에서 끊기지 않고 소제목은 본문에서 뺀다', () => {
  const body = '- 이행점검단, 워라밸 +4.5프로젝트 등 점검 -\n고용노동부는 12월 3일 워라밸 +4.5 프로젝트 등 성과공유회를 개최했다. 둘째 문장이다. 셋째 문장이다.\n노사정이 함께 과제 이행 점검\n이어서 우수사례를 공유했다.';
  const d = excerptDraft({ title: '제목', body }, 'policy');
  assert.equal(d.l, '고용노동부는 12월 3일 워라밸 +4.5 프로젝트 등 성과공유회를 개최했다. 둘째 문장이다.');
  assert.deepEqual(d.b, ['이어서 우수사례를 공유했다.']);
});

test('보도자료 첨부에서 사진만 고르고 캡션을 만든다', () => {
  const P = findPhotos(fx('moel-view-20349.html'));
  assert.equal(P.length, 1);
  assert.equal(P[0].url, 'https://www.moel.go.kr/common/downloadFile.do?file_seq=2&bbs_seq=20349&bbs_id=12&file_ext=jpg');
  assert.equal(captionFromName(P[0].name), '대학일자리플러스센터 설명회');
  assert.match(imagePrompt({ t: '제목', l: '요약' }), /글자·숫자·로고·실존 인물/);
});

test('그래프 숫자도 원문과 대조한다', () => {
  const a = { d: '2026-12-03 00:00', t: '', l: '', b: [], charts: [{ title: '', items: [{ label: '2026년', value: 988, text: '988억 원' }, { label: '2027년', value: 4985, text: '4,985억 원' }] }] };
  assert.deepEqual(verifyNumbers(a, '올해 988억 원에서 내년 4,895억 원으로').missing, ['4985']);
});

// ── 다른 발굴처 ──
import { SOURCES, NOISE, parseRss, parseBoard, itemKey } from '../scripts/lib/sources.mjs';
const S = id => SOURCES.find(s => s.id === id);

test('고용노동부 RSS를 읽는다', () => {
  const L = parseRss(fx('src-moel-notice.xml'));
  assert.equal(L.length, 3);
  assert.deepEqual(L[2], { title: '제3기 고용노동부 2030청년자문단 모집공고', url: 'https://www.moel.go.kr/news/notice/noticeView.do?bbs_seq=20261200368', date: '2026-12-07', body: '제3기 고용노동부 2030청년자문단 모집공고' });
  assert.equal(classify(L[2].title), 'youth');
  assert.ok(NOISE.test(L[1].title), '위탁기관 모집 공고는 기사 소재가 아님');
});

test('국가데이터처 RSS의 날짜(YYYYMMDDHHmm)를 읽고 고용 통계만 고른다', () => {
  const L = parseRss(fx('src-mods.xml'));
  assert.deepEqual(L.map(x => x.date), ['2026-12-07', '2026-12-07']);
  assert.equal(classify(L[0].title), null);
  assert.equal(classify(L[1].title), 'labor');
});

test('서울시 일자리 소식은 본문까지 읽어 초안을 만든다', () => {
  const L = parseRss(fx('src-seoul.xml'));
  assert.equal(L[1].date, '2026-12-06');
  assert.match(L[1].body, /6,500여 명/);
  assert.ok(NOISE.test(L[0].title), '기관 직원 채용공고는 제외');
  const d = excerptDraft(L[1], classify(L[1].title));
  assert.equal(d.sec, 'support');
  assert.match(d.l, /^서울시는 2027년 상반기/);
  assert.ok(d.b.length >= 2);
  assert.ok(verifyNumbers({ ...d, d: '2026-12-06 18:00' }, L[1].title + '\n' + L[1].body, { year: '2026' }).ok);
});

test('게시판 표에서 제목·날짜·주소를 읽는다 (한국노동연구원)', () => {
  const L = parseBoard(fx('src-kli.html'), S('kli'));
  assert.equal(L.length, 3);
  assert.equal(L[0].date, '2026-12-05');
  assert.match(L[0].title, /^청년농업인 영농정착/);
  assert.ok(NOISE.test(L[1].title), '기관 기념행사는 제외');
  assert.equal(L[0].url, 'https://www.kli.re.kr/kli/nscvrgView.es?mid=a10305000000&nPage=1&b_list=10&keyYear=&keyField=&keyWord=&nscvrg_data_sn=998');
  assert.equal(itemKey(S('kli'), L[0].url), 'kli:/kli/nscvrgView.es?mid=a10305000000&nscvrg_data_sn=998');
});

test('스크립트 링크는 기관별 규칙으로 주소를 만든다 (한국폴리텍대학)', () => {
  const L = parseBoard(fx('src-kopo.html'), S('kopo'));
  assert.equal(L[1].url, 'https://www.kopo.ac.kr/board.do?menu=115&mode=view&post=773825');
  assert.equal(classify(L[1].title), 'midlife');
  assert.ok(NOISE.test(L[0].title) && NOISE.test(L[2].title));
});

test('목록형 게시판은 제목 칸과 화면에 보이는 날짜를 쓴다 (50플러스)', () => {
  const L = parseBoard(fx('src-50plus.html'), S('50plus'));
  assert.deepEqual(L[1], { title: '중장년 경력인재 지원사업 참여자 모집', url: 'https://www.50plus.or.kr/detail.do?id=75792707', date: '2026-12-04' });
});

test('수집기 전체를 저장된 원문으로 돌려 본다', async () => {
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync(process.execPath, ['scripts/collect.mjs', '--dry-run', '--fixtures', 'tests/fixtures'], { cwd: new URL('..', import.meta.url), env: { ...process.env, LOOKBACK_DAYS: '100000', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '' }, encoding: 'utf8' });
  assert.match(out, /취재 후보 \d+건/);
  assert.match(out, /서울 동행일자리/);
  assert.match(out, /2030청년자문단/);
  assert.doesNotMatch(out, /민간위탁기관/);
});

import { parseKosis, buildStats, buildSeries, streak, kosisUrl } from '../scripts/lib/kosis.mjs';

test('KOSIS 경제활동인구 표로 고용 지표 띠를 만든다(2026년 10월 고용동향과 같은 값)', () => {
  const t = parseKosis(fx('kosis-dt_1da7002s.json'));
  const s = buildStats(t, { articleExists: slug => slug === 'employment-2026-10' });
  assert.equal(s.period, '2026년 10월');
  assert.equal(s.link, '/article/employment-2026-10/');
  assert.deepEqual(s.items.map(x => [x.label, x.value, x.change, x.good]), [
    ['취업자', '2,917.9만', '+13.9만', true],
    ['고용률 15~64세', '70.4%', '+0.3%p', true],
    ['실업률', '2.0%', '-0.2%p', true],
    ['청년 고용률', '42.9%', '-1.7%p', false],
  ]);
  assert.equal(buildStats(t).link, '/section/labor/');
  assert.deepEqual(buildSeries(t).periods, ['2025.10', '2026.10']);
});

test('KOSIS 오류 응답과 빠진 행은 오류로 알린다', () => {
  assert.throws(() => parseKosis('{"err":"20","errMsg":"필수요청변수값이 누락되었습니다."}'), /필수요청변수/);
  const t = parseKosis(fx('kosis-dt_1da7002s.json'));
  delete t['15-29세'];
  assert.throws(() => buildStats(t), /15-29세/);
  assert.match(kosisUrl('K'), /tblId=DT_1DA7002S/);
});

test('전년 동월 대비 연속 하락 개월 수를 센다', () => {
  const s = {};
  for (let y = 2023; y <= 2026; y++) for (let m = 1; m <= 12; m++) s[`${y}${String(m).padStart(2, '0')}`] = 50 - (y - 2023) - (y === 2026 ? 0.5 : 0);
  // 2024·2025·2026 모두 전년보다 낮음 → 2024.01부터 2026.12까지 36개월, 2023은 비교 불가라 '이상'
  assert.deepEqual(streak(s, '202612'), { dir: -1, n: 36, capped: true });
  s['202501'] = 60; // 2025.01은 전년보다 높음 → 2025.02부터 끊김
  assert.deepEqual(streak(s, '202612'), { dir: -1, n: 23, capped: false });
});

import { parseKoreaApi, koreaApiUrl } from '../scripts/lib/sources.mjs';

test('정책브리핑 정책뉴스 API 응답을 읽는다', () => {
  const L = parseKoreaApi(fx('src-korea.xml'));
  assert.equal(L.length, 4);
  assert.deepEqual({ ...L[0], body: undefined }, { title: '2027년 청년 일경험 지원사업 참여기관 모집', url: 'https://www.korea.kr/briefing/pressReleaseView.do?newsId=156700001', date: '2026-12-07', body: undefined, brief: true, minister: '기획재정부', kogl: '1' });
  assert.match(L[0].body, /^- 청년 2만 명에게 일경험 기회 제공 -\n기획재정부는/);
  assert.equal(L[2].brief, false);
  assert.equal(L[2].body, '정책브리핑 기사 본문');
  assert.throws(() => parseKoreaApi('<OpenAPI_ServiceResponse><cmmMsgHeader><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg><returnReasonCode>30</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>'), /30 SERVICE_KEY/);
  const u = new URL(koreaApiUrl('https://apis.data.go.kr/x', 'ab%2Bc%3D%3D', new Date('2026-12-08T03:00:00Z')));
  assert.equal(u.searchParams.get('serviceKey'), 'ab+c==');
  assert.equal(u.searchParams.get('startDate'), '20261206');
  assert.equal(u.searchParams.get('endDate'), '20261208');
});

import { mergePending, stripPending, loadPending } from '../scripts/lib/pending.mjs';
import os from 'node:os';
import nodePath from 'node:path';
test('열린 수집 PR에 이미 올라간 글은 다시 올리지 않고, 저장할 때는 그 기록을 뺀다', () => {
  const state = { moel: { '1': { status: 'drafted' } }, seen: {} };
  const pr = { moel: { '1': { status: 'skipped' }, '2': { status: 'drafted' } }, seen: { 'a:x': { status: 'lead' } } };
  assert.equal(mergePending(state, pr), 2);
  assert.equal(state.moel['1'].status, 'drafted');      // 원래 기록은 그대로
  assert.ok(state.moel['2'] && state.seen['a:x']);       // 열린 PR의 글은 건너뛰게 됨
  stripPending(state);
  assert.deepEqual(Object.keys(state.moel), ['1']);
  assert.deepEqual(state.seen, {});
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'pending-'));
  fs.writeFileSync(nodePath.join(dir, '45.json'), JSON.stringify(pr));
  fs.writeFileSync(nodePath.join(dir, 'bad.json'), '{');
  assert.deepEqual(loadPending(dir).map(p => p.name), ['45']);
  assert.deepEqual(loadPending(nodePath.join(dir, 'none')), []);
});
