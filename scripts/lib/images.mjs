// 기사 사진
//  1) 보도자료 사진: 고용노동부 보도자료 첨부파일(jpg·png) 또는 본문 속 이미지를 내려받아 씁니다. 출처는 "고용노동부 제공".
//  2) AI 생성 이미지: OPENAI_API_KEY가 있으면 ChatGPT 이미지 모델로 기사 내용에 맞는 실사(보도사진 스타일) 이미지를 만듭니다.
//     실제 장면이 아니므로 화면에 "AI 생성 이미지"라고 반드시 표시합니다.
//  3) 직접 올린 사진: images/기사ID.jpg (AI로 만든 것은 images/기사ID-ai.jpg)를 올리면 빌드 때 자동 연결됩니다.
import fs from 'node:fs';
import path from 'node:path';
import { decode } from './moel.mjs';

export const IMG_EXT = ['jpg', 'jpeg', 'png', 'webp'];
const MOEL_ORIGIN = 'https://www.moel.go.kr';

// 보도자료 본문 페이지에서 사진 후보 찾기 → [{ url, name }]
export function findPhotos(html) {
  const out = [];
  // 첨부파일 목록: /common/downloadFile.do?...&file_ext=jpg
  for (const m of html.matchAll(/<a[^>]+href="(\/common\/downloadFile\.do\?[^"]*?file_ext=(jpe?g|png|webp)[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = MOEL_ORIGIN + decode(m[1]);
    const name = decode(m[3].replace(/<[^>]+>/g, '')).trim();
    if (!out.some(x => x.url === url)) out.push({ url, name });
  }
  // 본문 안 이미지
  const body = html.match(/class="[^"]*news_content[^"]*"[\s\S]*?(?=<div class="synap_view|<div class="file")/)?.[0] || '';
  for (const m of body.matchAll(/<img[^>]+src="([^"]+)"/gi)) {
    const src = decode(m[1]);
    if (/\/images\/common\//.test(src) || /^data:/.test(src)) continue;
    out.push({ url: src.startsWith('http') ? src : MOEL_ORIGIN + (src.startsWith('/') ? '' : '/') + src, name: '' });
  }
  return out;
}

// 첨부 파일 이름에서 캡션 만들기: "261207 사진자료_택배 캠페인(1).jpg" → "택배 캠페인"
export function captionFromName(name) {
  return name.replace(/\.(jpe?g|png|webp)$/i, '').replace(/^\d{6}\s*/, '').replace(/^(붙임|참고)?\s*\d*\.?\s*/, '')
    .replace(/^(사진자료|보도사진|보도자료|사진)\s*[_\-:]?\s*/, '').replace(/[_]+/g, ' ').replace(/\(\d+\)$/, '').trim();
}

const sniff = buf => buf[0] === 0xff && buf[1] === 0xd8 ? 'jpg' : buf[0] === 0x89 && buf[1] === 0x50 ? 'png' : buf.slice(8, 12).toString() === 'WEBP' ? 'webp' : null;

export async function download(url, destNoExt, { ua, maxBytes = 8e6 } = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': ua || 'Mozilla/5.0', Referer: MOEL_ORIGIN + '/news/enews/report/enewsList.do' }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`사진 HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  const ext = sniff(buf);
  if (!ext) throw new Error('이미지 파일이 아님');
  if (buf.length > maxBytes) throw new Error(`사진이 너무 큼(${Math.round(buf.length / 1e6)}MB)`);
  if (buf.length < 8000) throw new Error('사진이 너무 작음(아이콘으로 판단)');
  const file = `${destNoExt}.${ext}`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  return file;
}

// AI 이미지용 프롬프트(ChatGPT에 그대로 붙여 넣어도 됨)
export function imagePrompt(a) {
  return [
    `한국 취업·고용 정책 신문 기사에 들어갈 가로형(3:2) 대표 이미지를 만들어 주세요.`,
    `기사 제목: ${a.t}`,
    `기사 요약: ${a.l}`,
    `스타일: 신문사 사진기자가 현장에서 찍은 듯한 실사 보도사진. 일러스트·그림·3D 렌더 느낌 금지. 자연광, 35mm 렌즈, 얕은 심도, 자연스러운 색감, 연출되지 않은 순간.`,
    `인물: 한국 사람으로 보이는 일반인. 얼굴이 정면으로 크게 드러나지 않게 뒷모습·옆모습·원거리 위주로.`,
    `금지: 글자·숫자·로고·실존 인물·정부 기관 마크를 넣지 말 것. 특정 기업이나 장소로 오해될 표현 금지.`,
  ].join('\n');
}

// OpenAI 이미지 생성 → 파일 경로. 키가 없으면 null
export async function aiImage(a, destNoExt) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const r = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2', prompt: imagePrompt(a), size: '1536x1024', quality: 'medium', output_format: 'jpeg', n: 1 }),
    signal: AbortSignal.timeout(180000),
  });
  if (!r.ok) throw new Error(`OpenAI 이미지 ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  const b64 = j.data?.[0]?.b64_json;
  if (!b64) throw new Error('OpenAI 응답에 이미지가 없음');
  const file = `${destNoExt}.jpg`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  return file;
}

// images/ 폴더에서 기사 ID에 맞는 파일 찾기 → { file, ai }
export function findLocalImage(dir, id) {
  for (const suffix of ['', '-ai']) for (const ext of IMG_EXT) {
    const f = path.join(dir, `${id}${suffix}.${ext}`);
    if (fs.existsSync(f)) return { file: f, ai: suffix === '-ai' };
  }
  return null;
}
