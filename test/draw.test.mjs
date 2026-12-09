import test from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, SLOTS, COSMETIC_SLOTS, BOTS, defaultConfig, slotOptions } from '../public/game/parts.js?v=__V__';
import { machineSVG, partIcon, cosmeticIcon, MACHINE_CSS } from '../public/game/draw.js?v=__V__';

const BASE = { cuerpo: 'caja', ruedas: 'chicas', frenteArriba: 'nada', frenteAbajo: 'nada', techo: 'nada', atras: 'nada' };

// Minimal well-formedness check: every opened tag is closed in order.
function wellFormed(svg) {
  const stack = [];
  for (const m of svg.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g)) {
    const [, close, name, , self] = m;
    if (self) continue;
    if (close) assert.equal(stack.pop(), name, `unbalanced </${name}>`);
    else stack.push(name);
  }
  assert.equal(stack.length, 0, `unclosed: ${stack.join(',')}`);
  assert.ok(!/NaN|undefined|null/.test(svg), 'no NaN/undefined in svg');
}

test('every part has a distinct, well-formed machine drawing and an icon', () => {
  const seen = new Map();
  for (const slot of SLOTS) {
    for (const id of slotOptions(slot)) {
      const svg = machineSVG({ ...BASE, [slot]: id }, {});
      wellFormed(svg);
      assert.ok(svg.startsWith('<svg'));
      if (BASE[slot] !== id) {
        assert.ok(!seen.has(svg), `${id} looks like ${seen.get(svg)}`);
        seen.set(svg, id);
      }
      const icon = partIcon(id);
      wellFormed(icon);
      assert.ok(icon.includes('viewBox'));
    }
  }
});

test('every slot has its own group so the client can animate breaks', () => {
  const svg = machineSVG(defaultConfig(), {});
  for (const slot of SLOTS) assert.ok(svg.includes(`class="p-${slot}"`), slot);
  for (const k of ['piloto', 'calcomania', 'antena']) assert.ok(svg.includes(`class="p-${k}"`), k);
});

test('saws spin, the hammer swings, flames and rotors have their hooks', () => {
  assert.match(machineSVG({ ...BASE, frenteArriba: 'sierra' }), /class="spin"[^>]*transform-box:fill-box/);
  assert.match(machineSVG({ ...BASE, techo: 'martillo' }), /class="swing"[^>]*transform-box:fill-box/);
  assert.match(machineSVG({ ...BASE, atras: 'turbo' }), /class="flame"/);
  assert.match(machineSVG({ ...BASE, techo: 'helice' }), /class="rotor"/);
  for (const k of ['.spin', '.swing.go', '.flame', '.rotor']) assert.ok(MACHINE_CSS.includes(k), k);
});

test('options: flip, broken, flipped, superOn, size, big', () => {
  const cfg = { ...BASE, frenteArriba: 'sierra', frenteAbajo: 'escudo' };
  const plain = machineSVG(cfg, {});
  assert.ok(!plain.includes('mirror'));
  assert.ok(machineSVG(cfg, {}, { flip: true }).includes('matrix(-1 0 0 1'));
  const broken = machineSVG(cfg, {}, { broken: ['frenteArriba'] });
  assert.ok(!broken.includes('class="spin"'), 'a broken part is not drawn');
  assert.ok(broken.includes('class="p-frenteArriba"'), 'but its group stays for the fall animation');
  assert.ok(machineSVG(cfg, {}, { flipped: true }).includes('class="flipped"'));
  assert.ok(machineSVG(cfg, {}, { superOn: true }).includes('super-aura'));
  assert.ok(machineSVG(cfg, {}, { size: 300 }).includes('width="300"'));
  assert.ok(machineSVG(cfg, {}, { big: true }).includes('class="big"'));
  assert.ok(machineSVG(BOTS[6].cfg, BOTS[6].look).includes('class="big"'), 'the boss is drawn bigger');
});

test('cosmetics change the picture', () => {
  const base = machineSVG(BASE, {});
  for (const [slot, def] of Object.entries(COSMETIC_SLOTS)) {
    const key = slot;
    const outs = new Set(def.options.map((o) => machineSVG(BASE, { [key]: o.id })));
    assert.equal(outs.size, def.options.length, `${slot} options must all look different`);
    for (const o of def.options) wellFormed(cosmeticIcon(slot, o.id));
  }
  assert.ok(base.includes('#FFC53D'));
});

test('all bots and 100 random builds render well-formed svg', () => {
  for (const b of BOTS) wellFormed(machineSVG(b.cfg, b.look, { flip: true }));
  let s = 11;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 100; i++) {
    const cfg = Object.fromEntries(SLOTS.map((k) => [k, slotOptions(k)[Math.floor(rnd() * slotOptions(k).length)]]));
    wellFormed(machineSVG(cfg, {}, { flipped: i % 3 === 0, superOn: i % 5 === 0 }));
  }
  assert.ok(Object.keys(PARTS).length > 30);
});
