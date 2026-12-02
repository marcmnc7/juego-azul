import { GIFTS, Gift } from '../data/gifts';
import { LEVELS, Line, CROSSWORD, type CrossClue } from '../data/story';
import { audio } from '../core/audio';
import { save as persist, type SaveData } from '../core/save';
import { PUZZLES } from '../data/puzzles';
import { runPuzzle, puzzleDate, puzzleDay } from './puzzles';
import type { LevelResult } from '../world/level';
import { vibrate } from '../core/gfx';
import { MEMORIES, memoriesFor, STICKERS, Memory } from '../data/memories';
import { KEEPSAKES, keepsakesFor, QUIZ, TEASERS, type Keepsake } from '../data/extras';
import type { ChatFrag } from '../data/chats';
import { cinema } from '../core/cinema';
import { stage } from '../core/stage';
import { tryApply } from '../core/updater';
import { BUILD, APP_VERSION } from '../core/release';
import { previousTrail } from '../core/trail';
import { GATE, openDay, now, faking, daysUntil, longDate, left, MONTHS } from '../core/calendar';
import cover1 from '../assets/covers/c1.jpg';
import cover2 from '../assets/covers/c2.jpg';
import cover3 from '../assets/covers/c3.jpg';
import cover4 from '../assets/covers/c4.jpg';
import cover5 from '../assets/covers/c5.jpg';
import cover6 from '../assets/covers/c6.jpg';
import cover7 from '../assets/covers/c7.jpg';
import cover8 from '../assets/covers/c8.jpg';
import cover9 from '../assets/covers/c9.jpg';

/** Portada de cada capítulo: una imagen del propio juego (scripts de captura en docs/PLAN-reparto-vroid.md). */
const COVERS = [cover1, cover2, cover3, cover4, cover5, cover6, cover7, cover8, cover9];

// Interfaz HTML encima del canvas: pantallas, HUD, diálogos y vales.
const root = document.getElementById('ui')!;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

/** Modo prueba (#test): todo desbloqueado, panel de fases y atajos de consola. */
let testMode = false;
export const setTestMode = (v: boolean) => void (testMode = v);
export const isTestMode = () => testMode;

export function clearScreens() {
  // (y una tarjeta de «Otra vez» que hubiera quedado de otro capítulo)
  root.querySelectorAll('.screen, .gift-overlay, .fail-back').forEach((e) => e.remove());
}

/**
 * Modo prueba sin tocar la dirección (la app instalada no deja añadir #test): cinco toques seguidos en el
 * elemento lo encienden o lo apagan, y se queda guardado en este navegador o en esta app.
 */
function testTaps(target: HTMLElement) {
  let taps: number[] = [];
  target.onpointerdown = () => {
    const now = performance.now();
    taps = [...taps.filter((t) => now - t < 2500), now];
    if (taps.length < 5) return;
    taps = [];
    let on = false;
    try {
      on = localStorage.getItem('margaux-test') !== '1';
      if (on) localStorage.setItem('margaux-test', '1');
      else localStorage.removeItem('margaux-test');
    } catch {
      return;
    }
    toast(on ? '🛠 Modo prueba activado' : 'Modo prueba desactivado');
    setTimeout(() => location.reload(), 900);
  };
}

/**
 * En el navegador del móvil no se juega: se pide abrirlo desde la pantalla de inicio (a pantalla completa, sin
 * barras y sin conexión). Con el modo prueba se puede seguir en el navegador.
 */
const SHARE_SVG = '<svg width="15" height="18" viewBox="0 0 15 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M7.5 1.5v10M4 5l3.5-3.5L11 5"/><path d="M5 8H2.5v8.5h10V8H10"/></svg>';
export function installGate() {
  // (con la misma portada que la cuenta atrás y la de Empezar; los pasos valen para cualquier navegador: Safari,
  // Chrome, Firefox… en iPhone o en Android)
  const { s, slot } = cover('ig-screen');
  const steps = [
    ['1', `Abre el menú del navegador: el botón <b>Compartir</b> <span class="ig-icon">${SHARE_SVG}</span> o los tres puntos <b>⋯</b> <b>⋮</b>`],
    ['2', 'Elige <b>Añadir a pantalla de inicio</b> <span class="ig-icon">＋</span> (en algunos pone <b>Instalar</b>)'],
    ['3', 'Ábrelo desde su icono en la pantalla de inicio'],
  ];
  const list = el('div', 'ig-steps');
  for (const [n, t] of steps) list.append(el('div', 'ig-step', `<span class="ig-n">${n}</span><span>${t}</span>`));
  slot.append(list);
  root.append(s);
}

/** En el ordenador no se juega: es un regalo para el móvil. Se dice dónde abrirlo. */
export function phoneOnlyGate() {
  const { s, slot } = cover('ig-screen');
  const list = el('div', 'ig-steps');
  const where = `${location.host}${location.pathname.replace(/index\.html$/, '').replace(/\/$/, '')}`;
  list.append(el('div', 'ig-step', `<span class="ig-n">📱</span><span>Abre <b>${where}</b> en el móvil</span>`));
  slot.append(list);
  root.append(s);
}

/**
 * La portada, la misma antes y después del día de entrada (antes eran dos pantallas que no se parecían): cielo de
 * noche con estrellas y lucecitas que caen, «De Gas», «Para Azul» y, debajo, la cuenta atrás o el botón de Empezar,
 * en el mismo sitio y del mismo ancho, y una línea pequeña.
 */
function cover(cls: string) {
  clearScreens();
  const s = el('div', 'screen hm-title ' + cls);
  const sky = el('div', 'cd-sky');
  for (let i = 0; i < 46; i++) {
    const st = el('i', 'cd-star');
    st.style.left = `${Math.random() * 100}%`;
    st.style.top = `${Math.random() * 70}%`;
    st.style.animationDelay = `${Math.random() * 4}s`;
    st.style.setProperty('--sz', `${1 + Math.random() * 2.2}px`);
    sky.append(st);
  }
  for (let i = 0; i < 18; i++) {
    const f = el('i', 'cd-fall');
    f.style.left = `${Math.random() * 100}%`;
    f.style.animationDelay = `${-Math.random() * 12}s`;
    f.style.animationDuration = `${9 + Math.random() * 8}s`;
    sky.append(f);
  }
  const eyebrow = el('div', 'hm-eyebrow', 'De Gas');
  testTaps(eyebrow);
  const slot = el('div', 'hm-slot');
  s.append(sky, el('div', 'hm-glow'), eyebrow, el('h1', 'hm-display', 'Para <em>Azul</em>'), slot, el('div', 'hm-version', `v${APP_VERSION}`));
  return { s, slot };
}

/** Portada. Si se le pasa la carga, el botón espera (con porcentaje) a que todo esté listo, para que luego cada capítulo abra al momento. */
export function titleScreen(onStart: () => void, loading?: { done: Promise<unknown>; progress: () => number }, _save?: SaveData) {
  void _save;
  const { s, slot } = cover('');
  const b = el('button', 'hm-btn', 'Empezar') as HTMLButtonElement;
  b.onclick = () => {
    audio.unlock();
    onStart();
  };
  if (loading) {
    let ready = false;
    b.disabled = true;
    b.classList.add('loading');
    const tick = () => {
      if (ready || !b.isConnected) return;
      b.innerHTML = `Preparando… ${Math.round(loading.progress() * 100)}%`;
      b.style.setProperty('--p', `${loading.progress() * 100}%`);
      setTimeout(tick, 150);
    };
    tick();
    void loading.done.finally(() => {
      ready = true;
      b.disabled = false;
      b.classList.remove('loading');
      b.innerHTML = 'Empezar';
    });
  }
  slot.append(b);
  s.append(el('p', 'hm-fine', 'Mejor con el sonido activado'));
  root.append(s);
}

/** ¿Todavía es pronto para entrar? (antes del 26 de noviembre solo se ve la cuenta atrás) */
export const beforeGate = () => now() < GATE.getTime();

/**
 * Cuenta atrás hasta el día en que se puede entrar: la misma pantalla que la de Empezar (4.3), con el mismo botón;
 * mientras falta tiempo, el botón no se puede tocar y dice cuánto queda. Cuando llega a cero, sigue sola.
 */
export function countdownScreen(onOpen: () => void) {
  const { s, slot } = cover('');
  const b = el('button', 'hm-btn hm-wait') as HTMLButtonElement;
  b.disabled = true;
  slot.append(b);
  s.append(el('p', 'hm-fine', 'Mejor con el sonido activado'));
  const pad = (n: number) => String(n).padStart(2, '0');
  const tick = () => {
    if (!s.isConnected) return;
    const l = left(GATE);
    // (solo la cuenta atrás, sin días: las horas siguen contando por encima de 24)
    b.innerHTML = `Se abre en ${pad(l.d * 24 + l.h)}:${pad(l.m)}:${pad(l.s)}`;
    if (l.done) return void setTimeout(onOpen, 600);
    setTimeout(tick, 1000);
  };
  root.append(s);
  tick();
}

export interface MapOptions {
  test: boolean;
  onPlay: (level: number) => void;
  onReset: () => void;
}

type Tab = 'story' | 'album';
let lastTab: Tab = 'story';

/** Modal en el centro (ajustes, cómo se juega): se cierra tocando fuera o con ✕. */
function sheet(build: (body: HTMLElement, close: () => void) => void, cls = '') {
  const back = el('div', 'ap-sheet-back');
  const sh = el('div', 'ap-sheet ' + cls);
  const x = el('button', 'ap-x', '✕');
  x.setAttribute('aria-label', 'Cerrar');
  const body = el('div', 'ap-sheet-body');
  sh.append(x, body);
  back.append(sh);
  root.append(back);
  requestAnimationFrame(() => back.classList.add('on'));
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    back.classList.remove('on');
    setTimeout(() => back.remove(), 260);
  };
  back.onclick = (e) => e.target === back && close();
  x.onclick = close;
  build(body, close);
  return close;
}

type Shot = { src?: string; chat?: Memory['chat']; caption: string; sticker?: boolean; video?: string; level: number };
/**
 * Final de un capítulo, por momentos y a pantalla completa (pensado para el móvil en horizontal), con un solo botón:
 * 1) superado: la portada cae como una polaroid, el título y las estrellas que se estampan una a una;
 * 2) el regalo: un sobre lacrado que se abre y saca el vale de papel con su talón troquelado;
 * 3) lo nuevo del álbum, en abanico (fotos, vídeo y chats); 4) el siguiente capítulo, borroso, con su fecha.
 */
