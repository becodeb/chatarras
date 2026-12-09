// The surprise box celebration and the generic "something opened" celebration.
import { PARTS } from '../game/parts.js?v=__V__';
import { partIcon } from '../game/draw.js?v=__V__';
import { esc, boxArt, token, ICONS, confetti, FALLBACK_KIDS } from './ui.js?v=__V__';
import { api } from './net.js?v=__V__';
import { sfx, say } from './sound.js?v=__V__';

export function createBoxView(app) {
  const root = document.createElement('div');
  root.className = 'bx hidden';
  document.body.appendChild(root);
  let open = false;
  let busy = false;
  let chosen = false;
  let resolveFn = null;
  const timers = new Set();
  const later = (fn, ms) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  };

  function finish() {
    for (const id of timers) clearTimeout(id);
    timers.clear();
    open = false;
    busy = false;
    root.classList.add('hidden');
    root.innerHTML = '';
    const r = resolveFn;
    resolveFn = null;
    if (r) r();
    if (chosen && app.boxClosed) app.boxClosed();
    chosen = false;
  }

  function closedStage() {
    const me = app.state.me;
    const offer = me.offer;
    if (!offer) return finish();
    const kid = offer.kid || me.kids[offer.turn] || FALLBACK_KIDS[0];
    busy = false;
    root.innerHTML = `
      <div class="bx-in">
        <div class="bx-rays"></div>
        <div class="bx-who" style="--kc:${kid.hex}">Le toca abrir a ${token(kid, 34)}<b>${esc(kid.name)}</b></div>
        <button class="bx-box" data-act="shake" aria-label="Abrir la caja">${boxArt()}</button>
        <p class="bx-hint">¡Tocá la caja!</p>
        <button class="say" data-say="Le toca abrir a ${esc(kid.name)}. Tocá la caja." aria-label="Escuchar">${ICONS.speaker}</button>
        <button class="bx-later" data-act="later">Después</button>
      </div>`;
  }

  function reveal() {
    const me = app.state.me;
    const offer = me.offer;
    if (!offer) return finish();
    const kid = offer.kid || me.kids[offer.turn] || FALLBACK_KIDS[0];
    root.innerHTML = `
      <div class="bx-in reveal">
        <div class="bx-rays on"></div>
        <div class="bx-who" style="--kc:${kid.hex}">Le toca elegir a ${token(kid, 34)}<b>${esc(kid.name)}</b></div>
        <div class="bx-cards">${offer.parts
          .map((id, i) => {
            const p = PARTS[id];
            const isNew = !me.unlocked.includes(id);
            return `<button class="bcard${isNew ? ' new' : ''}" style="--i:${i}" data-act="choose" data-id="${id}">
              ${isNew ? '<span class="ribbon">¡Nueva!</span>' : '<span class="ribbon old">La tenés</span>'}
              <span class="bcard-art">${partIcon(id)}</span><b>${esc(p.name)}</b><small>${esc(p.desc)}</small></button>`;
          })
          .join('')}</div>
        <p class="bx-hint">Elegí una pieza</p>
      </div>`;
    confetti(root, 36);
    sfx.reveal();
  }

  root.addEventListener('click', async (e) => {
    const sy = e.target.closest('[data-say]');
    if (sy) return say(sy.dataset.say);
    const t = e.target.closest('[data-act]');
    if (!t || busy) return;
    const act = t.dataset.act;
    if (act === 'later') {
      sfx.click();
      return finish();
    }
    if (act === 'shake') {
      busy = true;
      const box = root.querySelector('.bx-box');
      box.classList.add('shaking');
      sfx.boxShake();
      later(() => {
        box.classList.add('burst');
        sfx.boom();
      }, 900);
      later(() => {
        busy = false;
        reveal();
      }, 1250);
      return;
    }
    if (act === 'choose') {
      busy = true;
      const id = t.dataset.id;
      sfx.part();
      root.querySelectorAll('.bcard').forEach((c) => c.classList.add(c === t ? 'chosen' : 'gone'));
      const r = await api('openBox', { partId: id });
      if (!r.ok) {
        app.toast(r.message || 'No se pudo abrir.');
        busy = false;
        root.querySelectorAll('.bcard').forEach((c) => c.classList.remove('chosen', 'gone'));
        return;
      }
      chosen = true;
      app.boxOpened(r);
      later(() => {
        if (r.offer) {
          // another box waits: the next kid opens it
          app.state.me.offer = r.offer;
          app.state.me.boxes = r.boxes;
          closedStage();
        } else finish();
      }, 1100);
    }
  });

  return {
    /** Opens the box screen. Resolves when it closes. */
    show() {
      if (open || !app.state || !app.state.me.offer) return Promise.resolve();
      open = true;
      root.className = 'bx';
      closedStage();
      return new Promise((res) => (resolveFn = res));
    },
    isOpen: () => open,
    close: finish,
  };
}

/** A full-screen "¡Se abrió!" moment. Resolves when the kid taps the button (or after 6 s). */
export function celebrate({ title, sub = '', icon = ICONS.star, say: sayText = '' }) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'cel';
    el.innerHTML = `<div class="cel-in"><div class="cel-ic">${icon}</div><div class="cel-t">${esc(title)}</div>${sub ? `<p>${esc(sub)}</p>` : ''}<button class="btn go big" data-ok>¡Genial!</button></div>`;
    document.body.appendChild(el);
    confetti(el, 50);
    sfx.unlock();
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      el.remove();
      resolve();
    };
    el.querySelector('[data-ok]').addEventListener('click', () => {
      sfx.click();
      end();
    });
    setTimeout(end, 7000);
  });
}
