/* ARCHITETTURA SONORA — pré-visualização fotográfica
   Recolore a foto-base de cada peça (gerada por ferramentas/gerar_bases.py):
   - CORPO: textura/cor escolhida × luz e sombra da foto (mantém poros e volumes)
   - METAL: acabamento escolhido aplicado pelo brilho da própria foto
   AS.compose(spec) → Promise<dataURL> | null (quando a peça não tem foto-base) */
(function () {
  const B = window.AS_BASES || {};
  const imgCache = {}, pixCache = {}, outCache = {};

  const load = src => imgCache[src] || (imgCache[src] = new Promise((ok, err) => {
    const im = new Image(); im.onload = () => ok(im); im.onerror = err; im.src = src;
  }));

  function pixels(im, w, h, fit) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true });
    if (fit) { // "cover": textura preenche a caixa do corpo
      const s = Math.max(w / im.width, h / im.height), dw = im.width * s, dh = im.height * s;
      x.imageSmoothingQuality = "high";
      x.drawImage(im, (w - dw) / 2, (h - dh) / 2, dw, dh);
    } else x.drawImage(im, 0, 0, w, h);
    return x.getImageData(0, 0, w, h).data;
  }
  // textura: repete a amostra em tamanho próximo do real, espelhada (sem emendas e sem borrar)
  function texPixels(im, w, h, tilePx) {
    const s = tilePx ? tilePx / im.width : Math.min(2.2, Math.max(1, (w / 2.6) / im.width));
    const tw = Math.max(8, Math.round(im.width * s)), th = Math.max(8, Math.round(im.height * s));
    const tile = document.createElement("canvas"); tile.width = tw * 2; tile.height = th * 2;
    const t = tile.getContext("2d"); t.imageSmoothingQuality = "high";
    [[1, 1, 0, 0], [-1, 1, 2, 0], [1, -1, 0, 2], [-1, -1, 2, 2]].forEach(([sx, sy, ox, oy]) => {
      t.setTransform(sx, 0, 0, sy, ox * tw, oy * th); t.drawImage(im, 0, 0, tw, th);
    });
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.fillStyle = x.createPattern(tile, "repeat"); x.fillRect(0, 0, w, h);
    return x.getImageData(0, 0, w, h).data;
  }

  // largura aproximada do corpo (cm) para a textura ficar em escala real
  const SAMPLE_CM = 13;
  const WIDTH_CM = {
    "small-cylinder": 24, "medium-cylinder": 22, "tall-cylinder": 22, "big-cylinder": 27,
    "sphere-360": 36, "spherina-air": 30, "spherina-pluma": 30, "cubino": 30, "cube-400": 40,
    "cube-400-ipogeo": 40, "cube-400-2lv": 40, "cube-2lv": 40, "icarus": 27, "icarus-sub": 27,
    "icarus-multiwall": 27, "icarus-multiceiling": 22, "icarus-multistand": 30, "daedalus": 14,
    "table-tall-cylinder": 22, "table-big-cylinder": 27, "table-cubino": 30, "table-cube-400": 40,
    "table-cube-400-2lv": 40, "table-cube-2lv": 40,
  };

  async function basePixels(key) {
    if (pixCache[key]) return pixCache[key];
    const b = B[key];
    const [im, mp] = await Promise.all([load(b.src), load(b.map)]);
    return (pixCache[key] = { base: pixels(im, b.w, b.h), map: pixels(mp, b.w, b.h) });
  }

  const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };

  function finishStops(fin, ral) {
    const F = (window.AS && AS.FIN) || {};
    if (fin === "ral") {
      const [r, g, b] = hex(ral || "#777777");
      const k = (c, f) => Math.max(0, Math.min(255, Math.round(f < 0 ? c * (1 + f) : c + (255 - c) * f)));
      return [-.55, -.25, 0, .18, .35].map(f => [k(r, f), k(g, f), k(b, f)]);
    }
    // paletas próprias para fotos (do escuro ao claro), com contraste de metal real
    const PHOTO = {
      polished: ["#25292d", "#4d5359", "#858c93", "#c3c8cc", "#eef0f2"],
      satin: ["#4a4e52", "#6e7378", "#959a9f", "#b5b9bd", "#cfd2d5"],
      brass: ["#33260f", "#5f4724", "#8f6f3c", "#b8955a", "#d9bd88"],
      gunmetal: ["#1f2225", "#3a3f43", "#575d62", "#767c81", "#959a9e"],
    };
    if (PHOTO[fin]) return PHOTO[fin].map(hex);
    const st = (F[fin] || F.black).slice().map(hex);
    // ordena do mais escuro ao mais claro para usar como mapa de brilho
    return st.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
  }
  function gmap(stops, t) {
    t = Math.max(0, Math.min(1, t)) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(t)), f = t - i, a = stops[i], b = stops[i + 1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  }

  // qual acabamento recolore as partes metálicas da foto
  function metalFinish(spec) {
    const s = spec.shape || "";
    if (s.startsWith("icarus") || ["multiwall", "multiceiling", "multistand", "icarus"].includes(s)) return [spec.metal, "polished"];
    if (s === "daedalus") return [spec.cover, "alu"];
    if (s === "sub" || s.endsWith("legs")) return [spec.legs, "alu"];
    return [spec.base, "black"];
  }

  async function compose(key, spec) {
    const b = B[key];
    if (!b) return null;
    const m = spec.material || {};
    let [fin, photoFin] = metalFinish(spec);
    if (b.photoFinish) photoFin = b.photoFinish;   // acabamento que aparece na foto-base
    const id = JSON.stringify([key, m.img, m.paint, m.hex, !!m.gloss, !!m.smooth, fin, spec.ral, spec.baseRal]);
    if (outCache[id]) return outCache[id];
    const { base, map } = await basePixels(key);
    const [x0, y0, x1, y1] = b.box, bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    let tex = null, flat = null;
    if (m.paint) flat = hex(m.paint);
    else if (m.img) {
      const ti = await load(m.img);
      // textura em escala real: a amostra representa ~SAMPLE_CM; o corpo tem WIDTH_CM de largura
      const wcm = WIDTH_CM[key] || 30;
      const tile = Math.max(60, bw * SAMPLE_CM / wcm);
      // concretos (grão fino) repetem em escala real; pedras e Klondike cobrem o corpo inteiro (veios contínuos)
      tex = /swatches\/cn[pwr]?\.jpg/.test(m.img) ? texPixels(ti, bw, bh, tile) : pixels(ti, bw, bh, true);
    }
    else flat = hex(m.hex || "#999999");
    const dark = f => f === "black" || f === "alu";
    // mantém o metal da foto só quando o acabamento pedido é o mesmo da foto
    const keepMetal = !fin || (dark(fin) && dark(photoFin)) || (fin === photoFin && photoFin !== "polished");
    const stops = keepMetal ? null : finishStops(fin, spec.baseRal || spec.ral);
    const [mr0, mr1] = b.metalRange, mspan = Math.max(8, mr1 - mr0);
    const mean = b.mean || 128, detailK = b.detail != null ? b.detail : (m.smooth ? .2 : (m.paint ? .4 : .3));
    const out = new Uint8ClampedArray(base.length);
    for (let i = 0, p = 0; i < base.length; i += 4, p++) {
      const r = base[i], g = base[i + 1], bl = base[i + 2], a = base[i + 3];
      const isBody = map[i] > 127, isMetal = map[i + 1] > 127;
      if (isBody) {
        const shadeN = map[i + 2] / 128;                       // luz/sombra (1 = média)
        const lum = .299 * r + .587 * g + .114 * bl;
        let detail = lum / Math.max(1, shadeN * mean);           // poros e textura fina da foto
        detail = 1 + (Math.max(.55, Math.min(1.45, detail)) - 1) * detailK;
        let c;
        if (tex) { const x = p % b.w - x0, y = (p / b.w | 0) - y0, j = (Math.max(0, Math.min(bh - 1, y)) * bw + Math.max(0, Math.min(bw - 1, x))) * 4; c = [tex[j], tex[j + 1], tex[j + 2]]; }
        else c = flat;
        let k = Math.pow(shadeN, 1.08) * detail;
        if (b.sphere) { // volume esférico: luz do alto à esquerda, borda mais escura
          const [scx, scy, sr] = b.sphere, dx = (p % b.w - scx) / sr, dy = ((p / b.w | 0) - scy) / sr;
          const d2 = Math.min(1, dx * dx + dy * dy), nz = Math.sqrt(1 - d2);
          const light = Math.max(0, -.45 * dx - .55 * dy + .7 * nz);
          k *= .5 + .62 * light;
        }
        let o0 = c[0] * k, o1 = c[1] * k, o2 = c[2] * k;
        if (m.gloss) { const h = Math.min(.35, Math.max(0, shadeN - 1.12) * 1.1); o0 += (255 - o0) * h; o1 += (255 - o1) * h; o2 += (255 - o2) * h; }
        out[i] = o0; out[i + 1] = o1; out[i + 2] = o2; out[i + 3] = a;
      } else if (isMetal && stops) {
        const lum = .299 * r + .587 * g + .114 * bl;
        const t = (lum - mr0) / mspan;
        const c = gmap(stops, .05 + Math.pow(Math.max(0, Math.min(1, t)), 1.5) * .95);
        out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = a;
      } else {
        out[i] = r; out[i + 1] = g; out[i + 2] = bl; out[i + 3] = a;
      }
    }
    const c = document.createElement("canvas"); c.width = b.w; c.height = b.h;
    c.getContext("2d").putImageData(new ImageData(out, b.w, b.h), 0, 0);
    const url = c.toDataURL("image/png");
    const keys = Object.keys(outCache); if (keys.length > 60) delete outCache[keys[0]];
    return (outCache[id] = url);
  }

  window.AS = Object.assign(window.AS || {}, { compose, hasBase: k => !!B[k] });
})();