export function chapterComplete(n: number, result: LevelResult | undefined, gift: Gift | null, nextTeaser: number | null, onClose: () => void) {
  clearScreens();
  const lv = LEVELS[n - 1];
  const o = el('div', `screen wn-screen wn-c${n}`);
  const bg = el('img', 'wn-bg') as HTMLImageElement;
  bg.src = COVERS[n - 1];
  bg.alt = '';
  const sparks = el('div', 'wn-sparks');
  for (let i = 0; i < 26; i++) {
    const sp = el('i');
    sp.style.left = `${(i * 37) % 100}%`;
    sp.style.setProperty('--d', `${6 + (i % 5) * 1.7}s`);
    sp.style.setProperty('--delay', `${-(i * 0.73) % 8}s`);
    sp.style.setProperty('--sz', `${2 + (i % 3)}px`);
    sparks.append(sp);
  }
  const stage = el('div', 'wn-stage');
  const foot = el('div', 'wn-foot');
  const dots = el('div', 'wn-dots');
  const btn = el('button', 'hm-btn wn-btn', 'Seguir');
  foot.append(dots, btn);
  o.append(bg, el('div', 'wn-shade'), sparks, stage, foot);

  type Beat = { el: HTMLElement; enter?: () => void; label: () => string; next?: () => boolean; wait?: () => boolean };
  const beats: Beat[] = [];

  // 1 · Superado
  {
    const b = el('section', 'wn-beat wn-done');
    const pol = el('figure', 'wn-polaroid');
    const pi = el('img') as HTMLImageElement;
    pi.src = COVERS[n - 1];
    pi.alt = '';
    pol.append(pi, el('figcaption', '', lv.place));
    const txt = el('div', 'wn-txt');
    txt.append(el('div', 'wn-kicker', `Capítulo ${n} · superado`), el('h1', 'wn-title', lv.name));
    if (result) {
      const stars = el('div', 'wn-stars');
      for (let i = 0; i < 3; i++) {
        const st = el('span', i < result.stars ? 'on' : '');
        st.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.9 6 6.5.8-4.8 4.5 1.2 6.5L12 17.3l-5.8 3.1 1.2-6.5L2.6 9.4l6.5-.8z"/></svg>';
        st.style.animationDelay = `${0.9 + i * 0.28}s`;
        stars.append(st);
      }
      const stats = el('div', 'wn-stats');
      result.stats.forEach(([k, v], i) => {
        const c = el('div', 'wn-stat', `<b>${v}</b><span>${k}</span>`);
        c.style.animationDelay = `${1.8 + i * 0.12}s`;
        stats.append(c);
      });
      txt.append(stars, stats);
      setTimeout(() => {
        for (let i = 0; i < result.stars; i++) setTimeout(() => audio.pickup(), i * 280);
      }, 900);
    }
    b.append(pol, txt);
    beats.push({ el: b, label: () => (gift ? 'Ver tu regalo' : 'Seguir') });
  }

  // 2 · El regalo
  let giftOpen = !gift;
  if (gift) {
    const b = el('section', 'wn-beat wn-gift');
    const kick = el('div', 'wn-kicker', 'Tu regalo de este capítulo');
    const env = el('button', 'wn-env');
    env.append(el('div', 'wn-env-back'), el('div', 'wn-env-front'), el('div', 'wn-env-flap'), el('div', 'wn-env-seal', '♥'));
    const hint = el('p', 'wn-hint', 'Toca el sobre para abrirlo');
    const ticket = el('div', 'wn-ticket');
    const stub = el('div', 'wn-stub');
    stub.append(el('div', 'wn-stub-icon', gift.icon), el('div', 'wn-stub-num', `Nº ${String(n).padStart(2, '0')}`));
    const main = el('div', 'wn-tmain');
    // El título, letra a letra (cada palabra junta, para que no se parta al cambiar de línea)
    const T0 = 3.0, STEP = 0.05;
    let k = 0;
    const title = el('h2', 'wn-ttitle' + (gift.title.length > 55 ? ' long' : ''));
    gift.title.split(' ').forEach((w, wi) => {
      if (wi) title.append(document.createTextNode(' '));
      const ws = el('span', 'wn-w');
      for (const ch of w) {
        const c = el('span', 'wn-ch', ch);
        c.style.setProperty('--d', `${(T0 + k++ * STEP).toFixed(2)}s`);
        ws.append(c);
      }
      title.append(ws);
    });
    const after = T0 + k * STEP + 0.3;
    const desc = el('p', 'wn-tdesc', gift.description);
    const redeem = el('div', 'wn-tredeem', gift.howToRedeem);
    desc.style.setProperty('--d', `${after.toFixed(2)}s`);
    redeem.style.setProperty('--d', `${(after + 0.9).toFixed(2)}s`);
    main.append(el('div', 'wn-tlabel', 'Tu vale regalo'), title, desc, redeem);
    const gp = giftPhoto(gift);
    if (gp) {
      gp.style.setProperty('--d', `${(after + 1.3).toFixed(2)}s`);
      main.append(gp);
    }
    const sv = saveVoucherBtn(gift);
    sv.style.setProperty('--d', `${(after + 1.5).toFixed(2)}s`);
    main.append(sv);
    ticket.append(stub, main);
    const revealAt = (after + 1.6) * 1000;
    const saved = el('p', 'wn-hint wn-saved', 'Queda guardado en la ficha del capítulo');
    b.append(kick, env, hint, ticket, saved);
    // Se descubre despacio: el sobre se abre, el vale sube muy borroso y se va enfocando, y el título sale letra a
    // letra; luego lo demás y, al final, la fiesta. Tocar el botón a medias lo enseña entero de golpe.
    let revealed = false;
    let party = 0;
    // Mientras se descubre, nada del vale se puede tocar (la foto de los billetes se abría antes de tiempo)
    ticket.addEventListener(
      'click',
      (e) => {
        if (revealed) return;
        e.stopPropagation();
        e.preventDefault();
      },
      true,
    );
    const finish = () => {
      if (revealed) return;
      revealed = true;
      clearTimeout(party);
      b.classList.add('revealed');
      audio.cheer(0.35);
      cssConfetti(o, 90);
      vibrate([20, 30, 50]);
      // (la fiesta del final también se ve: un momento sin poder seguir, para que un toque de más no la corte)
      lock(1800);
    };
    const open = () => {
      if (giftOpen) return;
      giftOpen = true;
      b.classList.add('open');
      audio.pop();
      vibrate([30, 40, 60]);
      setTimeout(() => audio.chime(1), 2400);
      party = window.setTimeout(finish, revealAt);
      refresh();
    };
    env.onclick = () => performance.now() >= lockedUntil && open();
    beats.push({
      el: b,
      // (sin «Verlo ya»: el vale se descubre entero, de borroso a nítido, antes de poder seguir; da intriga)
      label: () => (!giftOpen ? 'Abrir el sobre' : revealed ? 'Seguir' : 'Descubriendo…'),
      wait: () => giftOpen && !revealed,
      next: () => {
        if (!giftOpen) return open(), false;
        return revealed;
      },
    });
  }

  // 3 · Lo nuevo del álbum
  const photos: Shot[] = memoriesFor(n);
  if (photos.length) {
    const b = el('section', 'wn-beat wn-album');
    b.append(el('div', 'wn-kicker', `Nuevo en tu álbum · ${shotsLabel(photos)}`));
    const fan = el('div', 'wn-fan');
    const shown = photos.slice(0, 5);
    // (con 4 o 5, más juntas: antes se salían de la pantalla en vertical; el paso lo pone el CSS según cuántas haya)
    fan.dataset.n = String(shown.length);
    shown.forEach((m, i) => {
      const t = el('button', 'wn-photo' + (m.chat ? ' chat' : '') + (m.sticker ? ' sticker' : ''));
      const mid = (shown.length - 1) / 2;
      t.style.setProperty('--r', `${(i - mid) * 7}deg`);
      t.style.setProperty('--k', String(i - mid));
      t.style.setProperty('--y', `${Math.abs(i - mid) * 6}%`);
      if (i === shown.length - 1 && photos.length > shown.length) t.append(el('span', 'wn-more', `+${photos.length - shown.length}`));
      t.style.animationDelay = `${0.15 + i * 0.12}s`;
      t.append(thumb(m));
      t.onclick = () => lightbox(photos, i);
      fan.append(t);
    });
    b.append(fan, el('p', 'wn-hint', 'Toca para verlos'));
    beats.push({ el: b, label: () => (nextTeaser || n === 9 ? 'Seguir' : 'Volver al menú') }); // (5.1.0) tras el 9 vienen los créditos
  }

  // 4 · El siguiente
  if (nextTeaser) {
    const nlv = LEVELS[nextTeaser - 1];
    const d = openDay(nextTeaser - 1);
    const days = daysUntil(d);
    const b = el('section', 'wn-beat wn-next');
    const card = el('div', 'wn-ncard');
    const ni = el('img') as HTMLImageElement;
    ni.src = COVERS[nextTeaser - 1];
    ni.alt = '';
    card.append(ni, el('div', 'wn-lock', days <= 0 ? '✦' : '🔒'));
    const txt = el('div', 'wn-txt');
    const quote = TEASERS[nextTeaser] ? (TEASERS[nextTeaser].startsWith('«') ? TEASERS[nextTeaser] : `«${TEASERS[nextTeaser]}»`) : nlv.name;
    txt.append(el('div', 'wn-kicker', `Capítulo ${nextTeaser}`));
    if (days <= 0) txt.append(el('h1', 'wn-title', 'Ya puedes jugarlo'));
    else {
      // Solo lo que falta, al minuto (sin decir qué día es)
      txt.append(el('div', 'wn-ct-label', 'Se abre dentro de'));
      const ct = el('div', 'wn-ct');
      const cell = (k: string) => {
        const c = el('div', 'wn-ct-cell');
        const v = el('b', '', '0');
        c.append(v, el('span', '', k));
        ct.append(c);
        return v;
      };
      const [dd, hh, mm] = [cell('días'), cell('horas'), cell('min')];
      let first = true;
      const tick = () => {
        // (la primera vez la pantalla aún no está montada: solo se para cuando ya se ha cerrado)
        if (!first && !o.isConnected) return clearInterval(iv);
        first = false;
        const l = left(d);
        dd.textContent = String(l.d);
        hh.textContent = String(l.h).padStart(2, '0');
        mm.textContent = String(l.m).padStart(2, '0');
      };
      const iv = window.setInterval(tick, 10000);
      tick();
      txt.append(ct);
    }
    txt.append(el('p', 'wn-quote', quote));
    // Lo que se abre antes (los juegos de palabras de entre medias): sin hacerlos, el capítulo no se abre
    const before = PUZZLES.filter((pz) => pz.after === n && pz.after < nextTeaser);
    if (before.length) {
      const days = before.map((pz) => `el ${pz.day[2]} de ${MONTHS[pz.day[1]]}`);
      txt.append(el('p', 'wn-before', `Antes, ${days.join(' y ')}: ${before.length === 1 ? 'un juego' : 'unos juegos'} de palabras. Hazlo${before.length === 1 ? '' : 's'} para que se abra el capítulo ${nextTeaser}.`));
    }
    b.append(card, txt);
    beats.push({ el: b, label: () => 'Volver al menú' });
  }

  let cur = 0;
  /** Hasta cuándo no se puede seguir (mientras entra un momento o acaba la animación del regalo). */
  let lockedUntil = 0;
  let lockTimer = 0;
  function lock(ms: number) {
    lockedUntil = Math.max(lockedUntil, performance.now() + ms);
    clearTimeout(lockTimer);
    lockTimer = window.setTimeout(refresh, lockedUntil - performance.now() + 20);
    refresh();
  }
  beats.forEach((bt, i) => {
    stage.append(bt.el);
    dots.append(el('i', i === 0 ? 'on' : ''));
  });
  const refresh = () => {
    btn.textContent = beats[cur].label();
    (btn as HTMLButtonElement).disabled = !!beats[cur].wait?.() || performance.now() < lockedUntil;
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i === cur));
  };
  const show = (i: number) => {
    beats.forEach((bt, k) => {
      bt.el.classList.toggle('in', k === i);
      bt.el.classList.toggle('past', k < i);
    });
    cur = i;
    beats[i].enter?.();
    // (cada momento entra animado: un doble toque no se salta el siguiente, p. ej. abrir el sobre sin verlo)
    lock(700);
  };
  btn.onclick = () => {
    if (performance.now() < lockedUntil) return;
    const bt = beats[cur];
    if (bt.wait?.()) return;
    if (bt.next && !bt.next()) return;
    if (cur < beats.length - 1) {
      audio.whoosh();
      show(cur + 1);
    } else onClose();
  };
  dots.hidden = beats.length < 2;
  root.append(o);
  setTimeout(() => show(0), 30);
  audio.fanfare();
  setTimeout(() => cssConfetti(o, 50), 700);
}

/** Visor de fotos a pantalla completa: deslizar o flechas para pasar, tocar fuera para cerrar. */
/** La foto que va con un vale (los billetes…): una miniatura dentro del vale que se abre en grande. */
/** Parte un texto en líneas que quepan en `maxW` (para dibujarlo en un canvas). */
function canvasLines(g: CanvasRenderingContext2D, text: string, maxW: number) {
  const out: string[] = [];
  let row = '';
  for (const w of text.split(' ')) {
    const t = row ? `${row} ${w}` : w;
    if (g.measureText(t).width > maxW && row) {
      out.push(row);
      row = w;
    } else row = t;
  }
  if (row) out.push(row);
  return out;
}

/** El vale, dibujado como imagen (1080 × 1350) para guardarlo en el carrete. */
async function voucherImage(gift: Gift): Promise<File | null> {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (!g) return null;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#27406a');
  bg.addColorStop(0.45, '#1a2342');
  bg.addColorStop(1, '#10162c');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // Estrellitas
  g.fillStyle = 'rgba(255,248,236,.55)';
  for (let i = 0; i < 70; i++) {
    const x = (i * 397) % W, y = (i * 211) % 420, r = 1 + (i % 3);
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const photo = gift.photo
    ? await new Promise<HTMLImageElement | null>((res) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = () => res(null);
        im.src = gift.photo!.src;
      })
    : null;
  // El papel: talón a la izquierda y el cuerpo
  const X = 80, Y = 150, TW = W - 160, TH = H - 300, STUB = 190;
  g.save();
  g.shadowColor = 'rgba(0,0,0,.55)';
  g.shadowBlur = 50;
  g.shadowOffsetY = 24;
  g.fillStyle = '#fbf5e6';
  g.beginPath();
  g.roundRect(X, Y, TW, TH, 36);
  g.fill();
  g.restore();
  g.fillStyle = '#f1e2c2';
  g.beginPath();
  g.roundRect(X, Y, STUB, TH, [36, 0, 0, 36]);
  g.fill();
  g.setLineDash([14, 12]);
  g.strokeStyle = 'rgba(120,90,50,.45)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(X + STUB, Y + 24);
  g.lineTo(X + STUB, Y + TH - 24);
  g.stroke();
  g.setLineDash([]);
  g.textAlign = 'center';
  g.fillStyle = '#2f2210';
  g.font = '110px system-ui, sans-serif';
  g.fillText(gift.icon, X + STUB / 2, Y + 170);
  g.font = '800 34px -apple-system, system-ui, sans-serif';
  g.fillStyle = '#b4632f';
  g.fillText(`Nº ${String(gift.level).padStart(2, '0')}`, X + STUB / 2, Y + 240);
  // El cuerpo
  const L = X + STUB + 50, MW = TW - STUB - 100;
  g.textAlign = 'left';
  g.fillStyle = '#b4632f';
  g.font = '800 30px -apple-system, system-ui, sans-serif';
  g.fillText('TU VALE REGALO', L, Y + 90);
  let y = Y + 170;
  g.fillStyle = '#2f2210';
  g.font = `600 ${gift.title.length > 55 ? 54 : 64}px Georgia, "Times New Roman", serif`;
  for (const ln of canvasLines(g, gift.title, MW)) {
    g.fillText(ln, L, y);
    y += gift.title.length > 55 ? 64 : 76;
  }
  y += 20;
  g.fillStyle = '#5a4630';
  g.font = '500 38px -apple-system, system-ui, sans-serif';
  for (const ln of canvasLines(g, gift.description, MW)) {
    g.fillText(ln, L, y);
    y += 50;
  }
  y += 24;
  g.font = '700 34px -apple-system, system-ui, sans-serif';
  const red = canvasLines(g, gift.howToRedeem, MW - 48);
  const rh = red.length * 46 + 36;
  g.fillStyle = '#f3e3c0';
  g.beginPath();
  g.roundRect(L, y, MW, rh, 18);
  g.fill();
  g.fillStyle = '#3a2a18';
  red.forEach((ln, i) => g.fillText(ln, L + 24, y + 52 + i * 46));
  y += rh + 36;
  if (photo) {
    const room = Y + TH - 50 - y;
    if (room > 160) {
      const s = Math.min(MW / photo.width, room / photo.height);
      const pw = photo.width * s, ph = photo.height * s;
      g.save();
      g.beginPath();
      g.roundRect(L, y, pw, ph, 16);
      g.clip();
      g.drawImage(photo, L, y, pw, ph);
      g.restore();
    }
  }
  g.textAlign = 'center';
  g.fillStyle = 'rgba(255,248,236,.85)';
  g.font = 'italic 600 44px Georgia, serif';
  g.fillText('Para Azul 💙', W / 2, H - 70);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  return blob ? new File([blob], `vale-${gift.id}.png`, { type: 'image/png' }) : null;
}

