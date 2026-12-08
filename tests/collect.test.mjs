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
  assert.equal(classify('2026년 10월 사업체노동력조사 결과'), 'trends');
  assert.equal(classify('2026년 10월 고용행정 통계로 본 노동시장 동향'), 'trends');
  assert.equal(classify('2026년 10월 고용동향'), 'data');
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
