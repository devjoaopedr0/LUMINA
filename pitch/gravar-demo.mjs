// Grava as 3 cenas da demo do pitch (1920×1080) e monta um MP4 H.264 sem áudio.
// Usa só as contas FICTÍCIAS criadas por `npm run seed:demo-pitch`.
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';

const APP = 'http://localhost:5174';
const API = 'http://localhost:3001';
const PASSWORD = process.env.DEMO_PASSWORD;
if (!PASSWORD) throw new Error('Defina DEMO_PASSWORD com a senha das contas fictícias.');
const OUT = path.resolve('out');
const EXE = process.env.USERPROFILE + '/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe';
const FADE = 0.35;
const DRY = process.argv.includes('--dry');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

async function tokens(email) {
  const r = await fetch(API + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) });
  const b = await r.json();
  if (!b.accessToken) throw new Error('login ' + email + ': ' + r.status);
  return b;
}

const CURSOR = `
  addEventListener('DOMContentLoaded', () => {
    const c = document.createElement('div');
    c.id = '__demo_cursor';
    Object.assign(c.style, { position: 'fixed', left: '1500px', top: '760px', width: '22px', height: '22px', borderRadius: '50%',
      background: 'rgba(31,41,55,.85)', border: '3px solid #fff', boxShadow: '0 2px 10px rgba(0,0,0,.35)', zIndex: 2147483647,
      pointerEvents: 'none', transform: 'translate(-50%,-50%)', transition: 'transform .12s' });
    document.documentElement.appendChild(c);
    addEventListener('mousemove', (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', () => { c.style.transform = 'translate(-50%,-50%) scale(.7)'; }, true);
    addEventListener('mouseup', () => { c.style.transform = 'translate(-50%,-50%)'; }, true);
    const s = document.createElement('style');
    s.textContent = '::-webkit-scrollbar{display:none} html{scrollbar-width:none}';
    document.head.appendChild(s);
  });
`;

const browser = await chromium.launch({ executablePath: EXE });

async function glide(page, locator, { click = true, steps = 22 } = {}) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('elemento sem posição');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y, { steps });
  await page.waitForTimeout(160);
  if (click) await page.mouse.click(x, y);
}

async function smoothScroll(page, px, ms = 1200) {
  await page.evaluate(async ({ px, ms }) => {
    const start = scrollY; const t0 = performance.now();
    await new Promise((done) => {
      const step = (t) => { const k = Math.min(1, (t - t0) / ms); scrollTo(0, start + px * (k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2)); k < 1 ? requestAnimationFrame(step) : done(); };
      requestAnimationFrame(step);
    });
  }, { px, ms });
}

/** Rola na hora (fora do trecho gravado) até o topo do elemento menos `offset`. */
async function jumpTo(page, locator, offset = 40) {
  const top = await locator.evaluate((el) => el.getBoundingClientRect().top + scrollY);
  await page.evaluate((y) => scrollTo(0, y), top - offset);
  await page.waitForTimeout(500);
}

async function settle(page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);
}

/** Cena num contexto já autenticado; `run` devolve os trechos [início, fim] (s) a manter. */
async function scene(name, email, run) {
  const t = await tokens(email);
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } } });
  await ctx.addInitScript(({ a, r }) => { try { localStorage.setItem('lumina_access_token', a); localStorage.setItem('lumina_refresh_token', r); } catch {} }, { a: t.accessToken, r: t.refreshToken });
  await ctx.addInitScript(CURSOR);
  const page = await ctx.newPage();
  const t0 = Date.now();
  const now = () => (Date.now() - t0) / 1000;
  const segments = [];
  let open = null;
  const keep = { start: () => { open = now(); }, stop: () => { segments.push([open, now()]); open = null; }, now };
  await page.mouse.move(1500, 760);
  await run(page, keep);
  if (DRY) await page.screenshot({ path: path.join(OUT, name + '-end.png') });
  const video = page.video();
  await ctx.close();
  const final = path.join(OUT, name + '.webm');
  fs.renameSync(await video.path(), final);
  console.log(name, segments.map(([a, b]) => `${a.toFixed(2)}–${b.toFixed(2)}`).join(', '));
  return { file: final, segments };
}