/** Botón para guardar el vale en la galería (el menú de compartir del iPhone tiene «Guardar imagen»). */
function saveVoucherBtn(gift: Gift) {
  const b = el('button', 'wn-savev', '📥 Guardar en la galería');
  b.onclick = async (e) => {
    e.stopPropagation();
    b.disabled = true;
    try {
      const file = await voucherImage(gift);
      if (!file) throw new Error('sin imagen');
      if (navigator.canShare?.({ files: [file] })) {
        toast('Elige «Guardar imagen» y se queda en tus fotos');
        await navigator.share({ files: [file] });
      } else {
        // (sin menú de compartir: se descarga)
        const a = document.createElement('a');
        a.href = URL.createObjectURL(file);
        a.download = file.name;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        toast('Vale descargado');
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') toast('No se ha podido guardar: prueba otra vez');
    }
    b.disabled = false;
  };
  return b;
}

function giftPhoto(gift: Gift) {
  if (!gift.photo) return null;
  const b = el('button', 'wn-tphoto');
  const im = el('img') as HTMLImageElement;
  im.src = gift.photo.src;
  im.alt = '';
  b.append(im, el('span', '', `<b>${gift.photo.caption}</b><i>Toca para verlos</i>`));
  b.onclick = (e) => {
    e.stopPropagation();
    lightbox([{ src: gift.photo!.src, caption: gift.photo!.caption, level: gift.level }], 0);
  };
  return b;
}

function lightbox(items: Shot[], start: number) {
  let i = start;
  const o = el('div', 'ap-light');
  const stageEl = el('div', 'ap-light-stage');
  const cap = el('div', 'ap-light-cap');
  const count = el('div', 'ap-light-count');
  const prev = el('button', 'ap-light-nav prev', '‹');
  const next = el('button', 'ap-light-nav next', '›');
  const x = el('button', 'ap-x light', '✕');
  o.append(stageEl, cap, count, prev, next, x);
  const show = () => {
    const m = items[i];
    stageEl.innerHTML = '';
    if (m.chat) {
      const c = el('div', 'mini-chat big');
      for (const msg of m.chat) c.append(el('div', 'bubble' + (msg.me ? ' me' : ''), `<span class="bt">${msg.text}</span><span class="bm">${msg.t}</span>`));
      stageEl.append(c);
    } else if (m.video) {
      const v = el('video') as HTMLVideoElement;
      v.src = m.video;
      v.poster = m.src ?? '';
      v.controls = true;
      v.playsInline = true;
      v.autoplay = true;
      v.className = 'ap-video';
      stageEl.append(v);
    } else if (m.src) {
      const img = el('img') as HTMLImageElement;
      img.src = m.src;
      img.alt = m.caption;
      img.draggable = false;
      if (m.sticker) img.classList.add('sticker-img');
      stageEl.append(img);
    }
    cap.textContent = m.caption;
    count.textContent = `${i + 1} / ${items.length} · Capítulo ${m.level}`;
    prev.hidden = i === 0;
    next.hidden = i === items.length - 1;
  };
  const go = (d: number) => {
    stageEl.querySelector('video')?.pause();
    i = Math.max(0, Math.min(items.length - 1, i + d));
    show();
  };
  prev.onclick = (e) => (e.stopPropagation(), go(-1));
  next.onclick = (e) => (e.stopPropagation(), go(1));
  const close = () => {
    stageEl.querySelector('video')?.pause();
    o.classList.add('out');
    setTimeout(() => o.remove(), 200);
  };
  x.onclick = close;
  o.onclick = (e) => e.target === o && close();
  let sx: number | null = null;
  o.onpointerdown = (e) => (sx = e.clientX);
  o.onpointerup = (e) => {
    if (sx !== null && Math.abs(e.clientX - sx) > 50) go(e.clientX < sx ? 1 : -1);
    sx = null;
  };
  root.append(o);
  show();
}

/**
 * Menú principal: el capítulo que toca, con su portada bien grande (si aún no se ha abierto, borrosa y con la cuenta
 * atrás), y debajo el calendario con los nueve capítulos. El álbum y los ajustes, arriba.
 */
export function mapScreen(save: SaveData, opts: MapOptions, tab: Tab = lastTab) {
  const switching = !!root.querySelector('.hm-screen');
  clearScreens();
  lastTab = tab;
  const done = new Set(save.levelsDone);
  const s = el('div', 'screen hm-screen' + (switching ? ' still' : ''));
  const head = el('header', 'hm-head');
  const brand = el('div', 'hm-brand');
  brand.append(el('div', 'hm-logo', 'Para <em>Azul</em>'), el('div', 'hm-sub', (opts.test && !faking() ? 'Modo prueba · todo abierto' : `${save.levelsDone.length} de ${LEVELS.length} capítulos`) + ` · v${APP_VERSION}`));
  const btns = el('div', 'hm-head-btns');
  if (tab === 'album') {
    const back = el('button', 'hm-icon', '‹');
    back.setAttribute('aria-label', 'Volver');
    back.onclick = () => mapScreen(save, opts, 'story');
    btns.append(back);
  } else {
    const seen = MEMORIES.filter((m) => opts.test || done.has(m.level)).length + (save.found?.length ?? 0);
    const alb = el('button', 'hm-icon hm-album', `<span>📷</span>${seen ? `<i>${seen}</i>` : ''}`);
    alb.setAttribute('aria-label', 'Álbum');
    alb.onclick = () => mapScreen(save, opts, 'album');
    btns.append(alb);
  }
  const gear = el('button', 'hm-icon', '⚙︎');
  gear.setAttribute('aria-label', 'Ajustes');
  gear.onclick = () => settingsSheet(opts);
  btns.append(gear);
  head.append(brand, btns);
  const body = el('main', 'hm-body');
  if (tab === 'album') {
    body.append(el('h2', 'hm-h2', 'Nuestro álbum'));
    albumTab(body, save, opts.test);
  } else storyTab(body, save, opts);
  s.append(head, body);
  root.append(s);
}

function chapterState(i: number, save: SaveData, test: boolean) {
  const done = new Set(save.levelsDone);
  const lv = LEVELS[i];
  const day = openDay(i);
  const early = now() < day.getTime();
  // (en modo prueba todo está abierto, salvo si se está fingiendo otro día para ver el calendario)
  const open = test && !faking();
  // Aunque ya sea el día, solo se juega con TODOS los capítulos de antes hechos y los juegos de palabras de entre
  // medias también (los «conecta» que van antes de este)
  const prevDone = LEVELS.slice(0, i).every((l) => done.has(l.id));
  const minisDone = PUZZLES.filter((pz) => pz.after < lv.id).every((pz) => save.minis?.includes(pz.id));
  const unlocked = open || (!early && prevDone && minisDone);
  const missingMini = !open && !early && prevDone && !minisDone;
  return { lv, day, early: early && !open, unlocked, done: done.has(lv.id), missingMini };
}

/** Cuenta atrás en vivo (días, horas, minutos y segundos) hasta d, dentro de el. */
function liveCountdown(d: Date) {
  const box = el('div', 'hm-count');
  const pad = (n: number) => String(n).padStart(2, '0');
  const tick = () => {
    if (!box.isConnected && box.dataset.on) return;
    box.dataset.on = '1';
    const l = left(d);
    box.innerHTML = l.d > 0 ? `<b>${l.d}</b><span>${l.d === 1 ? 'día' : 'días'}</span><b>${pad(l.h)}</b><span>h</span><b>${pad(l.m)}</b><span>min</span>` : `<b>${pad(l.h)}</b><span>h</span><b>${pad(l.m)}</b><span>min</span><b>${pad(l.s)}</b><span>s</span>`;
    setTimeout(tick, 1000);
  };
  tick();
  return box;
}

/**
 * El menú de los capítulos, como un mapa: cada capítulo es una parada (su portada en una baldosa, la fecha y el
 * nombre) y un camino de puntos las une, subiendo y bajando, de la primera a la última. Lo hecho, en color y
 * con el camino encendido; lo que toca, más grande, latiendo y con su botón; lo cerrado, con la portada y el nombre
 * borrosos y el candado. Se desliza de lado y arranca centrado en el que toca.
 */
function storyTab(body: HTMLElement, save: SaveData, opts: MapOptions) {
  body.classList.add('mp-body');
  const states = LEVELS.map((_, i) => chapterState(i, save, opts.test));
  const allDone = LEVELS.every((l) => save.levelsDone.includes(l.id));
  const nextI = allDone ? LEVELS.length : states.findIndex((c) => !c.done);
  const allOpen = opts.test && !faking();
  const wrap = el('div', 'mp-wrap');
  const track = el('div', 'mp-track');
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.classList.add('mp-path');
  const pathOn = document.createElementNS(NS, 'path');
  const pathOff = document.createElementNS(NS, 'path');
  pathOn.classList.add('on');
  pathOff.classList.add('off');
  svg.append(pathOff, pathOn);
  track.append(svg);
  const nodes: HTMLElement[] = [];
  states.forEach((c, i) => {
    const show = c.unlocked || c.done;
    const isNext = i === nextI;
    const n = el('button', 'mp-node' + (c.done ? ' done' : show ? ' open' : ' locked') + (isNext ? ' next' : ''));
    const tile = el('div', 'mp-tile');
    const im = el('img') as HTMLImageElement;
    im.src = COVERS[i];
    im.alt = '';
    im.loading = 'lazy';
    im.draggable = false;
    tile.append(im, el('span', 'mp-badge', c.done ? '✓' : show ? c.lv.emoji : '🔒'));
    const tag = i === 0 ? '🎂 ' : i === LEVELS.length - 1 ? '🎄 ' : '';
    // (cerrado por fecha, solo la cuenta atrás del que toca: «Faltan 2 días» al lado de «1 día 13 h» confundía)
    const sub = c.done ? 'Completado' : show ? 'Listo para jugar' : c.early ? '' : c.missingMini ? 'Antes, el juego de palabras' : 'Termina el anterior';
    const lab = el('div', 'mp-label', `<small>${tag}${c.day.getDate()} ${MONTHS[c.day.getMonth()].slice(0, 3)} · Cap. ${c.lv.id}</small><b>${c.lv.name}</b><i>${sub}</i>`);
    n.append(tile, lab);
    if (isNext && c.early) n.append(liveCountdown(c.day));
    n.onclick = () => {
      if (!show) {
        n.classList.remove('nope');
        void n.offsetWidth;
        n.classList.add('nope');
        vibrate(20);
        return;
      }
      // La baldosa es el botón: el que toca (o cualquiera aún sin hacer) empieza al tocarla; uno ya hecho abre su
      // ficha (su vale, sus fotos y «Volver a jugar»)
      if (c.done) chapterSheet(c.lv.id, save, opts);
      else opts.onPlay(c.lv.id);
    };
    nodes.push(n);
    track.append(n);
  });
  // Al final del camino, «Continuará…»: una parada cerrada, sin fecha, que no se abre (la historia sigue fuera del
  // juego). Al terminar el último capítulo, el mapa se centra aquí y late
  const more = el('button', 'mp-node mp-more' + (allDone ? ' next' : ''));
  const moreTile = el('div', 'mp-tile mp-more-tile', '<span>…</span>');
  moreTile.append(el('span', 'mp-badge', '🔒'));
  more.append(moreTile, el('div', 'mp-label', `<small>${new Date(now()).getFullYear() + 1}</small><b>Continuará…</b><i>Sin fecha todavía</i>`));
  more.onclick = () => {
    more.classList.remove('nope');
    void more.offsetWidth;
    more.classList.add('nope');
    vibrate(20);
  };
  nodes.push(more);
  track.append(more);
  // Los «conecta»: un punto más pequeño a medio camino entre dos capítulos, con su día; se abren ese día
  const minis = PUZZLES.map((pz) => {
    // (el de después del último capítulo, además, solo con ese capítulo hecho)
    // (y solo con los capítulos de antes hechos: no se puede jugar un «conecta» saltándose un capítulo)
    // (las del mismo tramo, una detrás de otra: la siguiente, con la anterior hecha)
    const before = PUZZLES.filter((q) => q.after === pz.after && PUZZLES.indexOf(q) < PUZZLES.indexOf(pz));
    const open = (allOpen || now() >= puzzleDate(pz).getTime()) && (allOpen || (states.slice(0, pz.after).every((c) => c.done) && before.every((q) => save.minis?.includes(q.id))));
    const doneIt = !!save.minis?.includes(pz.id);
    const b = el('button', 'mp-mini' + (doneIt ? ' done' : open ? ' open' : ' locked'));
    b.append(el('span', 'mp-mini-dot', doneIt ? '✓' : open ? pz.icon : '🔒'), el('span', 'mp-mini-lab', `<b>${open || doneIt ? pz.title : 'Sorpresa'}</b><i>${puzzleDay(pz)}</i>`));
    b.onclick = (e) => {
      e.stopPropagation();
      if (!open) {
        b.classList.remove('nope');
        void b.offsetWidth;
        b.classList.add('nope');
        vibrate(20);
        return;
      }
      audio.unlock();
      runPuzzle(
        pz.id,
        () => {
          save.minis = [...new Set([...(save.minis ?? []), pz.id])];
          persist(save);
          mapScreen(save, opts, 'story');
        },
        () => mapScreen(save, opts, 'story'),
      );
    };
    track.append(b);
    return { b, after: pz.after, j: PUZZLES.filter((q) => q.after === pz.after).indexOf(pz), n: PUZZLES.filter((q) => q.after === pz.after).length };
  });
  wrap.append(track);
  body.append(wrap);
  // A las 00:00 de un día de apertura (un capítulo o un juego), el mapa se vuelve a dibujar solo: si estaba mirándolo
  // esperando a medianoche, se abre ahí mismo (antes la cuenta llegaba a cero y seguía cerrado hasta salir y volver)
  {
    const t = now();
    const next = [...LEVELS.map((_, i) => openDay(i).getTime()), ...PUZZLES.map((pz) => puzzleDate(pz).getTime())].filter((d) => d > t).sort((a, b) => a - b)[0];
    if (next !== undefined) {
      const iv = window.setInterval(() => {
        if (!wrap.isConnected) return void clearInterval(iv);
        if (now() < next) return;
        clearInterval(iv);
        if (!root.querySelector('.ap-sheet-back, .ap-light')) mapScreen(save, opts, 'story');
        else setTimeout(() => wrap.isConnected && mapScreen(save, opts, 'story'), 1500);
      }, 1000);
    }
  }

  // Dónde va cada parada. Con el móvil en vertical, el camino baja haciendo eses (de arriba abajo, deslizando hacia
  // abajo); en horizontal, va de lado subiendo y bajando. El camino de puntos pasa por sus centros.
  const WAVE = [0.62, 0.3, 0.58, 0.26, 0.6, 0.32, 0.56, 0.28, 0.6, 0.38];
  const SWAY = [0.3, 0.7, 0.32, 0.68, 0.3, 0.7, 0.34, 0.66, 0.3, 0.5];
  const layout = () => {
    if (!wrap.isConnected) return void window.removeEventListener('resize', layout);
    const W = wrap.clientWidth, H = wrap.clientHeight;
    const tall = H > W * 1.05;
    wrap.classList.toggle('tall', tall);
    const pts: [number, number][] = [];
    let TW: number, TH: number;
    if (tall) {
      const tileH = Math.max(80, Math.min(130, W * 0.3));
      const gap = tileH * 2.25;
      const pad = tileH * 0.9 + 10;
      track.style.setProperty('--tile', `${tileH}px`);
      // (antes de «Continuará…», un tramo más largo: ahí van las tres bolitas de «Lo que nos gusta»)
      const extra = tileH * 1.7;
      nodes.forEach((n, i) => {
        const x = W * SWAY[i], y = pad + i * gap + (i === nodes.length - 1 ? extra : 0);
        n.style.left = `${x}px`;
        n.style.top = `${y}px`;
        pts.push([x, y]);
      });
      TW = W;
      TH = pad * 2 + (nodes.length - 1) * gap + tileH + extra;
      track.style.width = '';
      track.style.height = `${TH}px`;
    } else {
      const tileH = Math.max(64, Math.min(120, H * 0.27));
      const gap = tileH * 2.4;
      const pad = Math.max(90, W * 0.18);
      track.style.setProperty('--tile', `${tileH}px`);
      nodes.forEach((n, i) => {
        const x = pad + i * gap + (i === nodes.length - 1 ? tileH * 1.4 : 0);
        const y = 20 + (H - 40 - tileH * 1.9) * WAVE[i] + tileH / 2;
        n.style.left = `${x}px`;
        n.style.top = `${y}px`;
        pts.push([x, y]);
      });
      TW = pad * 2 + (nodes.length - 1) * gap + tileH * 1.4;
      TH = H;
      track.style.width = `${TW}px`;
      track.style.height = '';
    }
    // Cada «conecta», a mitad de camino (por longitud, no por el parámetro de la curva: en vertical el tramo es casi
    // todo bajada y el punto medio de la curva caía pegado a la baldosa de salida)
    {
      const tl = tall ? Math.max(80, Math.min(130, W * 0.3)) : Math.max(64, Math.min(120, H * 0.27));
      const hw2 = tl * 0.72, hh2 = tl * 0.56;
      for (const mn of minis) {
        const [x0, y0] = pts[mn.after - 1], [x1, y1] = pts[mn.after];
        // Los mismos cuatro puntos de control que el tramo dibujado (ver seg, más abajo)
        const P = tall
          ? [[x0 + Math.sign(x1 - x0 || 1) * hw2, y0], [x1, y0], [x1, y0], [x1, y1 - hh2]]
          : (() => {
              const sx = x0 + hw2, ex = x1 - hw2, m = (sx + ex) / 2;
              return [[sx, y0], [m, y0], [m, y1], [ex, y1]];
            })();
        const at = (t: number) => {
          const u = 1 - t;
          const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
          return [a * P[0][0] + b * P[1][0] + c * P[2][0] + d * P[3][0], a * P[0][1] + b * P[1][1] + c * P[2][1] + d * P[3][1]];
        };
        const N = 48;
        const pt = [at(0)];
        const len = [0];
        for (let k = 1; k <= N; k++) {
          const q = at(k / N);
          len.push(len[k - 1] + Math.hypot(q[0] - pt[k - 1][0], q[1] - pt[k - 1][1]));
          pt.push(q);
        }
        // Justo a mitad del tramo, por longitud (si hay varias, juntas alrededor de la mitad, a unos 52 px una de otra)
        let k = 1;
        let f: number;
        const off = (mn.j - (mn.n - 1) / 2) * 52;
        if (tall) {
          // En vertical, a la vista: a mitad entre el pie de una baldosa y la cabeza de la siguiente
          const want = (y0 + tl * 0.5 + (y1 - tl * 0.5)) / 2 + off;
          while (k < N && pt[k][1] < want) k++;
          f = (want - pt[k - 1][1]) / Math.max(1e-6, pt[k][1] - pt[k - 1][1]);
        } else {
          const want = len[N] / 2 + off;
          while (k < N && len[k] < want) k++;
          f = (want - len[k - 1]) / Math.max(1e-6, len[k] - len[k - 1]);
        }
        // (en vertical, el rótulo al lado libre del punto: debajo le pasaba la línea que baja)
        mn.b.classList.toggle('side-r', tall && x1 >= x0);
        mn.b.classList.toggle('side-l', tall && x1 < x0);
        mn.b.style.left = `${pt[k - 1][0] + (pt[k][0] - pt[k - 1][0]) * f}px`;
        mn.b.style.top = `${pt[k - 1][1] + (pt[k][1] - pt[k - 1][1]) * f}px`;
      }
    }
    svg.setAttribute('width', String(TW));
    svg.setAttribute('height', String(TH));
    svg.setAttribute('viewBox', `0 0 ${TW} ${TH}`);
    // Cada tramo sale del lado de una baldosa y llega a la siguiente por arriba (en vertical) o por su lado (en
    // horizontal): así no pasa nunca por encima del rótulo, que va debajo de la baldosa
    const tile = parseFloat(track.style.getPropertyValue('--tile')) || 100;
    const hw = tile * 0.72, hh = tile * 0.56;
    const seg = (from: number, to: number) => {
      let d = '';
      for (let i = from + 1; i <= to; i++) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
        if (tall) {
          const sx = x0 + Math.sign(x1 - x0 || 1) * hw, ey = y1 - hh;
          d += ` M ${sx} ${y0} C ${x1} ${y0}, ${x1} ${y0}, ${x1} ${ey}`;
        } else {
          const sx = x0 + hw, ex = x1 - hw;
          const mx = (sx + ex) / 2;
          d += ` M ${sx} ${y0} C ${mx} ${y0}, ${mx} ${y1}, ${ex} ${y1}`;
        }
      }
      return d.trim();
    };
    const lit = Math.min(LEVELS.length - 1, Math.max(0, nextI));
    pathOff.setAttribute('d', seg(0, nodes.length - 1));
    pathOn.setAttribute('d', lit > 0 ? seg(0, lit) : '');
    // Con todo hecho, la vista va a «Continuará…» (el camino encendido llega hasta el último capítulo)
    const focus = pts[allDone ? nodes.length - 1 : lit];
    if (tall) wrap.scrollTop = Math.max(0, focus[1] - H * 0.45);
    else wrap.scrollLeft = Math.max(0, focus[0] - W / 2);
  };
  requestAnimationFrame(layout);
  window.addEventListener('resize', layout);
  // Al día: si hay una versión nueva descargada, se aplica aquí (en el mapa)
  tryApply();
}

