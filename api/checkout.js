// Stripe 결제창(Checkout) 연결 Vercel 서버 함수
//   POST /api/checkout            장바구니로 Stripe 결제창을 만들고 그 주소를 돌려줌
//   GET  /api/checkout?session_id 결제 완료 페이지(success.html)에 보여줄 주문 내용을 돌려줌
// 필요한 Vercel 환경변수:
//   STRIPE_SECRET_KEY  Stripe 테스트 비밀 키 (sk_test_ 로 시작). 실결제 키(sk_live_)는 일부러 거부합니다.
// 금액은 브라우저가 보낸 값을 믿지 않고, 서버의 가격표(_courses.js)로 다시 계산합니다.
const COURSES = require('./_courses');

const COUPONS = { WELCOME10: 0.1 };
const BUNDLE_MIN = 3, BUNDLE_RATE = 0.05;
const SITE_FALLBACK = process.env.SITE_URL || 'https://shedu.shop';
// 결제 후 돌아올 주소: 지금 접속한 사이트(shedu.shop 또는 vercel 미리보기 주소)
const siteOf = req => { const h = String(req.headers['x-forwarded-host'] || req.headers.host || ''); return /^[a-z0-9.-]+(:\d+)?$/i.test(h) ? `https://${h}` : SITE_FALLBACK; };

const clean = (s, max) => String(s ?? '').trim().slice(0, max);
const key = () => process.env.STRIPE_SECRET_KEY || '';
const isTestKey = k => /^(sk|rk)_test_/.test(k);

async function stripe(method, path, params) {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params ? params.toString() : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Stripe ${r.status}: ${j.error?.message || 'unknown'}`);
  return j;
}

// index.html의 totals()와 같은 규칙: 할인가 합계 → 3개 이상 5% 묶음 할인 → 쿠폰
function quote(ids, couponCode) {
  const items = [...new Set(ids)].map(id => COURSES.find(c => c.id === id)).filter(Boolean);
  const sale = items.reduce((a, c) => a + (c.s || c.p), 0);
  const bundle = items.length >= BUNDLE_MIN ? Math.round(sale * BUNDLE_RATE) : 0;
  const rate = COUPONS[couponCode] || 0;
  const cp = Math.round((sale - bundle) * rate);
  const total = sale - bundle - cp;
  // 할인액을 강좌별로 비율대로 나눠, 결제창의 줄별 금액 합이 정확히 total이 되게 함
  let left = total;
  const lines = items.map((c, i) => {
    const base = c.s || c.p;
    const amt = i === items.length - 1 ? left : Math.round(base * total / sale);
    left -= amt;
    return { course: c, base, amount: amt };
  });
  return { items, lines, sale, bundle, cp, coupon: rate ? couponCode : '', total };
}

async function create(req, res) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};

  const ids = Array.isArray(b.ids) ? b.ids.map(Number).filter(Number.isInteger).slice(0, 50) : [];
  const q = quote(ids, clean(b.coupon, 20).toUpperCase());
  if (!q.items.length) return res.status(400).json({ ok: false, error: 'empty' });

  const name = clean(b.name, 50);
  const email = clean(b.email, 120);
  const phone = clean(b.phone, 30);
  if (!name) return res.status(400).json({ ok: false, error: 'name' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ ok: false, error: 'email' });

  const p = new URLSearchParams();
  p.set('mode', 'payment');
  p.set('locale', 'ko');
  p.set('customer_email', email);
  const SITE = siteOf(req);
  p.set('success_url', `${SITE}/success.html?session_id={CHECKOUT_SESSION_ID}`);
  p.set('cancel_url', `${SITE}/?checkout=cancel`);
  q.lines.forEach((l, i) => {
    p.set(`line_items[${i}][quantity]`, '1');
    p.set(`line_items[${i}][price_data][currency]`, 'krw'); // 원화는 소수점 없는 통화라 금액 그대로 보냄
    p.set(`line_items[${i}][price_data][unit_amount]`, String(l.amount));
    p.set(`line_items[${i}][price_data][product_data][name]`, l.course.t);
    if (l.amount !== l.base) p.set(`line_items[${i}][price_data][product_data][description]`, `정가 ${l.base.toLocaleString('ko-KR')}원에서 묶음·쿠폰 할인 반영`);
  });
  const meta = { name, phone, course_ids: q.items.map(c => c.id).join(','), coupon: q.coupon, bundle_discount: String(q.bundle), coupon_discount: String(q.cp) };
  for (const [k, v] of Object.entries(meta)) p.set(`metadata[${k}]`, v);
  p.set('payment_intent_data[description]', `글로벌 커리어 스쿨 강좌 ${q.items.length}개`);

  try {
    const s = await stripe('POST', 'checkout/sessions', p);
    return res.status(200).json({ ok: true, url: s.url, total: q.total });
  } catch (e) {
    console.error('checkout create failed', e.message);
    return res.status(502).json({ ok: false, error: 'stripe' });
  }
}

async function status(req, res) {
  const id = clean(req.query?.session_id, 200);
  if (!/^cs_test_[A-Za-z0-9]+$/.test(id)) return res.status(400).json({ ok: false, error: 'session' });
  try {
    const s = await stripe('GET', `checkout/sessions/${id}`);
    const ids = String(s.metadata?.course_ids || '').split(',').map(Number);
    const courses = ids.map(i => COURSES.find(c => c.id === i)).filter(Boolean).map(c => ({ t: c.t, w: c.w }));
    return res.status(200).json({
      ok: true,
      paid: s.payment_status === 'paid',
      orderNo: 'GCS-' + id.slice(-10).toUpperCase(),
      name: s.metadata?.name || '',
      email: s.customer_details?.email || s.customer_email || '',
      total: s.amount_total,
      courses,
    });
  } catch (e) {
    console.error('checkout status failed', e.message);
    return res.status(502).json({ ok: false, error: 'stripe' });
  }
}

module.exports = async (req, res) => {
  const k = key();
  if (!k) return res.status(500).json({ ok: false, error: 'config' });
  if (!isTestKey(k)) return res.status(500).json({ ok: false, error: 'live_key' }); // 테스트 모드 전용
  if (req.method === 'POST') return create(req, res);
  if (req.method === 'GET') return status(req, res);
  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ ok: false, error: 'method' });
};