// ------------------------------------------------------------------ cena 1: aluna
const s1 = await scene('1-aluna', 'marina.costa@demo.lumina.dev', async (page, keep) => {
  await page.goto(APP + '/app/dominio');
  await settle(page);
  keep.start();
  await page.waitForTimeout(1000);
  const map = page.getByText('Filtrar o mapa', { exact: true });
  const mapTop = await map.evaluate((el) => el.getBoundingClientRect().top);
  await smoothScroll(page, mapTop - 30, 1200);
  await page.waitForTimeout(500);
  await smoothScroll(page, 760, 1200);
  await page.waitForTimeout(800);
  keep.stop();

  await page.goto(APP + '/app/questoes');
  await settle(page);
  const card = page.locator('div').filter({ hasText: 'galinheiro' }).filter({ has: page.getByRole('button', { name: 'Pedir ajuda à LuminIA' }) }).last();
  await jumpTo(page, card, 110);
  await page.mouse.move(1500, 640);
  keep.start();
  await page.waitForTimeout(300);
  const alternatives = card.locator('button:has(> span.rounded-full)');
  await glide(page, alternatives.nth(1));
  await page.waitForTimeout(300);
  await glide(page, card.getByRole('button', { name: 'Responder', exact: true }));
  await page.waitForTimeout(800);
  const chatDone = page.waitForResponse((r) => r.url().includes('/ai/chat') && r.request().method() === 'POST', { timeout: 120_000 });
  await glide(page, card.getByRole('button', { name: 'Pedir ajuda à LuminIA' }));
  await page.waitForTimeout(250);
  await page.mouse.move(1640, 330, { steps: 14 });
  await page.waitForTimeout(250);
  // Painel do chat: guarda onde a resposta vai começar.
  const findChat = () => {
    const panel = [...document.querySelectorAll('*')].find((el) => el.textContent?.includes('Assistente de estudos · online') && getComputedStyle(el).position === 'fixed');
    const scroller = panel && [...panel.querySelectorAll('*')].find((el) => ['auto', 'scroll'].includes(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight - 1);
    return scroller ?? null;
  };
  const before = await page.evaluate(`(${findChat})()?.scrollHeight ?? 0`);
  keep.stop();
  await chatDone;
  await page.waitForTimeout(200);
  await page.evaluate(`(() => { const s = (${findChat})(); if (s) s.scrollTop = Math.max(0, ${before} - s.clientHeight - 40); })()`);
  await page.waitForTimeout(250);
  keep.start();
  await page.waitForTimeout(600);
  await page.evaluate(`(async () => { const s = (${findChat})(); if (!s) return; const a = s.scrollTop; const t0 = performance.now(); await new Promise((done) => { const step = (t) => { const k = Math.min(1, (t - t0) / 1800); s.scrollTop = a + 360 * (k < .5 ? 2*k*k : 1 - Math.pow(-2*k+2, 2)/2); k < 1 ? requestAnimationFrame(step) : done(); }; requestAnimationFrame(step); }); })()`);
  await page.waitForTimeout(500);
  keep.stop();
});

// ------------------------------------------------------------------ cena 2: professora
const s2 = await scene('2-professora', 'professora@demo.lumina.dev', async (page, keep) => {
  await page.goto(APP + '/app/acompanhamento');
  await settle(page);
  keep.start();
  await page.waitForTimeout(400);
  await glide(page, page.getByText('Média de acerto', { exact: false }).first(), { click: false });
  await page.waitForTimeout(1300);
  keep.stop();

  await jumpTo(page, page.getByText('Evolução recente', { exact: true }), 60);
  keep.start();
  await page.waitForTimeout(2200);
  keep.stop();

  await jumpTo(page, page.getByText('Alertas pedagógicos', { exact: true }), 50);
  keep.start();
  await page.waitForTimeout(300);
  await glide(page, page.getByText('desempenho abaixo de 60%').first(), { click: false });
  await page.waitForTimeout(700);
  const inactive = page.getByText('não registrou atividade nesta turma').first();
  const inactiveTop = await inactive.evaluate((el) => el.getBoundingClientRect().top);
  await smoothScroll(page, inactiveTop - 380, 1100);
  await glide(page, inactive, { click: false, steps: 18 });
  await page.waitForTimeout(600);
  await glide(page, page.getByText('três ou mais erros seguidos').first(), { click: false, steps: 18 });
  await page.waitForTimeout(1100);
  keep.stop();
});

// ------------------------------------------------------------------ cena 3: gestão
const s3 = await scene('3-gestao', 'coordenacao@demo.lumina.dev', async (page, keep) => {
  await page.goto(APP + '/app/relatorios');
  await settle(page);
  keep.start();
  await page.waitForTimeout(300);
  const generate = page.getByRole('button', { name: 'Gerar relatório' });
  const reportReady = page.waitForResponse((r) => r.url().includes('/reports') && r.request().method() !== 'OPTIONS', { timeout: 60_000 }).catch(() => null);
  await glide(page, generate);
  await reportReady;
  await page.getByText('Por matéria', { exact: true }).waitFor();
  await page.waitForTimeout(1000);
  await smoothScroll(page, 330, 1100);
  await glide(page, page.getByText('3º ano B', { exact: true }).first(), { click: false, steps: 18 });
  await page.waitForTimeout(700);
  await glide(page, page.getByText('Biologia', { exact: true }).first(), { click: false, steps: 18 });
  await page.waitForTimeout(1400);
  keep.stop();
});

await browser.close();

// ------------------------------------------------------------------ montagem
const ff = (args) => execFileSync(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
const clips = [];
for (const s of [s1, s2, s3]) {
  for (const [a, b] of s.segments) {
    const out = path.join(OUT, `clip-${clips.length}.mp4`);
    ff(['-ss', a.toFixed(3), '-to', b.toFixed(3), '-i', s.file, '-vf', 'fps=30,scale=1920:1080,format=yuv420p', '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', out]);
    clips.push({ out, dur: b - a });
  }
}
// Cadeia de xfade entre todos os trechos.
const inputs = clips.flatMap((c) => ['-i', c.out]);
let filter = '';
let last = '[0:v]';
let offset = 0;
for (let i = 1; i < clips.length; i++) {
  offset += clips[i - 1].dur - FADE;
  const label = `[v${i}]`;
  filter += `${last}[${i}:v]xfade=transition=fade:duration=${FADE}:offset=${offset.toFixed(3)}${label};`;
  last = label;
}

const total = clips.reduce((t, c) => t + c.dur, 0) - FADE * (clips.length - 1);
console.log('trechos', clips.map((c) => c.dur.toFixed(2)).join(' + '), '=> total', total.toFixed(2), 's');
const final = path.resolve('lumina-demo-pitch.mp4');
ff([...inputs, '-filter_complex', filter + `${last}fade=t=in:st=0:d=0.4,fade=t=out:st=${(total - 0.5).toFixed(2)}:d=0.5[vout]`, '-map', '[vout]', '-an', '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', '20', '-maxrate', '6M', '-bufsize', '12M', '-movflags', '+faststart', '-r', '30', final]);
console.log('ok', final, (fs.statSync(final).size / 1e6).toFixed(1), 'MB');