/**
 * La ficha de un capítulo, a pantalla completa y con el aire de la home (antes, un panel que subía desde abajo): la
 * portada grande con su nombre, lo que lleva hecho, una frase de lo que viene, su vale si ya lo ha ganado y Jugar.
 */
function chapterSheet(id: number, save: SaveData, opts: MapOptions) {
  const lv = LEVELS[id - 1];
  const doneIt = save.levelsDone.includes(id);
  const kp = keepsakesFor(id);
  const found = kp.filter((k) => save.found?.includes(k.id)).length;
  const photos = memoriesFor(id);
  const o = el('div', 'screen cp-screen');
  const hero = el('header', 'cp-hero');
  const img = el('img', 'cp-cover') as HTMLImageElement;
  img.src = COVERS[id - 1];
  img.alt = '';
  const ht = el('div', 'cp-hero-txt');
  ht.append(el('div', 'cp-chip', `Capítulo ${id} · ${longDate(openDay(id - 1))}`), el('h1', 'cp-title', lv.name), el('p', 'cp-place', lv.place));
  hero.append(img, el('div', 'cp-shade'), ht);
  const back = el('button', 'cp-back', '‹');
  back.setAttribute('aria-label', 'Volver');
  const body = el('main', 'cp-body');
  // Cómo se juega (una frase, la de cada capítulo) y, debajo, lo que se lleva. La frase va arriba: abajo quedaba
  // tapada por el botón de Jugar en el móvil apaisado
  if (!doneIt) body.append(el('div', 'cp-kicker', 'De qué va'), el('p', 'cp-how', lv.how));
  body.append(el('div', 'cp-kicker', doneIt ? 'Lo que te llevaste' : 'Lo que te llevas'));
  const list = el('div', 'cp-list');
  const item = (icon: string, title: string, sub: string, cls = '') => {
    const r = el('div', 'cp-item ' + cls);
    r.append(el('div', 'cp-ico', icon), el('div', 'cp-item-txt', `<b>${title}</b><span>${sub}</span>`));
    list.append(r);
    return r;
  };
  const gift = GIFTS.find((g) => g.level === id && save.giftsUnlocked.includes(g.id));
  if (gift) {
    const ticket = el('div', 'wn-ticket cp-ticket');
    const stub = el('div', 'wn-stub');
    stub.append(el('div', 'wn-stub-icon', gift.icon), el('div', 'wn-stub-num', `Nº ${String(id).padStart(2, '0')}`));
    const main = el('div', 'wn-tmain');
    main.append(el('div', 'wn-tlabel', 'Tu vale regalo'), el('h2', 'wn-ttitle' + (gift.title.length > 55 ? ' long' : ''), gift.title), el('p', 'wn-tdesc', gift.description), el('div', 'wn-tredeem', gift.howToRedeem));
    const gp = giftPhoto(gift);
    if (gp) main.append(gp);
    main.append(saveVoucherBtn(gift));
    ticket.append(stub, main);
    list.append(ticket);
  } else if (GIFTS.some((g) => g.level === id)) {
    const r = item('♥', 'Un regalo de verdad', 'Se abre al terminar el capítulo', 'sealed');
    r.querySelector('.cp-ico')!.classList.add('seal');
  }
  if (photos.length) item('📸', `${shotsLabel(photos)} para tu álbum`, doneIt ? 'Ya están en el álbum' : 'De aquellos días: se guardan al terminar');
  if (kp.length) item('✨', `${kp.length} fotos escondidas`, `${found} de ${kp.length} encontradas · son polaroids que brillan por el escenario: búscalas`);
  if (doneIt) item('✓', 'Completado', 'Puedes volver a jugarlo cuando quieras', 'done');
  body.append(list);
  const play = el('button', 'hm-btn cp-play', doneIt ? 'Volver a jugar' : 'Jugar');
  const foot = el('div', 'cp-foot');
  foot.append(play);
  body.append(foot);
  const close = () => {
    o.classList.add('out');
    setTimeout(() => o.remove(), 220);
  };
  back.onclick = close;
  play.onclick = () => {
    o.remove();
    opts.onPlay(id);
  };
  o.append(hero, body, back);
  root.append(o);
}

function albumTab(body: HTMLElement, save: SaveData, test: boolean) {
  const done = new Set(save.levelsDone);
  const photos: Shot[] = MEMORIES.filter((m) => test || done.has(m.level));
  body.append(el('h3', 'ap-section', `Fotos · ${photos.length}/${MEMORIES.length}`));
  const grid = el('div', 'ap-grid');
  MEMORIES.forEach((m) => {
    const open = test || done.has(m.level);
    const card = el('button', 'ap-photo' + (open ? '' : ' locked'));
    if (open) {
      card.append(thumb(m), el('span', 'ap-photo-cap', m.caption));
      card.onclick = () => lightbox(photos, photos.indexOf(m));
    } else card.append(el('div', 'ap-photo-lock', `🔒<small>Capítulo ${m.level}</small>`));
    grid.append(card);
  });
  body.append(grid);
  const found = KEEPSAKES.filter((k) => save.found?.includes(k.id));
  const fShots: Shot[] = found.map((k) => ({ level: k.chapter, src: k.src, caption: k.caption }));
  body.append(el('h3', 'ap-section', `Fotos escondidas · ${found.length}/${KEEPSAKES.length}`));
  const g2 = el('div', 'ap-grid');
  KEEPSAKES.forEach((k) => {
    const card = el('button', 'ap-photo' + (save.found?.includes(k.id) ? '' : ' locked'));
    if (save.found?.includes(k.id)) {
      const sh = fShots[found.indexOf(k)];
      card.append(thumb(sh), el('span', 'ap-photo-cap', k.caption));
      card.onclick = () => lightbox(fShots, fShots.indexOf(sh));
    } else card.append(el('div', 'ap-photo-lock', `✨<small>Escondido en el capítulo ${k.chapter}</small>`));
    g2.append(card);
  });
  body.append(g2);
}

/** «3 fotos», «3 fotos y un vídeo», «1 foto»… (lo del álbum de cada capítulo). */
function shotsLabel(list: Shot[]) {
  const v = list.filter((m) => m.video).length, f = list.length - v;
  // (en palabras cuando es uno: «una foto y un vídeo»; antes mezclaba «1 foto y un vídeo»)
  const fs = f === 1 ? 'una foto' : `${f} fotos`, vs = v === 1 ? 'un vídeo' : `${v} vídeos`;
  return f && v ? `${fs} y ${vs}` : v ? vs : fs;
}

function thumb(m: Shot) {
  if (m.chat) {
    const c = el('div', 'mini-chat');
    for (const msg of m.chat.slice(0, 4)) c.append(el('div', 'bubble' + (msg.me ? ' me' : ''), `<span class="bt">${msg.text}</span>`));
    return c;
  }
  if (!m.src) return el('div', 'ap-photo-lock', '📷<small>Foto pendiente</small>');
  const img = el('img', m.sticker ? 'sticker-img' : '') as HTMLImageElement;
  img.src = m.src;
  img.alt = m.caption;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.draggable = false;
  if (m.video) {
    const w = el('div', 'vid-thumb');
    w.append(img, el('span', 'wn-play', '▶'));
    return w;
  }
  return img;
}

/** Ajustes: sonido, cómo se juega y, en modo prueba, borrar el progreso. */
function settingsSheet(opts: MapOptions) {
  sheet((b, close) => {
    b.append(el('h2', '', 'Ajustes'));
    const sound = el('button', 'ap-setting', '');
    const paint = () => (sound.innerHTML = `<span>🔊 Sonido</span><i class="ap-switch${audio.muted ? '' : ' on'}"></i>`);
    paint();
    sound.onclick = () => {
      audio.unlock();
      audio.setMuted(!audio.muted);
      paint();
    };
    const help = el('button', 'ap-setting', '<span>❓ Cómo se juega</span><span class="ap-st go">›</span>');
    help.onclick = () => {
      close();
      setTimeout(howToPlay, 280);
    };
    b.append(sound, help);
    if (opts.test) {
      const reset = el('button', 'ap-setting danger', '<span>🗑️ Borrar el progreso guardado</span>');
      let armed = false;
      reset.onclick = () => {
        if (!armed) {
          armed = true;
          reset.innerHTML = '<span>¿Seguro? Toca otra vez para borrarlo todo</span>';
          return;
        }
        close();
        opts.onReset();
      };
      b.append(reset, el('p', 'ap-note', 'Modo prueba: cinco toques en «De Gas» en la portada para quitarlo.'));
    }
    // La versión que tiene (para saber, si algo no cuadra, si está al día)
    const when = /^\d+$/.test(BUILD) ? new Date(Number(BUILD)) : null;
    const stamp = when ? `${when.getDate()} ${MONTHS[when.getMonth()].slice(0, 3)}, ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}` : BUILD;
    b.append(el('p', 'ap-note ap-version', `Versión del ${stamp}`));
    // Si la vez anterior se cerró a medias, hasta dónde llegó (para saber dónde falla en el móvil)
    const prev = previousTrail();
    if (prev.length) {
      const d = el('details', 'ap-trail');
      d.append(el('summary', '', 'Último arranque'), el('pre', '', prev.join('\n')));
      b.append(d);
    }
  });
}

/** Los controles, con dibujitos: se abre desde ajustes y desde la pausa. */
export function howToPlay() {
  sheet((b) => {
    b.append(el('h2', '', 'Cómo se juega'));
    const rows: [string, string, string][] = [
      ['👈', 'Andar', 'Pon el pulgar en la mitad izquierda y deslízalo. No hace falta llegar al borde para correr.'],
      ['👉', 'Mirar', 'Arrastra en la mitad derecha para girar la cámara.'],
      ['🔵', 'Acción', 'Cuando hay algo que hacer, aparece un botón azul abajo a la derecha.'],
      ['✦', 'Qué hacer', 'Mira alrededor y escucha a la gente: lo irás descubriendo.'],
      ['✨', 'Recuerdos escondidos', 'En cada capítulo hay polaroids escondidas que brillan: acércate y van a tu álbum.'],
      ['❚❚', 'Pausa', 'El botón de arriba a la derecha para el juego.'],
    ];
    const l = el('div', 'ap-help');
    for (const [i, t, d] of rows) l.append(el('div', 'ap-help-row', `<span class="ap-help-i">${i}</span><div><b>${t}</b><span>${d}</span></div>`));
    b.append(l);
  });
}


/** Quita tildes y espacios para comparar respuestas (la Ñ se respeta). */
function norm(t: string) {
  return t
    .toUpperCase()
    .replace(/Ñ/g, '\u0001')
    .normalize('NFD')
    .replace(/[\u0300-\u036f\s]/g, '')
    .replace(/\u0001/g, 'Ñ');
}

/** Crucigrama de verdad antes de la carta: casillas cruzadas, y las del círculo forman el mensaje. */
/**
 * Comparte el resultado de un juego con Marc: abre el menú de compartir del iPhone (WhatsApp, Mensajes…) con una
 * tarjeta en imagen y el texto. Sin menú de compartir, lo copia para pegarlo.
 */
export async function shareWithMarc(icon: string, title: string, line: string) {
  const text = `${icon} ${title}\n${line}\n— Para Azul 💙`;
  let file: File | null = null;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1080;
    const g = c.getContext('2d')!;
    const bg = g.createLinearGradient(0, 0, 0, 1080);
    bg.addColorStop(0, '#27406a');
    bg.addColorStop(1, '#141a33');
    g.fillStyle = bg;
    g.fillRect(0, 0, 1080, 1080);
    g.fillStyle = '#fbf5e6';
    g.beginPath();
    g.roundRect(90, 150, 900, 780, 48);
    g.fill();
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = '150px system-ui, sans-serif';
    g.fillText(icon, 540, 360);
    g.fillStyle = '#2f2210';
    g.font = '600 70px Georgia, "Times New Roman", serif';
    g.fillText(title, 540, 480, 820);
    g.fillStyle = '#4a3a26';
    g.font = '600 46px -apple-system, system-ui, sans-serif';
    // (la frase, en varias líneas)
    const words = line.split(' ');
    let row = '';
    let y = 590;
    for (const w of words) {
      const t = row ? `${row} ${w}` : w;
      if (g.measureText(t).width > 780 && row) {
        g.fillText(row, 540, y);
        row = w;
        y += 62;
      } else row = t;
    }
    if (row) g.fillText(row, 540, y);
    g.fillStyle = '#b4632f';
    g.font = 'italic 600 44px Georgia, serif';
    g.fillText('Para Azul 💙', 540, 870);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
    if (blob) file = new File([blob], 'para-azul.png', { type: 'image/png' });
  } catch {
    file = null;
  }
  try {
    if (file && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text });
      return;
    }
    if (navigator.share) {
      await navigator.share({ text });
      return;
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('Copiado: pégaselo a Marc por WhatsApp');
  } catch {
    toast(text);
  }
}

