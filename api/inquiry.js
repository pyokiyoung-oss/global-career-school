// 고객 문의를 Resend로 메일 발송하는 Vercel 서버 함수 (POST /api/inquiry)
// 필요한 Vercel 환경변수:
//   RESEND_API_KEY  Resend API 키 (필수)
//   INQUIRY_TO      문의를 받을 운영자 이메일 (필수)
//   INQUIRY_FROM    보내는 주소 (선택, 기본값 아래)
const FROM = process.env.INQUIRY_FROM || '글로벌 커리어 스쿨 <no-reply@shedu.shop>';
const TYPES = ['강좌 내용·커리큘럼', '국가별 취업 상담', '결제·환불', '수강 방법·기술 문제', '기업·단체 교육', '기타'];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (s, max) => String(s ?? '').trim().slice(0, max);

async function send(payload) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
  return r.json();
}

function makeTicket() {
  const d = new Date(Date.now() + 9 * 3600 * 1000); // 한국 시간 기준 날짜
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `Q-${mm}${dd}-${Math.floor(1000 + Math.random() * 9000)}`;
}

const row = (k, v) => v ? `<tr><td style="padding:6px 12px 6px 0;color:#666;white-space:nowrap;vertical-align:top">${k}</td><td style="padding:6px 0">${v}</td></tr>` : '';

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'method' }); }
  if (!process.env.RESEND_API_KEY || !process.env.INQUIRY_TO) return res.status(500).json({ ok: false, error: 'config' });

  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};

  // 스팸 방지용 숨김 칸: 사람이 채울 일이 없으므로 값이 있으면 조용히 성공 처리
  if (b.website) return res.status(200).json({ ok: true, ticket: makeTicket() });

  const name = clean(b.name, 50);
  const email = clean(b.email, 120);
  const phone = clean(b.phone, 30);
  const type = TYPES.includes(b.type) ? b.type : '기타';
  const course = clean(b.course, 120);
  const message = clean(b.message, 1000);

  if (!name) return res.status(400).json({ ok: false, error: 'name' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false, error: 'email' });
  if (message.length < 10) return res.status(400).json({ ok: false, error: 'message' });
  if (b.consent !== true) return res.status(400).json({ ok: false, error: 'consent' });

  const ticket = makeTicket();
  const when = new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
  const msgHtml = esc(message).replace(/\n/g, '<br>');
  const wrap = inner => `<div style="font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;font-size:15px;line-height:1.6;color:#222;max-width:560px">${inner}</div>`;

  try {
    // ① 운영자에게 문의 내용 (답장하면 고객에게 바로 감)
    await send({
      from: FROM,
      to: [process.env.INQUIRY_TO],
      reply_to: email,
      subject: `[문의 ${ticket}] ${type} - ${name}`,
      html: wrap(`<h2 style="margin:0 0 12px">새 고객 문의가 접수됐어요</h2>
        <table style="border-collapse:collapse">${row('접수번호', esc(ticket))}${row('접수 시각', esc(when))}${row('이름', esc(name))}${row('이메일', esc(email))}${row('연락처', esc(phone))}${row('문의 유형', esc(type))}${row('관련 강좌', esc(course))}</table>
        <div style="margin-top:12px;padding:12px 14px;background:#f5f6f8;border-radius:8px">${msgHtml}</div>
        <p style="color:#666;font-size:13px">이 메일에 바로 답장하면 고객(${esc(email)})에게 전달돼요.</p>`),
      text: `새 고객 문의\n접수번호: ${ticket}\n접수 시각: ${when}\n이름: ${name}\n이메일: ${email}\n연락처: ${phone || '-'}\n문의 유형: ${type}\n관련 강좌: ${course || '-'}\n\n${message}`,
    });
  } catch (e) {
    console.error('owner mail failed', e.message);
    return res.status(502).json({ ok: false, error: 'send' });
  }

  try {
    // ② 고객에게 접수 안내
    await send({
      from: FROM,
      to: [email],
      reply_to: process.env.INQUIRY_TO,
      subject: `[글로벌 커리어 스쿨] 문의가 접수됐어요 (${ticket})`,
      html: wrap(`<h2 style="margin:0 0 12px">${esc(name)}님, 문의가 접수됐어요</h2>
        <p>문의해 주셔서 감사합니다. 영업일 기준 1일 안에 이 메일 주소로 답변드릴게요.</p>
        <table style="border-collapse:collapse">${row('접수번호', esc(ticket))}${row('문의 유형', esc(type))}${row('관련 강좌', esc(course))}</table>
        <div style="margin-top:12px;padding:12px 14px;background:#f5f6f8;border-radius:8px">${msgHtml}</div>
        <p style="color:#666;font-size:13px">추가로 전하실 내용이 있으면 이 메일에 답장해 주세요.<br>글로벌 커리어 스쿨 · https://shedu.shop</p>`),
      text: `${name}님, 문의가 접수됐어요.\n영업일 기준 1일 안에 답변드릴게요.\n\n접수번호: ${ticket}\n문의 유형: ${type}\n관련 강좌: ${course || '-'}\n\n${message}\n\n글로벌 커리어 스쿨 · https://shedu.shop`,
    });
  } catch (e) {
    // 운영자 메일은 이미 갔으므로 고객 안내 실패는 기록만 하고 성공 처리
    console.error('customer mail failed', e.message);
  }

  return res.status(200).json({ ok: true, ticket });
};
