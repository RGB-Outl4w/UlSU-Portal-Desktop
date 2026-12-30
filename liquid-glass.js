// The glass itself is CSS. Only floating surfaces need an optical edge.
// Build a small displacement texture from geometry, never from page content.
const liquidGlass = (() => {
  const root = document.documentElement;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const transparency = matchMedia('(prefers-reduced-transparency: reduce)');
  let stop = () => {};

  function lens(width, height, radius) {
    const canvas = document.createElement('canvas');
    const w = canvas.width = Math.ceil(width / 2);
    const h = canvas.height = Math.ceil(height / 2);
    const ctx = canvas.getContext('2d');
    const map = ctx.createImageData(w, h);
    const r = Math.min(radius / 2, w / 2, h / 2);
    // Signed distance to a rounded rectangle. Only its outer 12px bend light.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x + .5 - w / 2, dy = y + .5 - h / 2;
        const u = Math.max(0, Math.abs(dx) - w / 2 + r);
        const v = Math.max(0, Math.abs(dy) - h / 2 + r);
        const d = Math.hypot(u, v);
        const f = d ? 112 * Math.max(0, 1 - Math.abs(r - d) / 6) ** 2 / d : 0;
        const i = (y * w + x) * 4;
        map.data[i] = 128 - Math.sign(dx) * u * f;
        map.data[i + 1] = 128 - Math.sign(dy) * v * f;
        map.data[i + 3] = 255;
      }
    }
    ctx.putImageData(map, 0, 0);
    return canvas.toDataURL();
  }

  function optics() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.position = 'absolute';
    svg.setAttribute('aria-hidden', 'true');
    document.body.append(svg);
    const panels = document.querySelectorAll('#tabbar, #settings, #profile, #palette');
    const dimensions = new WeakMap();
    const pending = new WeakSet();
    const resize = new ResizeObserver(entries => {
      for (const { target, borderBoxSize: [size] } of entries) {
        if (!size.inlineSize || !size.blockSize) continue;
        const id = 'lens-' + target.id;
        let filter = svg.querySelector('#' + id);
        // The SVG scales its previous lens during a height animation. Measure
        // once more at rest, including when the last frame rounded to the same size.
        const animation = target.morphing;
        if (filter && animation?.playState === 'running') {
          if (!pending.has(animation)) {
            pending.add(animation);
            animation.finished.then(() => {
              if (!svg.isConnected || animation !== target.morphing) return;
              resize.unobserve(target);
              resize.observe(target);
            }, () => {}); // replaced by the next morph
          }
          continue;
        }
        if (!filter) {
          filter = document.createElementNS(ns, 'filter');
          filter.id = id;
          filter.setAttribute('x', '0');
          filter.setAttribute('y', '0');
          filter.setAttribute('width', '100%');
          filter.setAttribute('height', '100%');
          filter.setAttribute('color-interpolation-filters', 'sRGB');
          filter.innerHTML = '<feImage x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="rim"/><feDisplacementMap in="SourceGraphic" in2="rim" xChannelSelector="R" yChannelSelector="G" scale="15"/>';
          svg.append(filter);
        }
        const { inlineSize: w, blockSize: h } = size;
        const radius = parseFloat(getComputedStyle(target).borderTopLeftRadius);
        const key = [w, h, radius].join('/');
        if (dimensions.get(target) === key) continue;
        dimensions.set(target, key);
        filter.firstElementChild.setAttribute('href', lens(w, h, radius));
        target.style.setProperty('--lens', 'url(#' + id + ')');
      }
    });
    panels.forEach(panel => resize.observe(panel));
    return () => {
      resize.disconnect();
      panels.forEach(panel => panel.style.removeProperty('--lens'));
      svg.remove();
    };
  }

  function apply(enabled, opaque) {
    stop();
    root.removeAttribute('data-glass');
    if (!enabled) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    let clearOptics, lit;
    const fades = new Map();
    function resetLight(panel) {
      fades.get(panel)?.cancel();
      fades.delete(panel);
      panel.style.removeProperty('--shine-x');
      panel.style.removeProperty('--shine-y');
      panel.style.removeProperty('--light');
    }
    function clearLight() {
      if (lit) resetLight(lit);
      for (const panel of fades.keys()) resetLight(panel);
      lit = null;
    }
    // Keep the last reflection in place while it fades, even across adjacent cards.
    function fade(panel, on) {
      const start = getComputedStyle(panel).getPropertyValue('--light');
      fades.get(panel)?.cancel();
      panel.style.setProperty('--light', on ? '1' : '0');
      const animation = panel.animate([{ '--light': start }, { '--light': on ? '1' : '0' }],
        { duration: on ? 160 : 340, easing: 'ease-out' });
      fades.set(panel, animation);
      animation.onfinish = () => {
        if (fades.get(panel) !== animation) return;
        fades.delete(panel);
        if (!on) resetLight(panel);
      };
    }
    function leave() {
      if (lit) fade(lit, false);
      lit = null;
    }
    function refresh() {
      clearOptics?.();
      clearLight();
      const solid = opaque || transparency.matches;
      root.dataset.glass = solid ? 'solid' : 'clear';
      // Some Android GPU stacks fail on SVG displacement inside backdrop-filter.
      // WebView uses the CSS highlights and frosted layer alone.
      clearOptics = solid || window.portal.platform === 'android' ? null : optics();
    }
    refresh();
    transparency.addEventListener('change', refresh, options);
    motion.addEventListener('change', clearLight, options);
    document.addEventListener('pointermove', event => {
      if (motion.matches || event.pointerType !== 'mouse') return;
      const panel = event.target.closest('.hero, .card, .btn, .tool-btn, .icon-btn, .chip-btn, .act, .tile-move, .tile-x, .tile-size, .bubble, .send, .seg, #nav');
      if (panel !== lit) {
        leave();
        if (panel) fade(panel, true);
        lit = panel;
      }
      if (!panel) return;
      const rect = panel.getBoundingClientRect();
      panel.style.setProperty('--shine-x', Math.round(event.clientX - rect.x) + 'px');
      panel.style.setProperty('--shine-y', Math.round(event.clientY - rect.y) + 'px');
    }, options);
    document.documentElement.addEventListener('pointerleave', leave, options);
    window.addEventListener('blur', leave, options);
    stop = () => {
      controller.abort();
      clearLight();
      clearOptics?.();
      stop = () => {};
    };
  }
  return { apply };
})();