export function crossword(onSolved: () => void, onBack: () => void, doneLabel = 'Abrir la carta 💌') {
  clearScreens();
  const o = el('div', 'screen crossword-screen');
  const card = el('div', 'letter crossword');
  card.append(sticker(STICKERS.juzgamos, 'cw-sticker'), el('h2', '', CROSSWORD.title), el('p', 'cw-intro', CROSSWORD.intro));
  const hidden = el('div', 'cw-hidden');
  const slots: HTMLElement[] = [];
  for (const ch of CROSSWORD.hidden) {
    const sl = el('span', ch === ' ' ? 'gap' : 'slot', ch === ' ' ? '' : '?');
    if (ch !== ' ') slots.push(sl);
    hidden.append(sl);
  }
  const clues = CROSSWORD.clues;
  // Numeración clásica: por orden de lectura de las casillas donde empieza alguna palabra
  const starts = [...new Set(clues.map((c) => c.row * 100 + c.col))].sort((x, y) => x - y);
  const num = (c: CrossClue) => starts.indexOf(c.row * 100 + c.col) + 1;
  const cellsOf = (c: CrossClue) => [...c.answer].map((_, k) => (c.dir === 'A' ? [c.row, c.col + k] : [c.row + k, c.col]) as [number, number]);
  const key = (r: number, c: number) => r * 100 + c;
  const cells = new Map<number, { div: HTMLElement; ch: string; words: number[]; val: string; mark: boolean }>();
  const grid = el('div', 'cw-grid');
  grid.style.setProperty('--cols', String(CROSSWORD.cols));
  grid.style.setProperty('--rows', String(CROSSWORD.rows));
  clues.forEach((c, wi) =>
    cellsOf(c).forEach(([r, col], k) => {
      let cell = cells.get(key(r, col));
      if (!cell) {
        const div = el('div', 'cw-c');
        div.style.gridRow = String(r + 1);
        div.style.gridColumn = String(col + 1);
        grid.append(div);
        cell = { div, ch: c.answer[k], words: [], val: '', mark: false };
        cells.set(key(r, col), cell);
      }
      cell.words.push(wi);
      if (k === c.mark) {
        cell.mark = true;
        cell.div.classList.add('mark');
      }
    }),
  );
  for (const n of starts) {
    const c = cells.get(n)!;
    c.div.append(el('i', 'cw-n', String(starts.indexOf(n) + 1)));
  }
  for (const c of cells.values()) c.div.append(el('b', 'cw-v'));
  const bar = el('div', 'cw-bar');
  const input = el('input', 'cw-key') as HTMLInputElement;
  input.autocapitalize = 'characters';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', 'Escribe aquí');
  const list = el('div', 'cw-list');
  const items: HTMLElement[] = [];
  for (const dir of ['A', 'D'] as const) {
    const col = el('div', 'cw-col', `<h3>${dir === 'A' ? 'Horizontales' : 'Verticales'}</h3>`);
    clues
      .map((c, i) => ({ c, i }))
      .filter((x) => x.c.dir === dir)
      .sort((x, y) => num(x.c) - num(y.c))
      .forEach(({ c, i }) => {
        const it = el('button', 'cw-item', `<b>${num(c)}</b> ${c.clue} <small>(${c.answer.length})</small>`);
        it.onclick = () => select(i, 0);
        items[i] = it;
        col.append(it);
      });
    list.append(col);
  }
  const solved = new Set<number>();
  let cur = 0;
  let pos = 0;
  const paint = () => {
    for (const c of cells.values()) {
      c.div.classList.remove('sel', 'cur');
      (c.div.querySelector('.cw-v') as HTMLElement).textContent = c.val;
    }
    cellsOf(clues[cur]).forEach(([r, c], k) => {
      const cell = cells.get(key(r, c))!;
      cell.div.classList.add('sel');
      if (k === pos) cell.div.classList.add('cur');
    });
    items.forEach((it, i) => it.classList.toggle('on', i === cur));
    const c = clues[cur];
    bar.innerHTML = `<b>${num(c)} ${c.dir === 'A' ? '→' : '↓'}</b> ${c.clue}`;
  };
  const select = (wi: number, k: number) => {
    cur = wi;
    pos = Math.max(0, Math.min(clues[wi].answer.length - 1, k));
    paint();
    input.focus({ preventScroll: true });
  };
  for (const [k, cell] of cells) {
    cell.div.onclick = () => {
      const r = Math.floor(k / 100);
      const c = k % 100;
      // Si la casilla es de dos palabras, tocarla otra vez cambia de sentido
      const opts = cell.words;
      const wi = opts.includes(cur) && opts.length > 1 && cellsOf(clues[cur]).some(([rr, cc], j) => rr === r && cc === c && j === pos) ? opts.find((w) => w !== cur)! : opts.includes(cur) ? cur : opts[0];
      const idx = cellsOf(clues[wi]).findIndex(([rr, cc]) => rr === r && cc === c);
      select(wi, idx);
    };
  }
  const check = () => {
    clues.forEach((c, wi) => {
      if (solved.has(wi)) return;
      const ok = cellsOf(c).every(([r, col], k) => cells.get(key(r, col))!.val === c.answer[k]);
      if (!ok) return;
      solved.add(wi);
      cellsOf(c).forEach(([r, col]) => cells.get(key(r, col))!.div.classList.add('ok'));
      items[wi].classList.add('ok');
      if (c.hiddenIdx >= 0) {
        slots[c.hiddenIdx].textContent = c.answer[c.mark];
        slots[c.hiddenIdx].classList.add('on');
      }
      audio.chime(solved.size % 8);
      vibrate(30);
    });
    if (solved.size === clues.length) {
      input.blur();
      audio.fanfare();
      hidden.classList.add('done');
      finish.hidden = false;
      share.hidden = false;
      // (al acabar, un solo «volver»: el del pie sobraba)
      back.remove();
      toast(CROSSWORD.solved);
    }
  };
  const write = (ch: string) => {
    const [r, c] = cellsOf(clues[cur])[pos];
    const cell = cells.get(key(r, c))!;
    if (!cell.div.classList.contains('ok')) cell.val = ch;
    audio.talk();
    if (pos < clues[cur].answer.length - 1) pos++;
    paint();
    check();
  };
  input.oninput = () => {
    const v = norm(input.value);
    input.value = '';
    for (const ch of v) if (/[A-ZÑ]/.test(ch)) write(ch);
  };
  input.onkeydown = (e) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const [r, c] = cellsOf(clues[cur])[pos];
      const cell = cells.get(key(r, c))!;
      if (cell.val && !cell.div.classList.contains('ok')) cell.val = '';
      else if (pos > 0) {
        pos--;
        const [r2, c2] = cellsOf(clues[cur])[pos];
        const c2c = cells.get(key(r2, c2))!;
        if (!c2c.div.classList.contains('ok')) c2c.val = '';
      }
      paint();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') select(cur, pos + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') select(cur, pos - 1);
  };
  const hint = el('button', 'cw-hint', '💡 Pista');
  hint.onclick = () => {
    // Pone la primera letra que falte o esté mal de la palabra elegida
    const c = clues[cur];
    const k = cellsOf(c).findIndex(([r, col], j) => cells.get(key(r, col))!.val !== c.answer[j]);
    if (k < 0) return;
    pos = k;
    hints++;
    write(c.answer[k]);
  };
  let hints = 0;
  const finish = el('button', 'link-btn', doneLabel === '¡Hecho! 💙' ? 'Volver al mapa' : doneLabel);
  finish.hidden = true;
  finish.onclick = onSolved;
  const share = el('button', 'big-btn pz-share', '📤 Compartir con Marc');
  share.hidden = true;
  share.onclick = () => shareWithMarc('✏️', CROSSWORD.title, `Resuelto: ${CROSSWORD.hidden} 💙 ${hints === 0 ? 'Sin pedir ni una pista.' : `Con ${hints} ${hints === 1 ? 'pista' : 'pistas'}.`}`);
  const tools = el('div', 'cw-tools');
  tools.append(bar, hint);
  card.append(hidden, tools, grid, input, list);
  const back = el('button', 'link-btn', 'Volver');
  back.onclick = onBack;
  o.append(card, share, finish, back);
  root.append(o);
  paint();
}

function sticker(src: string, cls: string) {
  const i = el('img', 'sticker ' + cls) as HTMLImageElement;
  i.src = src;
  i.alt = '';
  i.draggable = false;
  return i;
}

/** Al acabar un capítulo: sus fotos caen sobre la mesa y pasan al álbum. */

/** Confeti de papel por CSS sobre la interfaz. */
export function cssConfetti(parent: HTMLElement, n = 70) {
  const colors = ['#d7263d', '#f4d35e', '#1b998b', '#2e86ab', '#ffffff', '#e2547a'];
  for (let i = 0; i < n; i++) {
    const c = el('i', 'confetto');
    c.style.left = `${50 + (Math.random() - 0.5) * 30}%`;
    c.style.background = colors[i % colors.length];
    c.style.setProperty('--dx', `${(Math.random() - 0.5) * 110}vw`);
    c.style.setProperty('--dy', `${-30 - Math.random() * 45}vh`);
    c.style.setProperty('--r', `${Math.random() * 1080 - 540}deg`);
    c.style.animationDelay = `${Math.random() * 0.15}s`;
    c.style.animationDuration = `${1.8 + Math.random() * 1.4}s`;
    parent.append(c);
  }
}

/** Rótulo de capítulo a pantalla completa que se desvanece (tapa también la carga de la escena). */
/** Rótulo del capítulo. Tapa la pantalla mientras el capítulo se monta y compila; se va cuando pasan 2 s y está listo. */
export interface ChapterLoading {
  /** 0-1 y qué se está preparando. */
  progress(p: number, label?: string): void;
  /** Todo listo: el rótulo se va (sin bajar de un mínimo en pantalla, para que se lea). */
  done(): void;
}

/**
 * Rótulo del capítulo y pantalla de carga a la vez: el título y una barra que se llena mientras se monta el
 * escenario, se descodifica la canción y se preparan los shaders. Se va cuando el capítulo ya corre fluido.
 */
export function chapterCard(n: number): ChapterLoading {
  const lv = LEVELS[n - 1];
  const c = el('div', 'chapter-card');
  const bar = el('div', 'cc-bar');
  const fill = el('div', 'cc-fill');
  bar.append(fill);
  const label = el('div', 'cc-label', 'Preparando…');
  const load = el('div', 'cc-load');
  load.append(bar, label);
  // Su portada de fondo (la del menú), el número, el nombre y dónde y cuándo pasó
  const img = el('img', 'cc-cover') as HTMLImageElement;
  img.src = COVERS[n - 1];
  img.alt = '';
  c.append(img, el('div', 'cc-shade'), el('div', 'num', `Capítulo ${n}`), el('h1', '', lv.name), el('div', 'place', lv.place), load);
  root.append(c);
  const t0 = performance.now();
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    fill.style.transform = 'scaleX(1)';
    label.textContent = '¡A jugar!';
    c.classList.add('ready');
    setTimeout(() => c.classList.add('out'), 260);
    setTimeout(() => c.remove(), 1000);
  };
  // Por si algo falla al montar el capítulo, el rótulo nunca se queda más de 15 s
  setTimeout(close, 15000);
  return {
    progress(p, text) {
      fill.style.transform = `scaleX(${Math.max(0.04, Math.min(1, p))})`;
      if (text) label.textContent = text;
    },
    done() {
      setTimeout(close, Math.max(0, 1800 - (performance.now() - t0)));
    },
  };
}

/** Fundido a negro y vuelta (transiciones entre momentos de la historia). */
export function fadeFlash(mid: () => void, hold = 300) {
  const f = el('div', 'fade');
  root.append(f);
  requestAnimationFrame(() => f.classList.add('on'));
  const e = epoch;
  setTimeout(() => {
    if (e === epoch) mid();
    setTimeout(() => {
      f.classList.remove('on');
      setTimeout(() => f.remove(), 500);
    }, hold);
  }, 450);
}

export function toast(text: string) {
  const t = el('div', 'toast', text);
  root.append(t);
  setTimeout(() => t.remove(), 1900);
}

/**
 * Onomatopeya de tebeo («¡SPLASH!», «¡PAF!») que salta en la parte de arriba-centro, girada, con su estallido
 * detrás, y se va. Solo en los capítulos de cómic.
 */
export function comicWord(text: string, kind: string) {
  // (los globos de onomatopeya con puntas, quitados de todos los niveles: Marc dice que solo molestan)
  if (!SHOW_POW) return;
  root.querySelectorAll('.pow').forEach((n) => n.remove());
  const w = el('div', `pow pow-${kind}`);
  w.append(el('span', '', text));
  const W = window.innerWidth, H = window.innerHeight;
  // Donde no tape un bocadillo, el diálogo ni un panel (antes caía encima del «¡Sienta!» de Gas en el parque)
  const busy = [...root.querySelectorAll('.bark, .trick-say, .dialogue, .gauge, .side-panel, .objective, .kp-pop, .rhythm')]
    .map((n) => n.getBoundingClientRect())
    .filter((r) => r.width > 4 && r.height > 4);
  const hw = Math.min(150, W * 0.3), hh = 50;
  let x = W / 2, y = H * 0.36;
  for (let i = 0; i < 12; i++) {
    const cx = W * (0.5 + (Math.random() - 0.5) * (i < 6 ? 0.36 : 0.6));
    const cy = H * (i < 6 ? 0.3 + Math.random() * 0.12 : 0.22 + Math.random() * 0.4);
    x = cx;
    y = cy;
    if (!busy.some((r) => cx + hw > r.left && cx - hw < r.right && cy + hh > r.top && cy - hh < r.bottom)) break;
  }
  w.style.left = `${x}px`;
  w.style.top = `${y}px`;
  w.style.setProperty('--rot', `${(Math.random() - 0.5) * 22}deg`);
  root.append(w);
  setTimeout(() => w.remove(), 1100);
}

let barkEnd = 0;
let barkRaf = 0;
let castChapter = 1;
/** En el cap. 3: ¿ya ha salido el chat del mote («Porque Gas???», en la cabaña)? Antes, Marc y Margaux. */
let gasNamed = true;
/** El capítulo que se juega: decide cómo se llaman los dos en pantalla. */
export function setCastChapter(n: number) {
  castChapter = n;
  gasNamed = n !== 3;
}
/** El cap. 4 lo llama justo después del chat del mote (y al saltar de fase en el modo prueba). */
export const setGasNamed = (v = true) => void (gasNamed = v);
/**
 * Hasta que se descubre el mote, al principio del cap. 4, son Marc y Margaux; desde entonces, Gas y Azul (21 nov).
 * Los textos usan uno u otro nombre según dónde se escribieron: lo que se ve lo decide esto.
 */
export function shownName(who: string) {
  const early = castChapter <= 2 || (castChapter === 3 && !gasNamed);
  if (/^(Azul|Margaux)$/.test(who)) return early ? 'Margaux' : 'Azul';
  if (/^(Gas|Marc)$/.test(who)) return early ? 'Marc' : 'Gas';
  return who;
}

const SHOW_POW = false;

/** Lo que ocupa arriba la isla o la muesca del iPhone (env(safe-area-inset-top)), en px. */
let safeTopPx = -1;
function safeTop() {
  if (safeTopPx < 0) {
    const probe = el('div');
    probe.style.cssText = 'position:fixed;top:0;height:env(safe-area-inset-top);visibility:hidden;pointer-events:none';
    document.body.append(probe);
    safeTopPx = probe.offsetHeight;
    probe.remove();
    // (al girar el móvil cambia: se vuelve a medir)
    window.addEventListener('resize', () => (safeTopPx = -1), { once: true });
  }
  return safeTopPx;
}

