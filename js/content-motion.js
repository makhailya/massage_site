/** SPA-012–014: the same absolute scroll geometry drives all content effects.
 * One queued frame per event, no time-driven loops or scroll capture.
 */
import { clampProgress, smoothStep } from './scene/core/scroll.js';
import { DisposableRegistry } from './scene/core/lifecycle.js';

export function sectionProgress(top, height, viewport) {
  return clampProgress((viewport - top) / Math.max(1, viewport + height));
}

export function videoEmphasis(progress) {
  // Reveal → hold the focal frame → release; reversible, independent of direction.
  return smoothStep((progress - .20) / .30) * (1 - smoothStep((progress - .75) / .25));
}

export function createContentMotion({ services, video, about }) {
  const life = new DisposableRegistry();
  const sections = [[services, '--services-progress'], [video, '--video-progress'], [about, '--about-progress']].filter(([el]) => el);
  const list = services?.querySelector('.price-list');
  const cards = [...(list?.children || [])];
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  let active = false;
  let frame = null;
  let point = null;
  let lastCard = null;
  const values = new WeakMap();

  function write(el, key, value) {
    if (!el) return;
    let cache = values.get(el);
    if (!cache) { cache = new Map(); values.set(el, cache); }
    if (cache.get(key) === value) return;
    cache.set(key, value);
    el.style.setProperty(key, value);
  }

  function resetPointer(card) {
    write(card, '--card-tilt-x', '0deg');
    write(card, '--card-tilt-y', '0deg');
    write(card, '--card-light-x', '50%');
    write(card, '--card-light-y', '50%');
  }

  function refresh() {
    frame = null;
    if (!active || life.disposed) return;
    // Read all geometry before writing; section containers are not transformed.
    const vh = window.innerHeight;
    const readings = sections.map(([el, key]) => {
      const r = el.getBoundingClientRect();
      return {el,key,p:sectionProgress(r.top,r.height,vh)};
    });
    let tilt = null;
    if (point && fine.matches) {
      const r = point.card.getBoundingClientRect();
      if (r.width && r.height && r.bottom > 0 && r.top < vh) {
        const x = clampProgress((point.x-r.left)/r.width);
        const y = clampProgress((point.y-r.top)/r.height);
        tilt = {card:point.card,x,y};
      }
    }
    for (const {el,key,p} of readings) {
      write(el,key,p.toFixed(5));
      if (el === video) write(el,'--video-emphasis',videoEmphasis(p).toFixed(5));
      if (el === services) {
        cards.forEach((card,i) => write(card,'--card-reveal',smoothStep((p-.06-i*.065)/.30).toFixed(5)));
      }
    }
    if (lastCard && lastCard !== tilt?.card) resetPointer(lastCard);
    lastCard = tilt?.card || null;
    if (tilt) {
      write(lastCard,'--card-tilt-x',`${((.5-tilt.y)*6).toFixed(2)}deg`);
      write(lastCard,'--card-tilt-y',`${((tilt.x-.5)*6).toFixed(2)}deg`);
      write(lastCard,'--card-light-x',`${(tilt.x*100).toFixed(1)}%`);
      write(lastCard,'--card-light-y',`${(tilt.y*100).toFixed(1)}%`);
    }
  }

  function queue() {
    if (active && !life.disposed && frame === null) frame = requestAnimationFrame(refresh);
  }

  function setActive(next) {
    if (life.disposed) return;
    active = Boolean(next);
    document.body.classList.toggle('motion-content-active',active);
    if (active) queue();
    else {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      point = null;
      if (lastCard) resetPointer(lastCard);
      lastCard = null;
    }
  }

  const clearPointer = () => { point = null; queue(); };
  if (list) {
    life.addListener(list,'pointermove',event => {
      if (!active || !fine.matches || event.pointerType !== 'mouse' || event.buttons) return;
      const card = event.target instanceof Element && event.target.closest('.price-row');
      if (card && cards.includes(card)) {
        point = {card,x:event.clientX,y:event.clientY};
        queue();
      } else clearPointer();
    },{passive:true});
    life.addListener(list,'pointerleave',clearPointer,{passive:true});
    life.addListener(list,'pointercancel',clearPointer,{passive:true});
  }
  life.addListener(fine,'change',clearPointer);
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(queue);
    sections.forEach(([el])=>ro.observe(el));
    life.addObserver(ro);
  }
  return {
    queue,
    // Derived exclusively from browser scroll geometry, not wheel deltas.
    scrolled() { point=null; queue(); },
    setActive,
    dispose() { setActive(false); life.dispose(); },
  };
}
