/*
 * Student characters: an animal + an accessory, drawn from one SVG sprite (js/avatar-data.js, Microsoft Fluent Emoji).
 *   NA.avatar(spec, size)        -> <span class="avatar avatar--size"> with the drawing inside
 *   NA.setAvatar(el, spec)       -> change an existing avatar in place (no layout jump)
 * The drawing is a 100 x 100 canvas, so it looks the same at 24 px and at 220 px; every size is only CSS (css/room.css).
 * Layout formulas are the ones of BeratMana (assets: animal fits 64 % of the canvas, accessories are placed per animal).
 */
(function () {
  const NA = window.NA, R = NA.Room, D = NA.AvatarData;
  const NS = 'http://www.w3.org/2000/svg';
  const CANVAS = 100, ANIMAL_W = 64;

  function ensureSprite() {
    if (document.getElementById('avatar-sprite')) return;
    const tpl = document.createElement('template');
    tpl.innerHTML = D.sprite;
    const svg = tpl.content.firstElementChild;
    if (!svg) return;
    svg.id = 'avatar-sprite';
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden');
    document.body.prepend(svg);
  }

  const shiftOf = (accessory, animal) => {
    if (accessory === 'none') return { y: 0, scale: 1 };
    const a = D.config.accessories[accessory];
    if (!a) return { y: 0, scale: 1 };
    const own = D.config.placement[animal] && D.config.placement[animal][accessory] && D.config.placement[animal][accessory].animalShiftY;
    return { y: own !== undefined ? own : a.animalShiftY, scale: a.animalScale };
  };
  function accessoryTransform(animal, accessory) {
    if (accessory === 'none') return null;
    const a = D.config.accessories[accessory];
    const p = D.config.placement[animal] && D.config.placement[animal][accessory];
    const b = D.box[accessory];
    if (!a || !p || !b) return null;
    const unit = ANIMAL_W / 100;
    const cx = CANVAS / 2 + p.x * unit, cy = CANVAS / 2 + p.y * unit;
    const k = (a.size * unit * (p.scale || 1)) / b.w;
    const r = (n) => Math.round(n * 10000) / 10000;
    return { transform: `translate(${r(cx)} ${r(cy)}) rotate(${a.rotate}) scale(${r(k)}) translate(${r(-b.w / 2)} ${r(-b.h / 2)})`, w: b.w, h: b.h };
  }

  function paint(svg, spec) {
    const fig = svg.querySelector('.avatar__fig');
    const animal = fig.querySelector('use');
    animal.setAttribute('href', `#a-${spec.animal}`);
    const old = fig.querySelector('.avatar__acc');
    if (old) old.remove();
    const t = accessoryTransform(spec.animal, spec.accessory);
    if (t) {
      const acc = document.createElementNS(NS, 'use');
      acc.setAttribute('class', 'avatar__acc');
      acc.setAttribute('href', `#x-${spec.accessory}`);
      acc.setAttribute('width', t.w);
      acc.setAttribute('height', t.h);
      acc.setAttribute('transform', t.transform);
      fig.appendChild(acc);
    }
    const fit = shiftOf(spec.accessory, spec.animal);
    fig.style.setProperty('--fig-y', fit.y + '%');
    fig.style.setProperty('--fig-scale', String(fit.scale));
  }

  NA.avatarLabel = (spec) => (spec.accessory === 'none' ? R.ANIMAL_LABEL[spec.animal] : `${R.ANIMAL_LABEL[spec.animal]} memakai ${R.ACCESSORY_LABEL[spec.accessory].toLowerCase()}`);

  NA.setAvatar = function (el, input) {
    const spec = { animal: input.animal, accessory: input.accessory || 'none' };
    const key = `${spec.animal}|${spec.accessory}`;
    if (el.dataset.avatar === key) return el;
    el.dataset.avatar = key;
    let svg = el.querySelector(':scope > svg');
    if (!svg) {
      svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', `0 0 ${CANVAS} ${CANVAS}`);
      svg.setAttribute('focusable', 'false');
      svg.setAttribute('aria-hidden', 'true');
      const fig = document.createElementNS(NS, 'g');
      fig.setAttribute('class', 'avatar__fig');
      const use = document.createElementNS(NS, 'use');
      use.setAttribute('width', CANVAS);
      use.setAttribute('height', CANVAS);
      fig.appendChild(use);
      svg.appendChild(fig);
      el.replaceChildren(svg);
    }
    paint(svg, spec);
    if (el.getAttribute('role') === 'img') el.setAttribute('aria-label', NA.avatarLabel(spec));
    return el;
  };

  // size: xs 28 | sm 40 | md 56 | lg 96 | hero (fills its box)
  NA.avatar = function (spec, size, labelled) {
    ensureSprite();
    const el = document.createElement('span');
    el.className = `avatar avatar--${size || 'sm'}`;
    if (labelled) el.setAttribute('role', 'img'); else el.setAttribute('aria-hidden', 'true');
    return NA.setAvatar(el, spec || { animal: 'cat', accessory: 'none' });
  };
})();