/** Una frase al andar: bocadillo sobre quien habla (o arriba, si no se le ve). No para nada ni recoge toques. */
export function bark(who: string, text: string, side?: 'l' | 'r', waited = 0) {
  // (los mensajes de móvil sueltos, el bocadillo verde con 📱, no salen en ningún nivel: los chats van en el móvil)
  if (text.startsWith('(WhatsApp) ') || text.startsWith('📱')) return;
  // Con un diálogo abierto, el comentario espera a que acabe (salían los dos a la vez, uno encima del otro)
  if (root.querySelector('.dialogue')) {
    if (waited < 8000) later(() => bark(who, text, side, waited + 300), 300);
    return;
  }
  root.querySelectorAll('.bark').forEach((n) => n.remove());
  cancelAnimationFrame(barkRaf);
  const wa = text.startsWith('(WhatsApp) ');
  const body = wa ? text.slice(11) : text;
  const t = el('div', 'bark ' + whoClass(who) + (wa ? ' wa' : ''));
  t.append(el('b', '', wa ? `📱 ${shownName(who)}` : shownName(who)), el('span', '', body));
  root.append(t);
  barkEnd = performance.now() + 2100 + Math.min(2400, body.length * 55);
  let bx = NaN, by = NaN, bt = performance.now(), logged = false;
  const place = () => {
    if (!t.isConnected) return;
    const left = barkEnd - performance.now();
    if (left <= 0) return void t.remove();
    t.style.opacity = String(Math.min(1, left / 300));
    const at = wa ? null : speakerAt(who);
    const W = window.innerWidth;
    const logB = (window as unknown as { __speechLog?: unknown[] }).__speechLog;
    if (logB && !logged && (logged = true)) logB.push({ bark: 1, who, text: body.slice(0, 40), at: at ? (at.off ? 'off' : 'on') : 'none' });
    if (at && at.below) {
      // Conduciendo: pegado al vehículo, a su lado y a la altura de la carrocería, con el rabito hacia el asiento de
      // quien habla (ni encima del coche ni lejos: la carretera de delante, despejada)
      const w = t.offsetWidth, h = t.offsetHeight, H = window.innerHeight;
      const sd = side ?? at.side ?? 'r';
      const gap = 34; // del asiento al borde del coche, más un respiro
      const want = sd === 'l' ? at.x - gap - w : at.x + gap;
      const left = Math.min(Math.max(want, 8), W - w - 8);
      t.style.left = `${left}px`;
      t.style.top = `${Math.min(Math.max(at.y + 6 - h / 2, 70), H - h - 10)}px`;
      t.style.setProperty('--tail-y', `${Math.min(h - 12, Math.max(12, at.y + 6 - (Math.min(Math.max(at.y + 6 - h / 2, 70), H - h - 10))))}px`);
      t.classList.remove('to-l', 'to-r');
      t.classList.add('anchored', 'below', sd === 'l' ? 'to-r' : 'to-l');
    } else if (at) {
      t.classList.remove('below');
      const w = t.offsetWidth, h = t.offsetHeight, H = window.innerHeight;
      // De lado (dos que hablan uno junto al otro, como en el coche): el globo se abre hacia su lado y el rabito
      // apunta a quien habla. Si no se le ve, se queda en el borde de su lado (nunca en medio, sin dueño)
      const sd = side ?? at.side;
      const want = sd === 'l' ? at.x - w + 30 : sd === 'r' ? at.x - 30 : at.x - w / 2;
      const tx = Math.min(Math.max(want, 10), W - w - 10);
      const topMin = 70 + safeTop();
      let ty = at.y - h - 16, up = false;
      if (ty < topMin) {
        if (at.y + 16 + h <= H - 10 && at.y > -40) {
          ty = Math.max(at.y + 16, topMin);
          up = true;
        } else ty = topMin;
      }
      ty = Math.min(ty, H - h - 10);
      const now = performance.now();
      const k = isNaN(bx) ? 1 : Math.min(1, (now - bt) / 1000 * 14);
      bt = now;
      bx = isNaN(bx) ? tx : bx + (tx - bx) * k;
      by = isNaN(by) ? ty : by + (ty - by) * k;
      t.style.left = `${bx.toFixed(1)}px`;
      t.style.top = `${by.toFixed(1)}px`;
      t.style.setProperty('--tail-x', `${Math.min(w - 16, Math.max(16, at.x - bx))}px`);
      t.classList.add('anchored');
      t.classList.toggle('tail-up', up);
    } else {
      t.style.left = `${(W - t.offsetWidth) / 2}px`;
      t.style.top = 'calc(env(safe-area-inset-top) + 76px)';
      t.classList.remove('anchored', 'tail-up');
    }
    barkRaf = requestAnimationFrame(place);
  };
  place();
  // (la pestaña oculta no pinta: que no se quede para siempre)
  setTimeout(() => t.remove(), 5000);
}

/** Has encontrado un recuerdo: la polaroid cae arriba unos segundos y se va al álbum. El juego sigue. */
export function keepsakePop(k: Keepsake, found: number, total: number) {
  root.querySelectorAll('.kp-pop').forEach((n) => n.remove());
  // Un aviso pequeño arriba (se está jugando, a veces conduciendo): la foto entera se ve luego en el álbum
  const o = el('div', 'kp-pop');
  let thumb: HTMLElement;
  if (k.src) {
    const img = el('img', 'kp-thumb') as HTMLImageElement;
    img.src = k.src;
    img.alt = '';
    thumb = img;
  } else thumb = el('div', 'kp-thumb', '📷');
  const txt = el('div', 'kp-text');
  // (solo la foto y la cuenta: nada de frases)
  const left = total - found;
  txt.append(el('b', '', `📷 ${found}/${total}`), el('span', '', left ? `Te ${left === 1 ? 'falta 1' : `faltan ${left}`}` : '¡Todas!'));
  o.append(thumb, txt);
  root.append(o);
  setTimeout(() => o.classList.add('out'), 3600);
  setTimeout(() => o.remove(), 4100);
}

let cancelDialogue: (() => void) | null = null;
/** Cierra el diálogo abierto sin ejecutar su continuación (modo prueba). */
export function closeDialogue() {
  cancelDialogue?.();
  cancelDialogue = null;
}

// Cada vez que se entra o se sale de un capítulo cambia la "época": los temporizadores
// del capítulo anterior que sigan pendientes ya no hacen nada (ni diálogos sueltos en el mapa
// ni capítulos que se completan solos).
let epoch = 0;
export function newEpoch() {
  epoch++;
  root.querySelectorAll('.gauge, .phone-overlay, .fade, .toast').forEach((n) => n.remove());
}
/** Mientras carga el capítulo y vuela el mapa del principio, lo que el capítulo programa espera (no avanza a escondidas). */
export const laterHold = { on: false };
/** setTimeout que no se dispara si mientras tanto se ha salido del capítulo (y espera mientras `laterHold`). */
export function later(fn: () => void, ms: number) {
  const e = epoch;
  const fire = () => {
    if (e !== epoch) return;
    if (laterHold.on) return void window.setTimeout(fire, 200);
    fn();
  };
  return window.setTimeout(fire, ms);
}

/** Dónde está en pantalla la cabeza de quien habla (en píxeles), o null si no se le ve. Lo pone main.ts. */
/** Quién habla ahora mismo en un globo (para que la cámara le busque si no se le ve). Lo lee main.ts. */
export const talkingNow: { who: string | null } = { who: null };
let speakerAt: (who: string) => { x: number; y: number; side?: 'l' | 'r'; below?: boolean; off?: boolean } | null = () => null;
export function setSpeakerResolver(fn: typeof speakerAt) {
  speakerAt = fn;
}

const whoClass = (who: string) =>
  who === 'Narrador' ? 'who-narr' : /^(Azul|Margaux)$/.test(who) ? 'who-azul' : /^(Gas|Marc)$/.test(who) ? 'who-gas' : 'who-other';

/**
 * Muestra una secuencia de líneas con efecto máquina de escribir. Toca en cualquier sitio para avanzar.
 * El narrador habla en la caja de abajo; los personajes que se ven en pantalla, en un bocadillo sobre la cabeza.
 */
export function dialogue(lines: Line[], onDone: () => void) {
  closeDialogue();
  // (el comentario suelto que hubiera, fuera: el diálogo manda)
  root.querySelectorAll('.bark').forEach((n) => n.remove());
  const box = el('div', 'dialogue');
  const who = el('div', 'who');
  const text = el('div', 'text');
  box.append(who, text, el('div', 'next', '▼'));
  const catcher = el('div', 'dialogue-catch');
  root.append(catcher, box);
  let i = 0;
  let shown = 0;
  let timer = 0;
  let raf = 0;
  // Las líneas que empiezan por «(WhatsApp)» se pintan como un mensaje del móvil
  const WA = '(WhatsApp) ';
  const body = (ln: Line) => (ln.text.startsWith(WA) ? ln.text.slice(WA.length) : ln.text);
  // Coloca el bocadillo junto a la cabeza de quien habla, sin salirse de la pantalla. Los personajes hablan
  // SIEMPRE en globo (la caja de abajo es solo del narrador): si no se le ve, el globo se queda en el borde, de su
  // lado; si no hay nadie a quien pegarlo, arriba. Se mueve suave (sin saltos) y no cambia de tamaño al escribirse
  let cx = NaN, cy = NaN, ct = NaN, lastT = 0, lastWho = '', lineAt = 0, lateFor = -1;
  const place = () => {
    raf = requestAnimationFrame(place);
    const ln = lines[i];
    if (!ln) return;
    const speech = ln.who !== 'Narrador' && !ln.text.startsWith(WA);
    if (!speech) {
      talkingNow.who = null;
      box.classList.remove('speech', 'tail-up', 'notail');
      return;
    }
    talkingNow.who = ln.who;
    box.classList.add('speech');
    const at = speakerAt(ln.who);
    const W = window.innerWidth, H = window.innerHeight;
    const w = box.offsetWidth, h = box.offsetHeight;
    const topMin = 10 + safeTop(), botMax = H - h - 10;
    let tx: number, ty: number, tail: number, up = false;
    if (!at) {
      box.classList.add('notail');
      tx = (W - w) / 2;
      ty = topMin + 56;
      tail = w / 2;
    } else {
      box.classList.remove('notail');
      tx = Math.min(Math.max(at.x - w / 2, 12), W - w - 12);
      ty = at.y - h - 20;
      // Si no cabe encima (la cabeza pegada arriba o por encima de la pantalla), debajo, con el rabito hacia arriba
      if (ty < topMin) {
        if (at.y + 20 + h <= H - 10 && at.y > -40) {
          ty = Math.max(at.y + 20, topMin);
          up = true;
        } else ty = topMin;
      }
      ty = Math.min(ty, botMax);
      tail = Math.min(Math.max(at.x - tx, 26), w - 26);
    }
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    // (modo prueba: quién habla y dónde ha ido su globo, para revisar todos los capítulos de una pasada)
    const logS = (window as unknown as { __speechLog?: unknown[] }).__speechLog;
    if (logS && (ln.who !== lastWho || isNaN(cx))) logS.push({ who: ln.who, text: ln.text.slice(0, 40), at: at ? (at.off ? 'off' : 'on') : 'none' });
    // (y otra vez al segundo: la cámara ya ha tenido tiempo de buscar a quien habla)
    if (logS && lineAt && now - lineAt > 1000 && lateFor !== i) {
      lateFor = i;
      logS.push({ late: 1, who: ln.who, text: ln.text.slice(0, 40), at: at ? (at.off ? 'off' : 'on') : 'none' });
    }
    // Nuevo que habla: el globo aparece ya en su sitio; el mismo: lo sigue sin tirones
    if (ln.who !== lastWho || isNaN(cx)) {
      cx = tx;
      cy = ty;
      ct = tail;
      lastWho = ln.who;
    } else {
      const k = Math.min(1, dt * 14);
      cx += (tx - cx) * k;
      cy += (ty - cy) * k;
      ct += (tail - ct) * k;
    }
    box.classList.toggle('tail-up', up);
    box.style.setProperty('--bx', `${cx.toFixed(1)}px`);
    box.style.setProperty('--by', `${cy.toFixed(1)}px`);
    box.style.setProperty('--tail', `${ct.toFixed(1)}px`);
  };
  const show = () => {
    const ln = lines[i];
    lineAt = performance.now();
    const wa = ln.text.startsWith(WA);
    box.className = `dialogue ${whoClass(ln.who)}` + (wa ? ' wa' : '');
    who.textContent = wa ? `📱 ${shownName(ln.who)}` : shownName(ln.who);
    const full = body(ln);
    shown = 0;
    // (lo que falta por escribir ya ocupa su sitio, invisible: el globo no crece ni se mueve mientras se escribe)
    const typed = document.createTextNode('');
    const rest = el('span', 'ghost');
    rest.textContent = full;
    text.replaceChildren(typed, rest);
    clearInterval(timer);
    timer = window.setInterval(() => {
      shown++;
      typed.data = full.slice(0, shown);
      rest.textContent = full.slice(shown);
      if (shown % 3 === 0) audio.talk();
      if (shown >= full.length) clearInterval(timer);
    }, 22);
  };
  const advance = () => {
    // Un segundo toque que llega cuando el diálogo ya ha terminado no hace nada
    if (i >= lines.length) return;
    const full = body(lines[i]);
    if (shown < full.length) {
      shown = full.length;
      text.textContent = full;
      clearInterval(timer);
      return;
    }
    i++;
    if (i >= lines.length) {
      cancel();
      onDone();
    } else show();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') advance();
  };
  box.onpointerdown = catcher.onpointerdown = (e) => {
    e.stopPropagation();
    advance();
  };
  const cancel = () => {
    clearInterval(timer);
    cancelAnimationFrame(raf);
    talkingNow.who = null;
    box.remove();
    catcher.remove();
    window.removeEventListener('keydown', onKey);
    if (cancelDialogue === cancel) cancelDialogue = null;
  };
  cancelDialogue = cancel;
  window.addEventListener('keydown', onKey);
  show();
  place();
}

export interface GaugeZone {
  /** Hasta dónde llega la zona (0-1); empieza donde acaba la anterior. */
  to: number;
  label: string;
  color: string;
  good?: boolean;
}

/**
 * Hacer una foto de verdad: el visor del móvil encima de la escena (sin paneles), el encuadre se mueve con el pulso
 * y hay que disparar cuando lo que se quiere sale dentro. `target` da dónde está en pantalla (px) en cada momento.
 * Devuelve la calidad (1 = centrado, ~0.6 = dentro pero en el borde, 0 = fuera) y una función para cancelarlo.
 */
export function viewfinder(o: { title: string; target: () => { x: number; y: number } | null; sway?: number }, onResult: (quality: number) => void) {
  // (4.3) Más claro: un aro marca lo que hay que fotografiar; el recuadro se mueve con el pulso y, cuando lo tiene
  // centrado, se pone verde y dice «¡Ahora!». El botón grande dispara.
  const w = el('div', 'vf');
  const frame = el('div', 'vf-frame');
  frame.append(el('i', 'c tl'), el('i', 'c tr'), el('i', 'c bl'), el('i', 'c br'), el('i', 'vf-cross'));
  const now = el('span', 'vf-now', '¡Ahora!');
  frame.append(now);
  const mark = el('div', 'vf-target');
  const title = el('div', 'vf-title', o.title);
  const hint = el('div', 'vf-hint', 'Dispara cuando el recuadro se ponga verde');
  const shot = el('button', 'vf-shot', '📸') as HTMLButtonElement;
  shot.setAttribute('aria-label', 'Hacer la foto');
  w.append(mark, frame, title, hint, shot);
  root.append(w);
  const sway = o.sway ?? 1;
  const t0 = performance.now();
  let raf = 0;
  let fx = 0, fy = 0;
  const score = () => {
    const r = frame.getBoundingClientRect();
    const p = o.target();
    if (!p) return 0;
    const dx = Math.abs(p.x - (r.left + r.width / 2)) / (r.width / 2);
    const dy = Math.abs(p.y - (r.top + r.height / 2)) / (r.height / 2);
    const d = Math.max(dx, dy);
    return d < 0.8 ? (d < 0.35 ? 1 : 1 - ((d - 0.35) / 0.45) * 0.4) : 0;
  };
  const loop = () => {
    const t = (performance.now() - t0) / 1000;
    // el pulso: dos ondas lentas que no se repiten igual
    fx = (Math.sin(t * 1.35) * 0.6 + Math.sin(t * 2.9 + 1) * 0.4) * 0.2 * sway;
    fy = (Math.sin(t * 1.7 + 2) * 0.6 + Math.sin(t * 3.4) * 0.4) * 0.16 * sway;
    // (el encuadre ronda lo que hay que fotografiar: a ratos le pasa por encima, a ratos se va)
    const p = o.target();
    const W = window.innerWidth, H = window.innerHeight;
    const bx = p ? Math.min(W * 0.8, Math.max(W * 0.2, p.x)) : W / 2, by = p ? Math.min(H * 0.75, Math.max(H * 0.25, p.y)) : H / 2;
    frame.style.left = `${bx + fx * W}px`;
    frame.style.top = `${by + fy * H}px`;
    mark.style.display = p ? '' : 'none';
    if (p) {
      mark.style.left = `${p.x}px`;
      mark.style.top = `${p.y}px`;
    }
    frame.classList.toggle('ok', score() >= 1);
    raf = requestAnimationFrame(loop);
  };
  loop();
  const end = () => {
    cancelAnimationFrame(raf);
    w.remove();
  };
  shot.onpointerdown = (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (w.classList.contains('snap')) return; // (5.0.0) un doble toque contaba la foto dos veces
    const q = score();
    w.classList.add('snap');
    setTimeout(() => {
      end();
      onResult(q);
    }, 260);
  };
  return end;
}

