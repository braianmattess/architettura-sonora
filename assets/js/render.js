/* ARCHITETTURA SONORA — desenho das peças em SVG
   AS.render(spec) devolve o markup <svg>.
   spec = {
     shape,                       // ver SHAPES no fim do arquivo
     material: { img, hex, paint, gloss, smooth },   // corpo
     metal, base, legs, cover,    // acabamentos: black | polished | satin | brass | gunmetal | alu | ral
     ral: "#rrggbb",              // cor RAL escolhida (corpo ou base)
     baseRal: "#rrggbb",
     glassFlat: bool,             // mesas: tampo plano sem suportes
     light: bool,                 // iluminação (brilho sob a peça)
     uid                          // prefixo único p/ ids
   }
*/
(function () {
  const W = 600, H = 700, G = 640; // largura, altura, linha do chão

  const FIN = {
    black:    ["#0d0d0d", "#2c2c2c", "#141414", "#272727", "#0b0b0b"],
    alu:      ["#121212", "#353535", "#191919", "#2e2e2e", "#0f0f0f"],
    polished: ["#59606a", "#f3f5f7", "#8b939b", "#fbfcfd", "#4a5158"],
    satin:    ["#7c8288", "#c6cacd", "#9ea3a8", "#babec1", "#757b80"],
    brass:    ["#4a3820", "#b48f52", "#6d5533", "#a5824b", "#3b2d19"],
    gunmetal: ["#2b2f33", "#6f757a", "#3b4044", "#60666b", "#272a2e"],
  };

  function shade(hex, k) { // k<0 escurece, k>0 clareia
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const f = v => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
    return "#" + [f(r), f(g), f(b)].map(v => v.toString(16).padStart(2, "0")).join("");
  }

  function finStops(fin, ral) {
    if (fin === "ral") { const c = ral || "#7a7a7a"; return [shade(c, -.35), shade(c, .18), shade(c, -.12), shade(c, .1), shade(c, -.4)]; }
    return FIN[fin] || FIN.black;
  }

  function defs(u, s) {
    const m = s.material || {};
    const paint = m.paint; // cor sólida (preto fosco / RAL)
    const base = paint || m.hex || "#999";
    const img = !paint && m.img ? `<image href="${m.img}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>` : "";
    const lin = (id, stops, x2 = 1, y2 = 0) =>
      `<linearGradient id="${u}-${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a ?? 1}"/>`).join("")}</linearGradient>`;
    const fin = (id, f, ral, vertical) => {
      const st = finStops(f, ral);
      return lin(id, [[0, st[0]], [.28, st[1]], [.5, st[2]], [.72, st[3]], [1, st[4]]], vertical ? 0 : 1, vertical ? 1 : 0);
    };
    const cyl = [[0, "#000", .5], [.2, "#000", .1], [.33, "#fff", .16], [.46, "#fff", 0], [.78, "#000", .24], [1, "#000", .58]];
    return `<defs>
      <pattern id="${u}-mat" patternUnits="userSpaceOnUse" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="${base}"/>${img}
      </pattern>
      ${lin("cylV", cyl)}
      ${lin("cylH", cyl, 0, 1)}
      ${lin("top", [[0, "#fff", .2], [1, "#fff", .05]], 0, 1)}
      ${lin("gloss", [[0, "#fff", 0], [.26, "#fff", 0], [.31, "#fff", .45], [.36, "#fff", 0], [.62, "#fff", 0], [.66, "#fff", .12], [.7, "#fff", 0]])}
      <radialGradient id="${u}-sph" cx=".36" cy=".3" r=".78">
        <stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".32" stop-color="#fff" stop-opacity="0"/>
        <stop offset=".72" stop-color="#000" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity=".66"/>
      </radialGradient>
      <radialGradient id="${u}-shadow" cx=".5" cy=".5" r=".5">
        <stop offset="0" stop-color="#000" stop-opacity=".32"/><stop offset="1" stop-color="#000" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="${u}-glow" cx=".5" cy=".5" r=".5">
        <stop offset="0" stop-color="#ffe2b0" stop-opacity=".95"/><stop offset=".35" stop-color="#ffc77a" stop-opacity=".45"/>
        <stop offset="1" stop-color="#ffb35c" stop-opacity="0"/>
      </radialGradient>
      ${fin("metal", s.metal || "polished", s.ral)}
      ${fin("metalV", s.metal || "polished", s.ral, true)}
      ${fin("base", s.base || "black", s.baseRal)}
      ${fin("legs", s.legs || "alu")}
      ${fin("cover", s.cover || "alu")}
      ${fin("dark", "black")}
      ${lin("glass", [[0, "#1d1d1d", .62], [.5, "#3a3a3a", .5], [1, "#151515", .66]])}
      <pattern id="${u}-grille" patternUnits="userSpaceOnUse" width="5" height="5">
        <rect width="5" height="5" fill="#141414"/><circle cx="2.5" cy="2.5" r="1.1" fill="#2e2e2e"/>
      </pattern>
      <filter id="${u}-grain" x="0" y="0" width="1" height="1">
        <feTurbulence type="fractalNoise" baseFrequency="${m.smooth ? .7 : 1.25}" numOctaves="2" seed="7" result="n"/>
        <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.1 0 0 0 -.45" result="a"/>
        <feComposite in="a" in2="SourceGraphic" operator="in"/>
      </filter>
      <filter id="${u}-blur"><feGaussianBlur stdDeviation="10"/></filter>
    </defs>`;
  }

  // ---------------------------------------------------------- camadas de material
  function body(u, s, shapeFn, shadeId) {
    const m = s.material || {};
    let out = shapeFn(`fill="url(#${u}-mat)"`);
    if (shadeId) out += shapeFn(`fill="url(#${u}-${shadeId})"`);
    out += shapeFn(`fill="#000" filter="url(#${u}-grain)" opacity="${m.paint ? .2 : (m.smooth ? .14 : .3)}"`);
    if (m.gloss) out += shapeFn(`fill="url(#${u}-gloss)"`);
    return `<g>${out}</g>`;
  }

  const P = { // primitivas → função(attrs) que devolve o elemento
    path: d => a => `<path d="${d}" ${a}/>`,
    ell: (cx, cy, rx, ry) => a => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" ${a}/>`,
    rect: (x, y, w, h, r = 0) => a => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${a}/>`,
    circ: (cx, cy, r) => a => `<circle cx="${cx}" cy="${cy}" r="${r}" ${a}/>`,
    poly: pts => a => `<polygon points="${pts.map(p => p.join(",")).join(" ")}" ${a}/>`,
  };

  function shadow(u, cx, w, y = G) {
    return `<ellipse cx="${cx}" cy="${y}" rx="${w * .62}" ry="${w * .07}" fill="url(#${u}-shadow)"/>`;
  }

  // cilindro vertical
  function cylV(u, s, cx, top, w, h) {
    const rx = w / 2, ry = w * .11;
    const side = P.path(`M${cx - rx},${top} L${cx - rx},${top + h} A${rx},${ry} 0 0 0 ${cx + rx},${top + h} L${cx + rx},${top} A${rx},${ry} 0 0 1 ${cx - rx},${top} Z`);
    const cap = P.ell(cx, top, rx, ry);
    return body(u, s, side, "cylV") + body(u, s, cap, "top");
  }

  // ---------------------------------------------------------- metal com perspectiva
  function mix(a, b, t) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const c = [16, 8, 0].map(sh => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t));
    return "#" + c.map(v => v.toString(16).padStart(2, "0")).join("");
  }
  // cor do metal na posição t (0 = borda esquerda, 1 = direita) — simula reflexo cilíndrico
  function metalAt(fin, ral, t) {
    const st = finStops(fin, ral), pos = [0, .28, .5, .72, 1];
    t = Math.max(0, Math.min(1, t));
    for (let i = 1; i < pos.length; i++) if (t <= pos[i]) return mix(st[i - 1], st[i], (t - pos[i - 1]) / (pos[i] - pos[i - 1]));
    return st[4];
  }
  let gid = 0;
  // gradiente horizontal em coordenadas reais (para anéis e cones)
  function hgrad(fin, ral, x1, x2) {
    const id = "hg" + (++gid);
    const st = finStops(fin, ral);
    return { id, def: `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="0" x2="${x2}" y2="0">${st.map((c, i) => `<stop offset="${[0, .28, .5, .72, 1][i]}" stop-color="${c}"/>`).join("")}</linearGradient>` };
  }
  function bar(x1, y1, x2, y2, w, color, op = 1) {
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${w}" stroke-linecap="butt" opacity="${op}"/>`;
  }

  // gaiola dos cilindros: disco inferior, 6 barras, anel superior e cone deflector
  function cage(u, s, cx, top, w, h, coneMaterial) {
    const fin = s.base || "black", ral = s.baseRal;
    const rx = w / 2, ry = w * .11, bot = top + h, t = 8;
    const g = hgrad(fin, ral, cx - rx, cx + rx);
    let o = `<defs>${g.def}</defs>`;
    // disco inferior (topo + espessura)
    o += `<ellipse cx="${cx}" cy="${bot}" rx="${rx}" ry="${ry}" fill="url(#${g.id})"/>`;
    o += `<path d="M${cx - rx},${bot} A${rx},${ry} 0 0 0 ${cx + rx},${bot} L${cx + rx},${bot + t} A${rx},${ry} 0 0 1 ${cx - rx},${bot + t} Z" fill="url(#${g.id})"/>`;
    o += `<path d="M${cx - rx},${bot} A${rx},${ry} 0 0 0 ${cx + rx},${bot} L${cx + rx},${bot + t} A${rx},${ry} 0 0 1 ${cx - rx},${bot + t} Z" fill="#000" opacity=".25"/>`;
    o += `<ellipse cx="${cx}" cy="${bot}" rx="${rx * .9}" ry="${ry * .9}" fill="#000" opacity=".18"/>`;
    // barras: 6 em volta; as de trás primeiro
    const angles = [30, 90, 150, 210, 270, 330].map(a => a * Math.PI / 180);
    const barAt = (a, op) => {
      const x = cx + rx * .93 * Math.cos(a), dy = ry * .93 * Math.sin(a);
      return bar(x, top + dy, x, bot + dy, 5.5, metalAt(fin, ral, (x - (cx - rx)) / w), op);
    };
    angles.filter(a => Math.sin(a) < 0).forEach(a => { o += barAt(a, .8); });
    // cone
    const cw = rx * .78, apex = top + h * .1;
    const cg = hgrad(fin, ral, cx - cw, cx + cw);
    const conePath = `M${cx - cw},${bot - 2} L${cx},${apex} L${cx + cw},${bot - 2} A${cw},${ry * .78} 0 0 1 ${cx - cw},${bot - 2} Z`;
    if (coneMaterial) o += body(u, s, P.path(conePath), "cylV");
    else o += `<defs>${cg.def}</defs><path d="${conePath}" fill="url(#${cg.id})"/><path d="M${cx},${apex} L${cx + cw},${bot - 2} A${cw},${ry * .78} 0 0 1 ${cx + cw * .1},${bot + ry * .7} Z" fill="#000" opacity=".18"/>`;
    if (s.light) o += `<ellipse cx="${cx}" cy="${bot - h * .35}" rx="${rx * 1.6}" ry="${h * .9}" fill="url(#${u}-glow)" style="mix-blend-mode:screen"/>`;
    angles.filter(a => Math.sin(a) > 0).forEach(a => { o += barAt(a, 1); });
    // anel superior (a metade de trás fica escondida pelo corpo)
    o += `<path d="M${cx - rx},${top} A${rx},${ry} 0 0 0 ${cx + rx},${top} L${cx + rx},${top + 7} A${rx},${ry} 0 0 1 ${cx - rx},${top + 7} Z" fill="url(#${g.id})"/>`;
    return o;
  }

  // projeção oblíqua usada pelos cubos: u = largura, v = profundidade, z = altura
  function cubeProj(x, size, floor) {
    const dx = size * .26, dy = size * .15;
    return (uu, vv, z) => [x + uu + vv * dx / size, floor - vv * dy / size - z];
  }

  // estrutura metálica sob o cubo (Cube 400-TEN): 4 pés, quadro superior e inferior, pirâmide
  function cubeFrame(u, s, x, size, floor, H, fin, ral, opts = {}) {
    const p = cubeProj(x, size, floor), w = 6.5, S = size;
    const col = (uu, vv) => metalAt(fin, ral, .15 + .7 * (p(uu, vv, 0)[0] - x) / (size * 1.26));
    const edge = (a, b, z, op = 1) => { const A = p(a[0], a[1], z), B = p(b[0], b[1], z); return bar(A[0], A[1], B[0], B[1], w, col((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), op); };
    const leg = (uu, vv, op = 1) => { const A = p(uu, vv, 0), B = p(uu, vv, H); return bar(A[0], A[1] + 1, B[0], B[1], w, col(uu, vv), op); };
    const FL = [0, 0], FR = [S, 0], BL = [0, S], BR = [S, S];
    let o = "";
    o += leg(S, S, .85) + leg(0, S, .7);
    if (!opts.noBottom) o += edge(BL, BR, 0, .8) + edge(FL, BL, 0, .8) + edge(FR, BR, 0, .8);
    if (opts.pyramid) {
      const a = S * .2, b = S * .8, ap = p(S / 2, S / 2, H * .82);
      const q = [p(a, a, 0), p(b, a, 0), p(b, b, 0), p(a, b, 0)];
      const g = hgrad(fin, ral, q[0][0], q[2][0]);
      o += `<defs>${g.def}</defs>`;
      o += `<polygon points="${[q[0], q[1], ap].map(v => v.join(",")).join(" ")}" fill="url(#${g.id})"/>`;
      o += `<polygon points="${[q[1], q[2], ap].map(v => v.join(",")).join(" ")}" fill="url(#${g.id})"/><polygon points="${[q[1], q[2], ap].map(v => v.join(",")).join(" ")}" fill="#000" opacity=".32"/>`;
    }
    if (s.light) { const c = p(S / 2, S / 2, H / 2); o += `<ellipse cx="${c[0]}" cy="${c[1]}" rx="${S * .8}" ry="${H * 1.1}" fill="url(#${u}-glow)" style="mix-blend-mode:screen"/>`; }
    o += leg(0, 0) + leg(S, 0);
    if (!opts.noBottom) o += edge(FL, FR, 0);
    if (!opts.noTop) o += edge(FL, FR, H) + edge(FR, BR, H) + edge(FL, BL, H);
    return o;
  }

  // driver horizontal (Icarus, Daedalus, parede): corpo + tampa metálica + tela
  function driver(u, s, x, cy, len, d, opts = {}) {
    const r = d / 2, frx = d * .17, coverFill = opts.coverFill || `url(#${u}-metal)`;
    const sideD = `M${x},${cy - r} L${x + len},${cy - r} A${frx},${r} 0 0 1 ${x + len},${cy + r} L${x},${cy + r} A${frx},${r} 0 0 1 ${x},${cy - r} Z`;
    let o = "";
    o += body(u, s, P.path(sideD), "cylH");
    o += `<ellipse cx="${x + len}" cy="${cy}" rx="${frx + 1}" ry="${r + 1}" fill="${coverFill}"/>`;
    o += `<ellipse cx="${x + len + 1.5}" cy="${cy}" rx="${frx * .78}" ry="${r * .82}" fill="url(#${u}-grille)"/>`;
    o += `<ellipse cx="${x + len + 1.5}" cy="${cy}" rx="${frx * .78}" ry="${r * .82}" fill="url(#${u}-cylH)" opacity=".5"/>`;
    if (opts.rearCover) o += `<path d="M${x},${cy - r} A${frx},${r} 0 0 0 ${x},${cy + r} L${x + 6},${cy + r} A${frx},${r} 0 0 1 ${x + 6},${cy - r} Z" fill="${coverFill}"/>`;
    return o;
  }

  function legs(u, xs, top, bot, w = 7, fill) {
    return xs.map(x => `<rect x="${x - w / 2}" y="${top}" width="${w}" height="${bot - top}" fill="${fill || `url(#${u}-legs)`}"/>`).join("");
  }

  function cube(u, s, x, y, size, opts = {}) {
    const dx = size * .26, dy = size * .15, h = opts.h || size;
    const front = P.rect(x, y, size, h);
    const top = P.poly([[x, y], [x + dx, y - dy], [x + size + dx, y - dy], [x + size, y]]);
    const side = P.poly([[x + size, y], [x + size + dx, y - dy], [x + size + dx, y + h - dy], [x + size, y + h]]);
    let o = body(u, s, front, null);
    o += body(u, s, side, null) + side(`fill="#000" opacity=".3"`);
    o += body(u, s, top, "top");
    return o;
  }

  function glassRound(u, cx, y, rx, flat) {
    let o = "";
    if (!flat) [-.45, 0, .45].forEach(k => { o += `<rect x="${cx + rx * k * .4 - 3}" y="${y}" width="6" height="16" fill="#1a1a1a"/>`; });
    const gy = flat ? y : y - 2;
    o += `<ellipse cx="${cx}" cy="${gy}" rx="${rx}" ry="${rx * .17}" fill="url(#${u}-glass)"/>`;
    o += `<ellipse cx="${cx}" cy="${gy}" rx="${rx}" ry="${rx * .17}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.2"/>`;
    o += `<path d="M${cx - rx},${gy} A${rx},${rx * .17} 0 0 0 ${cx + rx},${gy} L${cx + rx},${gy + 5} A${rx},${rx * .17} 0 0 1 ${cx - rx},${gy + 5} Z" fill="#111" opacity=".7"/>`;
    return o;
  }

  function glassSquare(u, x, y, size, flat) {
    const dx = size * .3, dy = size * .17, t = 6;
    let o = "";
    if (!flat) [[.2, .2], [.8, .2], [.5, .8]].forEach(([a]) => { o += `<rect x="${x + size * a - 3}" y="${y - 10}" width="6" height="14" fill="#1a1a1a"/>`; });
    const yy = y - 12;
    o += `<polygon points="${x},${yy} ${x + dx},${yy - dy} ${x + size + dx},${yy - dy} ${x + size},${yy}" fill="url(#${u}-glass)" stroke="#fff" stroke-opacity=".35"/>`;
    o += `<polygon points="${x},${yy} ${x + size},${yy} ${x + size},${yy + t} ${x},${yy + t}" fill="#111" opacity=".75"/>`;
    o += `<polygon points="${x + size},${yy} ${x + size + dx},${yy - dy} ${x + size + dx},${yy - dy + t} ${x + size},${yy + t}" fill="#000" opacity=".6"/>`;
    return o;
  }

  function wall(x0, x1) { // parede ao fundo, à esquerda
    return `<rect x="0" y="0" width="${x1}" height="${H}" fill="#000" opacity=".045"/><line x1="${x1}" y1="0" x2="${x1}" y2="${H}" stroke="#000" stroke-opacity=".12"/>`;
  }

  // ---------------------------------------------------------- formatos
  const SHAPES = {};

  function cylinderShape(wmm, hmm, opts = {}) {
    return (u, s) => {
      const k = opts.k || .78, w = wmm * k, total = hmm * k, baseH = total * (opts.baseRatio || .2);
      const bodyH = total - baseH, top = G - total, cx = 300;
      let o = shadow(u, cx, w * 1.3);
      if (opts.spike) {
        // base em "aletas" do Small Cylinder
        // três aletas abrindo até o chão + cone central (foto do catálogo)
        const bt = G - baseH, fin = s.base || "black", ral = s.baseRal, R = w * .44;
        const finAt = (deg, op) => {
          const a = deg * Math.PI / 180, fx = cx + R * Math.cos(a), fy = G + w * .05 * Math.sin(a);
          const c = metalAt(fin, ral, (fx - (cx - R)) / (2 * R));
          return `<polygon points="${cx - 3},${bt + 6} ${cx + 3},${bt + 6} ${fx + 3},${fy} ${fx - 3},${fy} ${cx + (fx - cx) * .25},${fy}" fill="${c}" opacity="${op}"/>`;
        };
        o += finAt(210, .8) + finAt(330, .8);
        const g = hgrad(fin, ral, cx - w * .2, cx + w * .2);
        o += `<defs>${g.def}</defs><polygon points="${cx - w * .2},${bt + 2} ${cx + w * .2},${bt + 2} ${cx + 5},${G - 4} ${cx - 5},${G - 4}" fill="url(#${g.id})"/>`;
        o += finAt(90, 1);
        o += `<ellipse cx="${cx}" cy="${bt + 2}" rx="${w * .3}" ry="${w * .045}" fill="url(#${g.id})"/>`;
      } else {
        o += cage(u, s, cx, G - baseH, w * (opts.cageW || .92), baseH, opts.coneMaterial);
      }
      o += cylV(u, s, cx, top, w, bodyH - 2);
      if (opts.table) o += glassRound(u, cx, top - 16, opts.table, s.glassFlat);
      return o;
    };
  }
  SHAPES["cylinder-s"] = cylinderShape(240, 400, { spike: true, baseRatio: .17 });
  SHAPES["cylinder-m"] = cylinderShape(220, 450, {});
  SHAPES["cylinder-t"] = cylinderShape(220, 550, {});
  SHAPES["cylinder-b"] = cylinderShape(270, 680, { coneMaterial: true });
  SHAPES["table-cyl"] = cylinderShape(220, 550, { k: .68, table: 250 });
  SHAPES["table-bigcyl"] = cylinderShape(270, 680, { k: .64, coneMaterial: true, table: 260 });

  SHAPES["sphere"] = (u, s) => {
    // esfera Ø36 apoiada num anel; 3 pernas abrem até o chão; cone deflector no centro
    const cx = 300, r = 150, fin = s.base || "black", ral = s.baseRal;
    const ringY = G - 112, ringR = r * .66, ringRy = ringR * .16, cy = ringY - r * .78;
    const footR = ringR * 1.32, footRy = footR * .15;
    let o = shadow(u, cx, 320);
    const g = hgrad(fin, ral, cx - ringR, cx + ringR);
    o += `<defs>${g.def}</defs>`;
    const leg = (deg, op) => {
      const a = deg * Math.PI / 180;
      const x1 = cx + ringR * Math.cos(a), y1 = ringY + ringRy * Math.sin(a);
      const x2 = cx + footR * Math.cos(a), y2 = G + footRy * Math.sin(a);
      return bar(x1, y1, x2, y2, 6.5, metalAt(fin, ral, (x1 - (cx - ringR)) / (2 * ringR)), op);
    };
    o += leg(210, .85) + leg(330, .85);
    // anel: metade de trás
    o += `<path d="M${cx - ringR},${ringY} A${ringR},${ringRy} 0 0 1 ${cx + ringR},${ringY}" fill="none" stroke="url(#${g.id})" stroke-width="7"/>`;
    // cone
    const cw = r * .5, cg = hgrad(fin, ral, cx - cw, cx + cw);
    o += `<defs>${cg.def}</defs><path d="M${cx - cw},${G} L${cx},${ringY + 18} L${cx + cw},${G} A${cw},${cw * .14} 0 0 1 ${cx - cw},${G} Z" fill="url(#${cg.id})"/>`;
    o += `<path d="M${cx},${ringY + 18} L${cx + cw},${G} A${cw},${cw * .14} 0 0 1 ${cx + cw * .1},${G + cw * .13} Z" fill="#000" opacity=".2"/>`;
    if (s.light) o += `<ellipse cx="${cx}" cy="${G - 40}" rx="200" ry="120" fill="url(#${u}-glow)" style="mix-blend-mode:screen"/>`;
    o += body(u, s, P.circ(cx, cy, r), "sph");
    // anel: metade da frente (por cima da esfera) + perna da frente
    o += `<path d="M${cx - ringR},${ringY} A${ringR},${ringRy} 0 0 0 ${cx + ringR},${ringY}" fill="none" stroke="url(#${g.id})" stroke-width="7"/>`;
    o += leg(90, 1);
    return o;
  };

  function dome(u, s, cx, cy, r) {
    const a = r * .95, b = r * .3;
    const d = P.path(`M${cx - a},${cy + b} A${r},${r} 0 1 1 ${cx + a},${cy + b} A${a},${r * .13} 0 0 1 ${cx - a},${cy + b} Z`);
    let o = body(u, s, d, "sph");
    // prato/deflector sob a cúpula
    const dy = cy + r * .62, dr = r * .62;
    const dish = P.path(`M${cx - dr},${dy - 6} Q${cx},${dy + dr * .32} ${cx + dr},${dy - 6} Q${cx},${dy + 4} ${cx - dr},${dy - 6} Z`);
    o += `<rect x="${cx - 3}" y="${cy + b}" width="6" height="${dy - cy - b}" fill="#151515"/>`;
    o += body(u, s, dish, "cylV");
    if (s.light) o += `<ellipse cx="${cx}" cy="${cy + b + 4}" rx="${a * 1.1}" ry="${r * .32}" fill="url(#${u}-glow)" style="mix-blend-mode:screen"/>`;
    return o;
  }

  SHAPES["spherina-hang"] = (u, s) => {
    const cx = 300, r = 140, cy = 330;
    let o = `<rect x="${cx - 32}" y="0" width="64" height="7" fill="#e9e6e1"/><rect x="${cx - 32}" y="7" width="64" height="2" fill="#000" opacity=".08"/>`;
    o += `<path d="M${cx},9 C${cx + 4},90 ${cx - 6},140 ${cx},${cy - r + 4}" stroke="#1a1a1a" stroke-width="2" fill="none"/>`;
    o += `<ellipse cx="${cx}" cy="${G - 10}" rx="170" ry="16" fill="url(#${u}-shadow)" opacity=".55"/>`;
    o += dome(u, s, cx, cy, r);
    return o;
  };

  SHAPES["spherina-mid"] = (u, s) => {
    const cx = 300, r = 92, cy = 190, ft = cy + r * .7;
    let o = shadow(u, cx, 220);
    const st = "url(#" + u + "-legs)";
    // estrutura cônica alta
    o += `<line x1="${cx - 34}" y1="${ft}" x2="${cx - 96}" y2="${G}" stroke="${st}" stroke-width="6"/>`;
    o += `<line x1="${cx + 34}" y1="${ft}" x2="${cx + 96}" y2="${G}" stroke="${st}" stroke-width="6"/>`;
    o += `<rect x="${cx - 2.5}" y="${ft + 6}" width="5" height="${G - 14 - ft}" fill="${st}" opacity=".6"/>`;
    o += `<ellipse cx="${cx}" cy="${G}" rx="96" ry="11" fill="none" stroke="${st}" stroke-width="6"/>`;
    o += `<ellipse cx="${cx}" cy="${ft}" rx="36" ry="5" fill="none" stroke="${st}" stroke-width="5"/>`;
    o += dome(u, s, cx, cy, r);
    return o;
  };

  SHAPES["spherina-floor"] = (u, s) => {
    const cx = 300, r = 150, cy = G - r * .95 - 70;
    let o = shadow(u, cx, 300);
    o += legs(u, [cx - 110, cx + 110], cy + r * .5, G, 7);
    o += legs(u, [cx - 40, cx + 40], cy + r * .6, G + 4, 6).replace(/fill="/g, 'opacity=".6" fill="');
    o += dome(u, s, cx, cy, r);
    return o;
  };

  function cubeShape(sizeMm, opts = {}) {
    return (u, s) => {
      const k = opts.k || .8, size = sizeMm * k, baseH = opts.baseH || 90;
      const x = 300 - size / 2 - size * .13, y = G - baseH - size;
      let o = shadow(u, 300, size * 1.25);
      const p = cubeProj(x, size, G), S = size;
      const face = pts => P.poly(pts);
      // sólido em projeção (placa, pirâmide) no material do corpo
      const solid = (a0, a1, b0, b1, z0, z1) => {
        const fr = face([p(a0, 0 + b0, z0), p(a1, b0, z0), p(a1, b0, z1), p(a0, b0, z1)]);
        const rt = face([p(a1, b0, z0), p(a1, b1, z0), p(a1, b1, z1), p(a1, b0, z1)]);
        const tp = face([p(a0, b0, z1), p(a1, b0, z1), p(a1, b1, z1), p(a0, b1, z1)]);
        return body(u, s, fr, null) + body(u, s, rt, null) + rt(`fill="#000" opacity=".3"`) + body(u, s, tp, "top");
      };
      if (opts.frame) { // Cube 400-TEN: estrutura metálica com pirâmide deflectora
        o += cubeFrame(u, s, x, S, G, baseH, s.base || "black", s.baseRal, { pyramid: true });
      } else if (opts.plinth === "pyramid") { // Cubino: pirâmide baixa no material + pés curtos
        const ph = baseH * .55, a = S * .36, b = S * .64;
        const q0 = [p(0, 0, 0), p(S, 0, 0), p(S, S, 0)], t0 = [p(a, a, ph), p(b, a, ph), p(b, b, ph), p(a, b, ph)];
        o += body(u, s, face([q0[0], q0[1], t0[1], t0[0]]), "cylV");
        const rf = face([q0[1], q0[2], t0[2], t0[1]]);
        o += body(u, s, rf, null) + rf(`fill="#000" opacity=".3"`);
        o += body(u, s, face(t0), "top");
        const lp = (uu, vv) => { const A = p(uu, vv, ph), B = p(uu, vv, baseH); return bar(A[0], A[1], B[0], B[1], 5, metalAt(s.legs || "alu", null, .5)); };
        o += lp(b - 6, b - 6) + lp(a + 6, a + 6) + lp(b - 6, a + 6);
      } else if (opts.plinth === "plate") { // Cube 2LV: placa no material + 4 pés
        const t = 16;
        o += solid(-S * .03, S * 1.03, -S * .03, S * 1.03, 0, t);
        o += cubeFrame(u, s, x, S, G - t, baseH - t, s.legs || "alu", null, { noTop: true, noBottom: true });
      } else {
        o += cubeFrame(u, s, x, S, G, baseH, s.legs || "alu", null, { noTop: true, noBottom: true });
      }
      o += cube(u, s, x, y, size);
      if (opts.table) o += glassSquare(u, x - size * .32, y - size * .15 + 2, size * 1.64, s.glassFlat);
      return o;
    };
  }
  SHAPES["cube-s"] = cubeShape(300, { baseH: 90, legW: 6, plinth: "pyramid" });
  SHAPES["cube"] = cubeShape(400, { frame: true, baseH: 110, k: .78 });
  SHAPES["cube-legs"] = cubeShape(400, { baseH: 100, k: .78, legW: 9, plinth: "plate" });
  SHAPES["table-cube-s"] = cubeShape(300, { baseH: 90, legW: 6, table: true, k: .72, plinth: "pyramid" });
  SHAPES["table-cube"] = cubeShape(400, { frame: true, baseH: 110, k: .62, table: true });
  SHAPES["table-cube-legs"] = cubeShape(400, { baseH: 100, k: .62, legW: 9, table: true, plinth: "plate" });

  // Icarus Sub: cilindro Ø27 sobre pés curtos e plinto redondo no mesmo material
  SHAPES["sub"] = (u, s) => {
    const cx = 300, w = 300, h = 290, plinth = 22, legH = 40, top = G - plinth - legH - h;
    let o = shadow(u, cx, w * 1.25);
    o += cylV(u, s, cx, G - plinth, w * 1.08, plinth - 3);
    o += legs(u, [cx - w * .3, cx + w * .3], top + h, G - plinth + 4, 8);
    o += legs(u, [cx], top + h + 16, G - plinth + 14, 8);
    o += cylV(u, s, cx, top, w, h);
    return o;
  };

  // Icarus Stand Alone: 166 cm — sub cilíndrico embaixo, haste em U, dois satélites horizontais no topo
  SHAPES["icarus"] = (u, s) => {
    const cx = 300, bw = 116, bh = 118, plate = 10, btop = G - plate - bh, ftop = 40, fw = 104;
    let o = shadow(u, cx, bw * 1.4);
    const m = `url(#${u}-metal)`;
    o += `<rect x="${cx - fw / 2}" y="${ftop}" width="6" height="${btop - ftop + 4}" fill="${m}"/>`;
    o += `<rect x="${cx + fw / 2 - 6}" y="${ftop}" width="6" height="${btop - ftop + 4}" fill="${m}"/>`;
    o += `<rect x="${cx - fw / 2}" y="${ftop}" width="${fw}" height="6" fill="${m}"/>`;
    o += driver(u, s, cx - 52, ftop + 34, 92, 54);
    o += driver(u, s, cx - 52, ftop + 96, 92, 54);
    o += `<ellipse cx="${cx}" cy="${G - plate / 2}" rx="${bw * .56}" ry="${bw * .07}" fill="url(#${u}-dark)"/>`;
    o += `<rect x="${cx - bw * .56}" y="${G - plate}" width="${bw * 1.12}" height="${plate / 2}" fill="url(#${u}-dark)"/>`;
    o += cylV(u, s, cx, btop, bw, bh);
    return o;
  };

  SHAPES["wall"] = (u, s) => {
    let o = wall(0, 150);
    const cy = 330;
    o += `<rect x="146" y="${cy - 52}" width="14" height="104" rx="2" fill="url(#${u}-dark)"/>`;
    o += `<circle cx="178" cy="${cy}" r="18" fill="url(#${u}-metal)"/>`;
    o += `<rect x="160" y="${cy - 6}" width="22" height="12" fill="url(#${u}-metal)"/>`;
    o += driver(u, s, 192, cy, 230, 150);
    o += `<ellipse cx="330" cy="${G}" rx="160" ry="12" fill="url(#${u}-shadow)" opacity=".5"/>`;
    return o;
  };

  SHAPES["multiwall"] = (u, s) => {
    let o = wall(0, 150);
    o += `<rect x="146" y="200" width="16" height="260" rx="2" fill="url(#${u}-dark)"/>`;
    [262, 398].forEach(cy => {
      o += `<rect x="162" y="${cy - 6}" width="28" height="12" fill="url(#${u}-metal)"/>`;
      o += `<circle cx="196" cy="${cy}" r="13" fill="url(#${u}-metal)"/>`;
      o += driver(u, s, 206, cy, 190, 112);
    });
    o += `<ellipse cx="320" cy="${G}" rx="160" ry="12" fill="url(#${u}-shadow)" opacity=".5"/>`;
    return o;
  };

  SHAPES["multiceiling"] = (u, s) => {
    const cx = 260;
    let o = `<rect x="0" y="0" width="${W}" height="40" fill="#000" opacity=".045"/><line x1="0" y1="40" x2="${W}" y2="40" stroke="#000" stroke-opacity=".12"/>`;
    o += `<rect x="${cx - 46}" y="40" width="92" height="12" fill="url(#${u}-dark)"/>`;
    o += `<rect x="${cx - 5}" y="52" width="10" height="360" fill="url(#${u}-metal)"/>`;
    [230, 380].forEach(cy => {
      o += `<circle cx="${cx + 12}" cy="${cy}" r="12" fill="url(#${u}-metal)"/>`;
      o += driver(u, s, cx + 22, cy, 180, 110);
    });
    o += `<ellipse cx="${cx + 80}" cy="${G}" rx="160" ry="12" fill="url(#${u}-shadow)" opacity=".45"/>`;
    return o;
  };

  // Icarus Multistand: 133 cm — haste fina, base redonda Ø30, dois satélites no topo
  SHAPES["multistand"] = (u, s) => {
    const cx = 270;
    let o = shadow(u, cx, 240);
    o += `<rect x="${cx - 3.5}" y="36" width="7" height="${G - 60}" fill="url(#${u}-metal)"/>`;
    [92, 166].forEach(cy => {
      o += `<circle cx="${cx + 8}" cy="${cy}" r="9" fill="url(#${u}-metal)"/>`;
      o += driver(u, s, cx + 15, cy, 116, 66);
    });
    o += cylV(u, s, cx, G - 26, 210, 22);
    return o;
  };

  SHAPES["daedalus"] = (u, s) => {
    let o = wall(0, 150);
    const cy = 320;
    o += `<rect x="146" y="${cy - 40}" width="14" height="80" rx="2" fill="url(#${u}-cover)"/>`;
    o += `<rect x="160" y="${cy - 7}" width="62" height="14" fill="url(#${u}-cover)"/>`;
    o += `<circle cx="226" cy="${cy}" r="15" fill="url(#${u}-cover)"/>`;
    o += driver(u, s, 236, cy, 200, 160, { coverFill: `url(#${u}-cover)`, rearCover: true });
    o += `<ellipse cx="340" cy="${G}" rx="150" ry="12" fill="url(#${u}-shadow)" opacity=".5"/>`;
    return o;
  };

  // ---------------------------------------------------------- API
  let n = 0;
  function render(spec) {
    const u = spec.uid || ("as" + (++n));
    const fn = SHAPES[spec.shape] || SHAPES["cylinder-m"];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img">${defs(u, spec)}<g>${fn(u, spec)}</g></svg>`;
  }

  window.AS = Object.assign(window.AS || {}, { render, SHAPES, FIN });
})();
