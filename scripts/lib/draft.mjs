// 보도자료 → 기사 초안
//  - ANTHROPIC_API_KEY가 있으면 Claude로 제목·리드·핵심 정리·해설 초안을 씁니다.
//  - 키가 없거나 호출이 실패하면 원문 발췌 방식으로 초안을 만듭니다.
import { SECTIONS } from '../../site/config.mjs';

// 섹션 분류 규칙 (위에서부터 먼저 맞는 것). null이면 취업·고용과 관련이 적어 건너뜀
const RULES = [
  ['trends', /고용행정 통계|노동시장 동향|사업체노동력|노동력조사|인력수요|빈일자리|채용 계획|채용계획|신규채용|채용 규모|고용이슈/],
  ['data', /고용동향|고용률|실업률|취업자 수/],
  ['midlife', /중장년|신중년|고령자|고령사회|정년|전직지원|재취업|50대|60대/],
  ['training', /직업훈련|직업능력|내일배움|훈련과정|국가기술자격|NCS|폴리텍|K-뉴딜 아카데미|능력개발/],
  ['youth', /청년|대학일자리|일경험|청년도전|첫 취업|유스개런티/],
  ['support', /국민취업지원|장려금|지원금|모집|참여기업|공모|구직촉진|고용센터|고용복지/],
  ['policy', /장애인.*고용|고용보험|고용정책|일자리|고용노동부 예산|노동시장|취업|고용 안정|고용안정|육아휴직|최저임금|근로시간|노동시간/],
];
// 제목만으로 판단합니다(본문은 산업안전·노사 자료에도 "일자리" 같은 말이 흔해 오분류가 많음).
// AI 키가 있으면 AI가 관련성을 다시 판단합니다.
export function classify(title) {
  for (const [sec, re] of RULES) if (re.test(title)) return sec;
  return null;
}

const KICKER = { policy: '정책 브리핑', training: '훈련 동향', youth: '청년사업', midlife: '중장년', support: '취업지원사업', trends: '채용 동향', data: '고용동향' };

// 보도자료 머리의 "- 부제 -" 줄과 끝의 "문의:" 줄을 나눠 정리
export function splitRelease(body) {
  const lines = body.split('\n').map(s => s.trim());
  const end = lines.findIndex(l => /^문\s*의\s*:/.test(l));
  const main = (end >= 0 ? lines.slice(0, end) : lines);
  const subs = [], paras = [];
  for (const l of main) {
    if (!l) continue;
    if (!paras.length && /^-\s*.+/.test(l)) subs.push(l.replace(/^-\s*|\s*-$/g, '').trim());
    else if (/^\*/.test(l)) continue; // 각주
    else paras.push(l);
  }
  return { subs, paras };
}