export interface GaugeOptions {
  title: string;
  zones: GaugeZone[];
  /** Segundos que tarda la aguja en recorrer la barra entera. */
  duration: number;
  button: string;
  /** Botón trampa que aparece a ratos (la nata). */
  trap?: { label: string; onPress: () => void };
  /** Cada fotograma, dónde va la aguja (0…1): para que la escena lo enseñe (el guanciale que se dora). */
  onTick?: (x: number) => void;
}

/**
 * Minijuego de punto justo: la aguja avanza por la barra y hay que tocar cuando está en la zona buena.
 * Devuelve la calidad (1 = en el centro de la zona buena, 0.6 = en el borde, 0 = fuera) y la zona.
 */
export function timingGauge(o: GaugeOptions, onResult: (quality: number, zone: GaugeZone) => void) {
  const w = el('div', 'gauge');
  w.append(el('div', 'gauge-title', o.title));
  const bar = el('div', 'gauge-bar');
  let from = 0;
  for (const z of o.zones) {
    const seg = el('div', 'gauge-seg' + (z.good ? ' good' : ''), `<span>${z.label}</span>`);
    seg.style.left = `${from * 100}%`;
    seg.style.width = `${(z.to - from) * 100}%`;
    seg.style.background = z.color;
    bar.append(seg);
    from = z.to;
  }
  const needle = el('div', 'gauge-needle');
  bar.append(needle);
  const btn = el('button', 'big-btn gauge-btn', o.button);
  w.append(bar, btn);
  let trap: HTMLButtonElement | null = null;
  if (o.trap) {
    trap = el('button', 'gauge-trap', o.trap.label) as HTMLButtonElement;
    trap.hidden = true;
    trap.onpointerdown = (e) => {
      e.stopPropagation();
      trap!.hidden = true;
      o.trap!.onPress();
    };
    w.append(trap);
  }
  root.append(w);
  let t0 = performance.now();
  // Si el móvil se va a segundo plano, la aguja se para en vez de contar como fallo
  let hiddenAt = 0;
  const onVis = () => {
    if (document.hidden) hiddenAt = performance.now();
    else if (hiddenAt) {
      t0 += performance.now() - hiddenAt;
      hiddenAt = 0;
    }
  };
  document.addEventListener('visibilitychange', onVis);
  let done = false;
  let raf = 0;
  let resultTimer = 0;
  const zoneAt = (x: number) => o.zones.find((z) => x <= z.to) ?? o.zones[o.zones.length - 1];
  const finish = (x: number) => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    document.removeEventListener('visibilitychange', onVis);
    const z = zoneAt(x);
    let q = 0;
    if (z.good) {
      const i = o.zones.indexOf(z);
      const a = i === 0 ? 0 : o.zones[i - 1].to;
      const mid = (a + z.to) / 2;
      q = 1 - (Math.abs(x - mid) / ((z.to - a) / 2)) * 0.4;
    }
    w.classList.add(q > 0 ? 'hit' : 'miss');
    vibrate(q > 0 ? 25 : [40, 30, 40]);
    resultTimer = later(() => {
      w.remove();
      onResult(q, z);
    }, 650);
  };
  const tick = () => {
    const x = Math.min(1, (performance.now() - t0) / 1000 / o.duration);
    needle.style.left = `${x * 100}%`;
    o.onTick?.(x);
    if (trap) trap.hidden = !(Math.sin(x * 19) > 0.55);
    if (x >= 1) finish(1);
    else raf = requestAnimationFrame(tick);
  };
  btn.onpointerdown = (e) => {
    e.stopPropagation();
    finish(Math.min(1, (performance.now() - t0) / 1000 / o.duration));
  };
  raf = requestAnimationFrame(tick);
  return () => {
    done = true;
    cancelAnimationFrame(raf);
    clearTimeout(resultTimer);
    document.removeEventListener('visibilitychange', onVis);
    w.remove();
  };
}

/** Cuántas de sus respuestas ha acertado a la primera en este capítulo. */
export const quizScore = { right: 0, total: 0 };

/** Modo prueba (`__dbg.skip()`): enseña de golpe el chat que esté en pantalla. En el juego no hay «Saltar». */
let phoneSkipAll: (() => void) | null = null;
export const dbgFinishChat = () => phoneSkipAll?.();

/** El doble check azul de «leído», dibujado como el de WhatsApp (los dos ✓ de texto quedaban separados). */
const TICKS = '<svg class="ticks" viewBox="0 0 16 11" aria-hidden="true"><path d="M11.07.65a.5.5 0 0 1 .08.7L5.4 8.6a.5.5 0 0 1-.74.04L1.35 5.33a.5.5 0 1 1 .7-.7l2.92 2.92L10.37.73a.5.5 0 0 1 .7-.08zm4 0a.5.5 0 0 1 .08.7L9.4 8.6a.5.5 0 0 1-.74.04l-.9-.9a.5.5 0 1 1 .7-.7l.52.52L14.37.73a.5.5 0 0 1 .7-.08z"/></svg>';

/**
 * WhatsApp en pantalla: uno o varios fragmentos literales del chat, mensaje a mensaje y a ritmo de lectura.
 * Antes de cada mensaje de la otra persona sale «escribiendo…» (arriba y con los tres puntos). Tocar la pantalla no
 * adelanta nada (se saltaban mensajes sin querer): solo al final aparece el botón «Toca para seguir», que cierra.
 */
/** (5.2.0) Si el chat se puede saltar: en un capítulo ya completado (al volver a jugarlo) o en modo prueba. */
export const chatSkip = { on: false };

export function phoneChat(input: ChatFrag | ChatFrag[], onDone: () => void) {
  const asked = new Set<number>();
  const frags = Array.isArray(input) ? input : [input];
  const o = el('div', 'phone-overlay');
  const ph = el('div', 'phone');
  const contact = shownName(frags[0].contact);
  ph.append(
    el('div', 'phone-bar', `<span class="pb-back">‹</span><span class="pb-avatar">${contact[0]}</span><span class="pb-name"><b>${contact}</b><small>en línea</small></span><span class="pb-icons">📹 📞</span>`),
  );
  const status = ph.querySelector('.pb-name small') as HTMLElement;
  const chat = el('div', 'phone-chat');
  ph.append(chat);
  const hint = el('button', 'phone-hint', 'Toca para seguir ▸');
  hint.hidden = true;
  o.append(ph, hint);
  root.append(o);
  type Item = { kind: 'date'; text: string } | { kind: 'msg'; me: boolean; t: string; text: string; first: boolean };
  const items: Item[] = [];
  // (varios trozos del mismo día: la fecha una sola vez; entre trozos, la hora si hay un salto, como en el chat real)
  let prevDate = '';
  let last = -1;
  for (const f of frags) {
    if (f.date !== prevDate) {
      items.push({ kind: 'date', text: f.date });
      last = -1;
    }
    prevDate = f.date;
    let prev: boolean | null = null;
    for (const m of f.msgs) {
      // Un salto de horas entre dos mensajes se marca: en un chat real no se escribe todo de seguido
      const [h, mi] = m.t.split(':').map(Number);
      const now = h * 60 + mi;
      if (last >= 0 && ((now - last + 1440) % 1440) >= 30) {
        items.push({ kind: 'date', text: m.t });
        prev = null;
      }
      last = now;
      items.push({ kind: 'msg', me: m.me, t: m.t, text: m.text, first: prev !== m.me });
      prev = m.me;
    }
  }
  let i = 0;
  let timer = 0;
  let typing: HTMLElement | null = null;
  let closed = false;
  /** La pregunta que está en pantalla: hasta contestarla, el chat no avanza. */
  let asking: HTMLElement | null = null;
  const done = () => i >= items.length;
  const scroll = () => (chat.scrollTop = chat.scrollHeight);
  // (largo del texto sin etiquetas: algunos mensajes llevan emojis o <b>)
  const len = (it: Item) => (it.kind === 'msg' ? it.text.replace(/<[^>]+>/g, '').length : 0);
  // Ritmo: lo que se tarda en leer el mensaje que acaba de salir y lo que tarda la otra persona en escribir el siguiente
  const readMs = (it: Item) => (it.kind === 'date' ? 1000 : Math.min(3600, 1100 + len(it) * 38));
  const typeMs = (it: Item) => Math.min(2400, 1000 + len(it) * 22);
  const show = (it: Item) => {
    if (it.kind === 'date') chat.append(el('div', 'chat-date', it.text));
    else {
      const b = el('div', 'bubble' + (it.me ? ' me' : '') + (it.first ? ' first' : ''), `<span class="bt">${it.text}</span><span class="bm">${it.t}${it.me ? TICKS : ''}</span>`);
      chat.append(b);
    }
  };
  const setTyping = (on: boolean) => {
    typing?.remove();
    typing = null;
    status.textContent = on ? 'escribiendo…' : 'en línea';
    status.classList.toggle('typing', on);
    if (!on) return;
    typing = el('div', 'bubble typing', '<i></i><i></i><i></i>');
    chat.append(typing);
    scroll();
  };
  /** Antes de un mensaje suyo señalado: qué contestó. El mensaje real no cambia, y hasta acertar no sale. */
  const ask = (it: Item & { kind: 'msg' }) => {
    clearTimeout(timer);
    const fake = QUIZ[it.text];
    const opts = [...fake, it.text].sort(() => Math.random() - 0.5);
    const q = el('div', 'quiz');
    q.append(el('div', 'quiz-q', '¿Qué le contestaste?'));
    let missed = false;
    quizScore.total++;
    for (const t of opts) {
      const b = el('button', 'quiz-opt', t);
      b.onpointerdown = (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (t === it.text) {
          if (!missed) quizScore.right++;
          audio.pickup();
          q.remove();
          asking = null;
          scroll();
          step();
        } else {
          missed = true;
          b.classList.add('wrong');
          b.disabled = true;
          audio.boo();
          vibrate(30);
        }
      };
      q.append(b);
    }
    asking = q;
    ph.append(q);
    scroll();
  };
  /** Sale el siguiente mensaje y se programa el que viene (con su «escribiendo…» si es de la otra persona). */
  const step = () => {
    clearTimeout(timer);
    setTyping(false);
    if (done()) return finish();
    const up = items[i];
    if (up.kind === 'msg' && up.me && QUIZ[up.text] && !asked.has(i)) {
      asked.add(i);
      return ask(up);
    }
    const cur = items[i++];
    show(cur);
    audio.pop();
    scroll();
    if (done()) return (timer = window.setTimeout(finish, readMs(cur)));
    const nx = items[i];
    if (nx.kind === 'msg' && !nx.me) {
      // Primero se lee lo que hay; luego la otra persona se pone a escribir
      timer = window.setTimeout(() => {
        setTyping(true);
        timer = window.setTimeout(step, typeMs(nx));
      }, Math.max(500, readMs(cur) - 600));
    } else timer = window.setTimeout(step, readMs(cur));
  };
  const finish = () => {
    clearTimeout(timer);
    setTyping(false);
    asking?.remove();
    asking = null;
    hint.hidden = false;
    hint.classList.add('ready');
  };
  phoneSkipAll = () => {
    clearTimeout(timer);
    while (!done()) show(items[i++]);
    scroll();
    finish();
  };
  // Tocar fuera no hace nada (y no le llega al juego): el chat va solo y solo el botón del final cierra
  o.onpointerdown = (e) => e.stopPropagation();
  hint.onpointerdown = (e) => {
    e.stopPropagation();
    if (closed || !hint.classList.contains('ready')) return;
    closed = true;
    clearTimeout(timer);
    phoneSkipAll = null;
    o.remove();
    onDone();
  };
  // (5.2.0) Saltar el chat entero, solo si ya se ha jugado el capítulo (o en modo prueba)
  if (chatSkip.on || isTestMode()) {
    const skip = el('button', 'phone-skip', 'Saltar ⏭');
    skip.onpointerdown = (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      setTyping(false);
      phoneSkipAll = null;
      o.remove();
      onDone();
    };
    o.append(skip);
  }
  timer = window.setTimeout(step, 600);
}

export interface DebugItem {
  label: string;
  run: () => void;
}


/** Fases del capítulo en marcha (modo prueba): se saltan desde la pausa. */
let debugList: HTMLElement | null = null;

/** Modo prueba: saltar a cualquier fase del capítulo (desde el menú de pausa). */
export function debugPanel(items: DebugItem[]) {
  const list = el('div', 'debug-list');
  list.hidden = true;
  for (const it of items) {
    const b = el('button', '', it.label);
    b.onpointerdown = (e) => e.stopPropagation();
    b.onclick = (e) => {
      e.stopPropagation();
      // Saltar de fase cierra lo que hubiera abierto (chats, barras, minijuegos, escenas de cine) y anula sus temporizadores
      stage.end();
      cinema.stop();
      closeDialogue();
      newEpoch();
      clearScreens();
      it.run();
    };
    list.append(b);
  }
  root.append(list);
  debugList = list;
  return () => {
    list.remove();
    if (debugList === list) debugList = null;
  };
}

/** Pausa: el bucle principal no hace avanzar el capítulo mientras está abierta. title: el capítulo en marcha. */
export const pauseState = { on: false, title: '', n: 0 };
let pauseOpener: (() => void) | null = null;
/** El objetivo de la misión en marcha (en la pausa manda sobre el del capítulo). */
let missionObj = '';
/** Abre la pausa del capítulo en marcha (al volver de segundo plano, p. ej.). */
export function openPause() {
  // Con una pantalla de menú delante (el final del capítulo, el mapa) no hay nada que pausar
  if (root.querySelector('.screen, .gift-overlay, .phone-overlay')) return;
  pauseOpener?.();
}

/**
 * Contador de «vidas» (lo que NO puede pasar más veces: choques, mojarse, que te den): corazones que se van
 * apagando; sin corazones, se repite. Los objetivos (lo que hay que conseguir) siguen como x/N.
 */
export function livesChip(icon: string, left: number, total: number) {
  const l = Math.max(0, Math.min(total, left));
  return `<span class="chip lives${l <= 1 ? ' warn' : ''}">${icon} ${'<i class="hp on">♥</i>'.repeat(l)}${'<i class="hp">♥</i>'.repeat(total - l)}</span>`;
}

/** El botón de parar el coche (cap. 3): 🛑. */
export const STOP_LABEL = '🛑 Parar';

const EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/u;
/** La cara del botón según lo que se puede hacer: el emoji de su texto; si no lleva, 💬 hablar, 🪑 sentarse, ✋ lo demás. */
export function actionIcon(label: string) {
  const m = label.match(EMOJI);
  if (m) return m[0];
  if (/hablar|decir|saludar|preguntar|charlar/i.test(label)) return '💬';
  if (/sent(ar|ad)/i.test(label)) return '🪑';
  return '✋';
}