const tidy = p => p.replace(/\((?:장관|차관|원장|이사장|청장|사무총장)[^)]*\)/g, '').replace(/\s{2,}/g, ' ');
// 문장은 '다.'로 끝나는 곳에서만 나눔("+4.5", "12.10." 같은 숫자 속 점에서 끊기지 않게)
const sentences = p => p.split(/(?<=다\.)\s+/).map(s => s.trim()).filter(Boolean);
const isSentence = p => /다\.[”"’)]*$/.test(p);

export function excerptDraft(item, sec) {
  const { subs, paras } = splitRelease(item.body);
  const title = item.title.replace(/^\(참고\)\s*/, '').replace(/\s+/g, ' ').trim();
  const body = paras.filter(isSentence);
  const lead = body.length ? tidy(sentences(body[0]).slice(0, 2).join(' ')) : title;
  return {
    sec, k: KICKER[sec] || '정책 브리핑',
    t: title,
    l: lead,
    f: subs.length ? subs.slice(0, 4).map((s, i) => [`요점 ${i + 1}`, s]) : undefined,
    b: body.slice(1, 5).map(tidy),
    ai: false,
  };
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['relevant', 'sec', 'k', 't', 'l', 'f', 'b', 'tip', 'charts'],
  properties: {
    relevant: { type: 'boolean', description: '직업훈련·고용정책·청년/중장년 취업·취업지원사업·채용·고용지표와 직접 관련 있으면 true. 산업안전, 노사관계 행사, 기관 수상·봉사 소식 등은 false' },
    sec: { type: 'string', enum: SECTIONS.filter(s => !['analysis', 'news'].includes(s.id)).map(s => s.id) },
    k: { type: 'string', description: '대괄호 안에 들어갈 2~7자 꼭지명. 예: 청년사업, 참여기업 모집, 예산' },
    t: { type: 'string', description: '신문 제목. 45자 이내. 핵심 숫자나 마감일이 있으면 넣기' },
    l: { type: 'string', description: '리드 1~2문장. 누가, 무엇을, 언제까지' },
    f: { type: 'array', description: '핵심 정리 표. 3~5행. 일정·대상·규모·신청 방법 위주', items: { type: 'object', additionalProperties: false, required: ['label', 'value'], properties: { label: { type: 'string' }, value: { type: 'string' } } } },
    b: { type: 'array', description: '본문 단락 2~4개. 기사체(~다). 원문 문장을 그대로 베끼지 말고 요약해 다시 쓰기', items: { type: 'string' } },
    tip: { type: 'string', description: '독자가 무엇을 확인·준비하면 좋은지 1~2문장 해설. 원문에 없는 사실이나 숫자는 쓰지 않음' },
    charts: {
      type: 'array', description: '원문에 같은 단위로 비교할 수 있는 숫자가 2~6개 있을 때만 막대그래프 0~2개. 예: 연도별 예산, 전후 비교, 유형별 인원. 없으면 빈 배열. 값은 원문 숫자 그대로(계산·환산 금지)',
      items: { type: 'object', additionalProperties: false, required: ['title', 'unit', 'items'], properties: {
        title: { type: 'string' }, unit: { type: 'string', description: '예: 억 원, 명, %, 점' },
        items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['label', 'value', 'text', 'hi'], properties: {
          label: { type: 'string' }, value: { type: 'number' }, text: { type: 'string', description: '막대 끝에 쓸 표기. 예: 4,895억 원' }, hi: { type: 'boolean', description: '기사 핵심인 막대 하나만 true' } } } } } },
    },
  },
};

const SYSTEM = `당신은 취업·고용 정책 전문 매체 "잡플레어 뉴스"의 기사 초안 작성자입니다. 공공기관 보도자료 한 건을 받아 독자(청년부터 중장년까지 구직자)가 바로 이해할 수 있는 짧은 기사 초안을 씁니다.
규칙:
- 숫자, 금액, 인원, 날짜, 기관명은 원문에 있는 그대로만 씁니다. 원문에 없는 숫자를 계산하거나 추정해 새로 만들지 않습니다(합계, 증가율, 연도 환산 포함).
- 원문에 없는 사실, 전망, 평가를 덧붙이지 않습니다. 해설(tip)도 원문 범위 안에서 독자 행동을 안내합니다.
- 장관·관계자 발언은 따옴표로 길게 옮기지 말고 한 문장 이내로 요약합니다.
- 담당자 이름, 전화번호, 이메일은 쓰지 않습니다. 단, 신청서 제출처로 원문에 명시된 주소는 표에 넣어도 됩니다.
- 문체는 차분한 경제지 기사체입니다.`;

// 반환: 초안 객체, 또는 관련 없음이면 null. 실패하면 throw
export async function aiDraft(item, { model = process.env.CLAUDE_MODEL || 'claude-opus-5-5' } = {}) {
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  const client = new Anthropic();
  const res = await client.beta.messages.create({
    model,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    thinking: { type: 'adaptive' },
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: 'user', content: `<보도자료>\n제목: ${item.title}\n등록일: ${item.date}\n출처: 고용노동부\n\n${item.body}\n</보도자료>\n\n위 보도자료로 기사 초안을 JSON으로 작성하세요.` }],
  });
  if (res.stop_reason === 'refusal') throw new Error('모델이 작성을 거절했습니다');
  if (res.stop_reason === 'max_tokens') throw new Error('응답이 길이 제한에서 끊겼습니다');
  const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
  const j = JSON.parse(text);
  if (!j.relevant) return null;
  const charts = (j.charts || []).filter(c => c.items?.length >= 2).map(c => ({ ...c, source: `고용노동부 보도자료(${item.date.replace(/-/g, '.')})` }));
  return { sec: j.sec, k: j.k, t: j.t, l: j.l, f: j.f.map(r => [r.label, r.value]), b: j.b, tip: j.tip, ...(charts.length ? { charts } : {}), ai: true };
}