const FIRST_ACT_KEY = 'margaux-act1';
/** La primera vez en todo el juego que sale el botón (entra con rebote y sonido, solo esa vez). */
function firstActionEver() {
  try {
    if (localStorage.getItem(FIRST_ACT_KEY) === '1') return false;
    localStorage.setItem(FIRST_ACT_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

export interface Hud {
  root: HTMLElement;
  setObjective(text: string): void;
  setArrow(angle: number | null): void;
  setCounters(html: string): void;
  /** Lo que se puede hacer ahora (null: nada cerca). En el modo según el contexto, el botón sale solo con esto. */
  setAction(label: string | null, pulse?: boolean): void;
  /** El modo del botón: null, según el contexto (por defecto); un emoji, fijo con esa cara (minijuegos); '', sin botón. */
  setIcon(face: string | null): void;
  remove(): void;
}

/**
 * HUD de juego, pensado para el móvil: el objetivo en una píldora translúcida arriba a la izquierda (entera al
 * cambiar, luego en una línea; se toca para verla otra vez), los contadores en columna a la derecha y un solo
 * botón de menú con el sonido y la vuelta al mapa. mission: el HUD de una misión (el del capítulo se esconde).
 */
export function hud(onAction: () => void, onMenu: () => void, hintText = 'Arrastra a la izquierda para andar · a la derecha para girar la cámara', mission = false): Hud {
  const top = el('div', 'hud-top' + (mission ? ' m-hud' : ''));
  const obj = el('div', 'objective');
  const arrow = el('span', 'arrow', '✦');
  const objText = el('span', 'obj-text');
  obj.append(arrow, objText);
  let objTimer = 0;
  let lastObj = '';
  const expand = (ms: number) => {
    obj.classList.add('open');
    clearTimeout(objTimer);
    objTimer = window.setTimeout(() => obj.classList.remove('open'), ms);
  };
  // Ayuda que llega poco a poco, para que primero mire y escuche: con cada objetivo nuevo solo destella la estrella;
  // a los 15 s (sin contar conversaciones) se lee el texto y, a los 40 s sin avanzar, la flecha. (No hay ayuda a demanda.)
  // (La flecha la decide cada capítulo con `Lost`: sale tras 40 s sin avanzar o al pedir pista.)
  const TEXT_AFTER = 15000;
  let textShown = false;
  let textTimer = 0;
  // (sin ayuda a demanda: tocarla solo vuelve a enseñar el objetivo si ya se puede leer)
  obj.onpointerdown = (e) => {
    e.stopPropagation();
    if (textShown) expand(4500);
  };
  const counters = el('div', 'counters' + (mission ? ' m-hud' : ''));
  const menuBtn = el('button', 'icon-btn menu-btn', '<i></i><i></i>');
  menuBtn.setAttribute('aria-label', 'Pausa');
  // Pausa a pantalla completa: el capítulo se para; seguir, sonido, cómo se juega, (modo prueba) fases y salir
  let pause: HTMLElement | null = null;
  const closePause = () => {
    if (!pause) return;
    pause.classList.add('out');
    const p = pause;
    setTimeout(() => p.remove(), 200);
    pause = null;
    pauseState.on = false;
  };
  const openIt = () => {
    if (pause || !top.isConnected || root.querySelector('.screen, .gift-overlay')) return;
    pauseState.on = true;
    // Como las fichas del menú: la portada del capítulo, su nombre en la letra de los títulos y el botón dorado
    pause = el('div', 'pause');
    const card = el('div', 'pause-card');
    const art = el('div', 'pc-art');
    const acts = el('div', 'pc-acts');
    const n = pauseState.n;
    if (n) {
      const img = el('img', 'pc-cover') as HTMLImageElement;
      img.src = COVERS[n - 1];
      img.alt = '';
      art.append(img);
    }
    const txt = el('div', 'pc-txt');
    txt.append(el('div', 'hm-chip dark', n ? `Capítulo ${n} · En pausa` : 'En pausa'), el('h2', 'pc-title', n ? LEVELS[n - 1].name : pauseState.title || 'En pausa'));
    const shownObj = missionObj || lastObj;
    if (shownObj) txt.append(el('p', 'pause-obj', `<span>✦</span>${shownObj}`));
    art.append(txt);
    card.append(art, acts);
    const resume = el('button', 'hm-btn pc-go', 'Seguir');
    resume.onclick = closePause;
    const sound = el('button', 'ap-setting', '');
    const paintS = () => (sound.innerHTML = `<span>🔊 Sonido</span><i class="ap-switch${audio.muted ? '' : ' on'}"></i>`);
    paintS();
    sound.onclick = () => {
      audio.setMuted(!audio.muted);
      paintS();
    };
    const help = el('button', 'ap-setting', '<span>❓ Cómo se juega</span><span class="ap-st go">›</span>');
    help.onclick = () => howToPlay();
    acts.append(resume, sound, help);
    if (debugList) {
      const dl = debugList;
      const dbg = el('details', 'pause-debug');
      dbg.append(el('summary', '', '🛠 Saltar a una fase'));
      const g = el('div', 'pause-debug-list');
      dl.querySelectorAll('button').forEach((src) => {
        const b = el('button', '', src.textContent ?? '');
        b.onclick = () => {
          closePause();
          src.click();
        };
        g.append(b);
      });
      dbg.append(g);
      acts.append(dbg);
    }
    const leave = el('button', 'ap-setting danger', '<span>🗺️ Salir al menú</span>');
    let armed = false;
    leave.onclick = () => {
      if (!armed) {
        armed = true;
        leave.innerHTML = n
          ? '<span>Se pierde lo que llevas del capítulo. Toca otra vez para salir</span>'
          : '<span>Al volver, sigues por este juego. Toca otra vez para salir</span>';
        return;
      }
      closePause();
      onMenu();
    };
    acts.append(leave);
    pause.append(card);
    pause.onpointerdown = (e) => e.stopPropagation();
    root.append(pause);
  };
  menuBtn.onpointerdown = (e) => e.stopPropagation();
  menuBtn.onclick = (e) => {
    e.stopPropagation();
    openIt();
  };
  if (!mission) pauseOpener = openIt;
  // (los contadores, en la misma barra que el objetivo: una sola fila arriba)
  top.append(obj, counters, el('div', 'spacer'));
  // El botón de pausa, aparte y siempre encima: los minijuegos, los chats y las misiones esconden la barra de arriba
  // (antes, con ella se iba la pausa: en el vóley o el agility del último capítulo no había forma de pausar)
  if (!mission) {
    menuBtn.classList.add('pause-fab');
    root.append(menuBtn);
  }

  // (4.4.12) El botón de acción aparece donde se PUEDE hacer algo (nunca solo donde se debe). Dos modos:
  // · según el contexto (al pasear, conducir…): oculto, y sale cuando el capítulo dice que hay algo cerca (setAction);
  //   su cara es el verbo: el emoji de la acción (💬 hablar, 🪑 sentarse; si no lleva, ✋).
  // · fijo (minijuegos): siempre a la vista con su cara (setIcon('🛶')…) mientras dure el juego.
  // Sin parpadeos: al irse se queda ~300 ms y se desvanece; al llegar entra suave (la primera vez, con rebote y sonido).
  const act = el('button', 'action-btn hidden idle' + (mission ? ' m-hud' : ''), '✋');
  act.setAttribute('aria-label', 'Acción');
  /** null: según el contexto; '': sin botón; un emoji: fijo con esa cara. */
  let fixed: string | null = null;
  let label: string | null = null;
  let shownFace = '';
  let visible = false;
  let leaveT = 0;
  let goneT = 0;
  act.onpointerdown = (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (!visible && !act.classList.contains('leaving')) return;
    onAction();
    act.classList.remove('tap');
    void act.offsetWidth;
    act.classList.add('tap');
  };
  // (la ayuda de los controles ya la dan los primeros pasos y «Cómo se juega»)
  void hintText;
  const hint = el('div', 'hint-move');
  root.append(top, act);
  const paintFace = (f: string) => {
    if (f === shownFace) return;
    shownFace = f;
    act.textContent = f;
  };
  // (los capítulos pueden poner y quitar la acción varias veces en un mismo fotograma: cuenta lo último)
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      refresh();
    });
  };
  const refresh = () => {
    if (!act.isConnected) return;
    const want = fixed !== null ? fixed !== '' : !!label;
    if (want) {
      paintFace(fixed || actionIcon(label!));
      clearTimeout(leaveT);
      clearTimeout(goneT);
      leaveT = goneT = 0;
      act.classList.remove('idle', 'leaving', 'out');
      if (!visible) {
        visible = true;
        act.classList.remove('hidden', 'in', 'first');
        void act.offsetWidth;
        if (firstActionEver()) {
          act.classList.add('first');
          audio.chime(1);
          vibrate(12);
        } else act.classList.add('in');
      }
    } else if (visible) {
      // Se queda un momento (por si vuelve: nada de parpadeos) y luego se desvanece
      visible = false;
      act.classList.add('leaving');
      leaveT = window.setTimeout(() => {
        act.classList.add('out');
        goneT = window.setTimeout(() => {
          act.classList.remove('leaving', 'out', 'in', 'first');
          act.classList.add('hidden', 'idle');
        }, 220);
      }, 300);
    }
  };
  return {
    root: top,
    setObjective: (t) => {
      if (t === lastObj) return;
      lastObj = t;
      if (mission) missionObj = t;
      objText.textContent = t;
      obj.classList.toggle('empty', !t);
      textShown = false;
      obj.classList.remove('open', 'fresh');
      clearTimeout(textTimer);
      if (!t) return;
      // En los minijuegos la instrucción hace falta ya; en el paseo, primero descubrir
      if (mission) return expand(5500);
      void obj.offsetWidth;
      obj.classList.add('fresh');
      const reveal = () => {
        if (textShown) return;
        // Mientras alguien habla no cuenta: se espera a que acabe la conversación
        if (document.querySelector('#ui .dialogue')) return void (textTimer = window.setTimeout(reveal, 3000));
        textShown = true;
        expand(5500);
      };
      textTimer = window.setTimeout(reveal, TEXT_AFTER);
    },
    setArrow: () => {
      // Siempre la estrella: Marc quitó la flecha que señalaba adónde ir o con quién hablar (21 nov), que lo descubra ella
      if (arrow.textContent !== '✦') arrow.textContent = '✦';
      arrow.style.transform = '';
    },
    setCounters: (h) => {
      if (counters.innerHTML !== h) counters.innerHTML = h;
    },
    setAction: (l) => {
      const t = l ?? '';
      if (act.title !== t) {
        act.title = t;
        act.setAttribute('aria-label', t || 'Acción');
      }
      if (l === label) return;
      label = l;
      schedule();
    },
    setIcon: (f) => {
      if (f === fixed) return;
      fixed = f;
      schedule();
    },
    remove: () => {
      clearTimeout(objTimer);
      closePause();
      if (pauseOpener === openIt) pauseOpener = null;
      if (mission) missionObj = '';
      top.remove();
      counters.remove();
      clearTimeout(leaveT);
      clearTimeout(goneT);
      act.remove();
      hint.remove();
      menuBtn.remove();
    },
  };
}

/** Rótulo de misión que entra y se va solo: «MISIÓN · título» y el objetivo (o «MISIÓN CUMPLIDA»). */
export function missionCard(title: string, goal = '', done = false) {
  const c = el('div', 'mission-card' + (done ? ' done' : ''));
  c.append(el('div', 'm-kicker', done ? 'MISIÓN CUMPLIDA' : 'MISIÓN'), el('div', 'm-title', title));
  if (goal) c.append(el('div', 'm-goal', goal));
  root.append(c);
  if (done) {
    audio.fanfare();
    vibrate([30, 40, 60]);
  } else audio.chime(1);
  setTimeout(() => c.remove(), 2600);
}

/**
 * Primeros pasos (capítulo 1, solo la primera vez): una mano animada enseña a andar, a mirar alrededor y el botón
 * de acción. Cada paso se da por hecho cuando se hace de verdad. Mientras hay un diálogo o la pausa, se esconde.
 */
export class Tutorial {
  private wrap = el('div', 'tuto');
  private hand = el('div', 'tuto-hand', '👆');
  private ring = el('div', 'tuto-ring');
  private bubble = el('div', 'tuto-bubble');
  private step = 0;
  private stepAt = 0;
  private base = { stick: 0, cam: 0, action: 0 };
  done = false;
  static readonly KEY = 'margaux-tuto';
  static pending() {
    try {
      return localStorage.getItem(Tutorial.KEY) !== '1';
    } catch {
      return false;
    }
  }

  constructor(private usage: { stick: number; cam: number; action: number }) {
    this.wrap.append(this.ring, this.hand, this.bubble);
    root.append(this.wrap);
    this.go(0);
  }

  private go(n: number) {
    this.step = n;
    this.stepAt = performance.now();
    Object.assign(this.base, this.usage);
    this.wrap.className = `tuto step${n}`;
    const steps = [
      ['Para andar', 'Pon el pulgar aquí y deslízalo. No hace falta llegar al borde para correr.'],
      ['Para mirar alrededor', 'Arrastra el dedo por este lado de la pantalla.'],
      ['Cuando haya algo que hacer', 'Aparece este botón. Tócalo.'],
    ];
    const [t, d] = steps[n];
    this.bubble.innerHTML = `<small>${n + 1} de 3</small><b>${t}</b><span>${d}</span>`;
    this.place();
  }

  /** En el paso del botón, la mano va donde esté el botón de acción. */
  private place() {
    if (this.step !== 2) {
      this.hand.style.left = this.hand.style.top = this.ring.style.left = this.ring.style.top = '';
      return;
    }
    const b = root.querySelector('.action-btn:not(.hidden)') as HTMLElement | null;
    if (!b) return;
    const r = b.getBoundingClientRect();
    this.ring.style.left = `${r.left + r.width / 2}px`;
    this.ring.style.top = `${r.top + r.height / 2}px`;
    this.ring.style.width = `${r.width + 26}px`;
    this.ring.style.height = `${r.height + 26}px`;
    this.hand.style.left = `${r.left + r.width / 2 - 8}px`;
    this.hand.style.top = `${r.top - 30}px`;
  }

  /** Cada fotograma. busy: hay algo delante (diálogo, cine, pausa…): el tutorial espera escondido. */
  update(busy: boolean) {
    if (this.done) return;
    const hidden = busy || !!root.querySelector('.dialogue, .phone-overlay, .pause, .ap-sheet-back, .screen, .gauge, .pee-game, .gh-game');
    const actionShown = !!root.querySelector('.action-btn:not(.hidden)');
    this.wrap.classList.toggle('off', hidden || (this.step === 2 && !actionShown));
    if (hidden) {
      this.stepAt = performance.now();
      return;
    }
    const u = this.usage, b = this.base;
    if (this.step === 0 && u.stick - b.stick > 1.0) this.next();
    else if (this.step === 1 && u.cam - b.cam > 140) this.next();
    else if (this.step === 2) {
      this.place();
      if (u.action > b.action) this.next();
      // Si en un buen rato no sale ningún botón, se deja (ya lo verá)
      else if (!actionShown && performance.now() - this.stepAt > 45000) this.finish();
    }
  }

  private next() {
    audio.pickup();
    vibrate(15);
    if (this.step >= 2) return this.finish();
    this.wrap.classList.add('ok');
    const n = this.step + 1;
    setTimeout(() => !this.done && this.go(n), 450);
  }

  finish() {
    if (this.done) return;
    this.done = true;
    try {
      localStorage.setItem(Tutorial.KEY, '1');
    } catch {
      /* sin guardar: saldría otra vez */
    }
    toast('✨ ¡Listo! Ya sabes moverte');
    this.wrap.classList.add('bye');
    setTimeout(() => this.wrap.remove(), 500);
  }

  dispose() {
    this.done = true;
    this.wrap.remove();
  }
}

/**
 * Fallo de una prueba: el capítulo se para y sale una tarjeta con lo que ha pasado y un solo botón, «Otra vez»,
 * que vuelve a empezar esa parte (no el capítulo). Sin ✕: para seguir hay que hacerlo bien.
 */
export function failCard(title: string, text: string, retry: () => void) {
  if (root.querySelector('.fail-back')) return;
  closeDialogue();
  root.querySelectorAll('.bark').forEach((n) => n.remove());
  pauseState.on = true;
  audio.knock(0.5, 140, 0.25);
  const back = el('div', 'ap-sheet-back fail-back');
  const sh = el('div', 'ap-sheet fail-card');
  const b = el('button', 'hm-btn pc-go', 'Otra vez');
  sh.append(el('div', 'ap-sheet-emoji', '😵'), el('h2', '', title), el('p', 'ap-sheet-place', text), b);
  back.append(sh);
  root.append(back);
  requestAnimationFrame(() => back.classList.add('on'));
  b.onclick = () => {
    back.classList.remove('on');
    setTimeout(() => back.remove(), 260);
    pauseState.on = false;
    fadeFlash(retry, 250);
  };
}
