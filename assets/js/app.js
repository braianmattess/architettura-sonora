/* ARCHITETTURA SONORA — configurador + orçamento */
(function () {
  const C = window.AS_CATALOG;
  const FAM = Object.fromEntries(C.families.map(f => [f.key, f]));
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const brl = v => v == null ? "sob consulta" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ------------------------------------------------------------ textos
  const LINE_TXT = {
    concrete: "Concreto moldado à mão", klondike: "Concreto com tratamento especial", stones: "Pedras naturais",
    premium: "Pedras raras, sob consulta", aluminum: "Alumínio anodizado preto", lacquer: "Laqueado em cor à escolha",
    ipogeo: "Mármores Ipogeo", terracotta: "Terracotta",
  };
  const FIN_TXT = { black: "preto fosco", polished: "polido", satin: "acetinado", brass: "latão oxidado", ral: "cor RAL" };
  const GROUP_TXT = {
    body: "Corpo · tratamento", metal: "Partes metálicas", base: "Base", legs: "Pés", cover: "Tampas (frente e trás)",
    glass: "Tampo de vidro",
  };
  // acabamento padrão de cada peça (tabelas "standard version" da price list)
  const DEFAULTS = {
    metal: f => f.key === "icarus-multiwall" ? ["Standard mix (inox polido + preto)", "polished"] : ["Inox 316L polido", "polished"],
    base: f => f.shape === "sphere" ? ["Latão pintado preto", "black"] : f.shape.includes("cube") ? ["Inox 316L pintado preto", "black"] : ["Alumínio pintado preto", "black"],
    legs: () => ["Alumínio pintado preto fosco", "alu"],
    cover: () => ["Alumínio anodizado preto", "alu"],
    body: () => ["Natural, sem tratamento", null],
    glass: () => ["Com 3 suportes redondos", null],
  };

  function optLabel(o) {
    const d = o.desc.toUpperCase(), c = o.code.toUpperCase();
    let m;
    if ((m = d.match(/HIGH IMPEDANCE.*?(\d+)\s*W/))) return `Alta impedância 70/100 V · ${m[1]} W`;
    if (d.includes("SUB VERSION")) return "Versão sub com crossover";
    if (d.includes("LP 220")) return "Crossover LP 220 para satélites Icarus";
    if (d.includes("LIGHTING MOOD")) return "Lighting Mood · LED em torno do alto-falante";
    if (o.group === "body") {
      if (c.includes("RAL")) return "Pintura em cor RAL";
      if (c.includes("BLK")) return "Pintura preto fosco";
      if (d.includes("PLASTER")) return "Tratamento plaster (travertinos)";
      if (d.includes("POLISH")) return "Polimento (mármores)";
    }
    if (o.group === "glass") return "Tampo plano, sem suportes";
    if (o.finish) {
      const fin = FIN_TXT[o.finish];
      const what = { metal: "Metais em", base: "Base em", legs: "Pés em", cover: "Tampas em" }[o.group] || "Acabamento";
      if (o.finish === "ral") return `${what.replace(" em", "")} pintada em cor RAL`.replace("Metais pintada", "Metais pintados");
      if (o.finish === "brass") return `${what} latão oxidado`;
      if (o.group === "metal" && d.includes("ONLY COVERS")) return `Somente tampas em inox ${fin}`;
      return `${what} inox 316L ${fin}`;
    }
    if (d.includes("SLOT")) return "Slot no deflector de mármore";
    if (d.includes("PREMIUM COVER")) return "Capa premium de proteção em PVC";
    if (d.includes("PVC")) return "Capa de proteção em PVC";
    if (d.includes("NYLON")) return "Capa de proteção em nylon preto";
    if (d.includes("GRASS")) return "Antifurto para gramado";
    if (d.includes("HARD FLOOR")) return "Antifurto para piso";
    if (d.includes("WALL BRACKET")) return "Suporte de parede 60 cm (inox 316L)";
    if (d.includes("CEILING ROSE")) return "Florão de teto branco fosco";
    if (d.includes("PLEXIGLASS")) return "Disco de plexiglass (indoor)";
    return o.desc.split("\n")[0];
  }

  const VISUAL = ["body", "metal", "base", "legs", "cover", "glass"];
  const isLight = o => /LIGHTING MOOD/i.test(o.desc);
  // peças com modelo 3D (mesma lista de MODELS em viewer3d.js): enquanto o módulo carrega, o palco espera por ele
  const FAMS_3D = new Set(["icarus", "icarus-sub", "icarus-multiwall", "icarus-multiceiling", "icarus-multistand", "daedalus",
    "table-tall-cylinder", "table-cubino", "small-cylinder", "medium-cylinder", "tall-cylinder", "big-cylinder", "sphere-360",
    "spherina-air", "spherina-pluma", "cube-400", "cube-400-ipogeo", "cubino"]);
  const hasLed = f => !!(window.AS3D && AS3D.hasLed && AS3D.hasLed(f.key));   // peças com fita de LED (3000 K) sob o corpo
  const isVisual = o => (VISUAL.includes(o.group) && (o.group !== "base" || o.finish)) || isLight(o);

  function famOptions(f) {
    const own = f.options.slice();
    if (f.inherit && FAM[f.inherit]) {
      const codes = new Set(own.map(o => o.code));
      FAM[f.inherit].options.forEach(o => { if (!codes.has(o.code)) own.push(o); });
    }
    return own;
  }

  function bodyOptionApplies(o, line) {
    const c = o.code.toUpperCase(), d = o.desc.toUpperCase();
    if (c.includes("BLK") || c.includes("RAL")) return ["concrete", "klondike", "lacquer"].includes(line);
    if (d.includes("PLASTER") || d.includes("POLISH")) return ["stones", "premium", "ipogeo"].includes(line);
    return true;
  }

  // ------------------------------------------------------------ estado
  const CAT_TXT = { "3-Point Table Line": "Mesas" };
  // nome do modelo sem repetir o nome da família (ex.: "Icarus Sub" → "Sub")
  function shortName(x) {
    const c = { Icarus: "Icarus", Spherinas: "Spherina" }[x.category];
    let n = x.name;
    if (c && n.toLowerCase().startsWith(c.toLowerCase() + " ")) n = n.slice(c.length + 1);
    if (x.key === "icarus") n = "Stand Alone";
    return n;
  }
  // celular/tablet (tela de toque): mostra o botão de realidade aumentada. ?ar=1 força para testes.
  const TOUCH = matchMedia("(pointer: coarse)").matches || /[?&]ar=1/.test(location.search);
  const S = { openCat: null, fam: null, version: null, line: null, color: null, sel: {}, checks: new Set(), ral: "#8c7b6b", baseRal: "#6b6f72", qty: 1, night: false };

  function setFamily(key) {
    const f = FAM[key] || C.families[0];
    S.fam = f.key; S.openCat = f.category; S.sel = {}; S.checks = new Set(); S.qty = 1;
    const v = f.variants[0];
    S.version = v.version; S.line = v.line; S.color = v.colors[0].code;
    if (location.hash.slice(1) !== f.key) history.replaceState(null, "", "#" + f.key);
    draw();
  }

  const fam = () => FAM[S.fam];
  const versions = () => [...new Set(fam().variants.map(v => v.version))];
  const variant = () => fam().variants.find(v => v.version === S.version && v.line === S.line)
    || fam().variants.find(v => v.version === S.version) || fam().variants[0];

  function colorInfo(code, key) {
    const c = C.colors[key] || {};
    return { code, key, name: c.name || code, img: c.img, hex: c.hex || "#999" };
  }

  // ------------------------------------------------------------ spec visual
  function spec(uid) {
    const v = variant(), cc = v.colors.find(c => c.code === S.color) || v.colors[0];
    const col = colorInfo(cc.code, cc.color);
    const mat = { img: col.img, hex: col.hex };
    if (v.line === "aluminum") mat.paint = "#1b1b1b";
    if (v.line === "premium" && !col.img) mat.hex = "#9c8f80";
    const opts = famOptions(fam());
    const pick = g => opts.find(o => o.code === S.sel[g]);
    const b = pick("body");
    if (b) {
      const c = b.code.toUpperCase();
      if (c.includes("BLK")) mat.paint = "#1c1c1c";
      else if (c.includes("RAL")) mat.paint = S.ral;
      else if (/POLISH/i.test(b.desc)) mat.gloss = true;
      else if (/PLASTER/i.test(b.desc)) mat.smooth = true;
    }
    const f = fam();
    const fin = g => { const o = pick(g); return o ? o.finish : DEFAULTS[g](f)[1]; };
    const light = opts.some(o => isLight(o) && S.checks.has(o.code));
    return {
      uid, fam: f.key, shape: f.shape, material: mat, photo: matchPhoto(cc),
      metal: fin("metal"), base: fin("base"), legs: fin("legs"), cover: fin("cover"),
      ral: S.ral, baseRal: S.baseRal, glassFlat: !!S.sel.glass, light,
      led: uid === "stage" && S.night && hasLed(f),
    };
  }

  // foto real (pasta fotos/): familia__COR__OPCAO.jpg — usada só quando a combinação visual bate exatamente
  function matchPhoto(cc) {
    const f = fam(), opts = famOptions(f);
    const sel = [...VISUAL.map(g => S.sel[g]).filter(Boolean),
      ...opts.filter(o => isLight(o) && S.checks.has(o.code)).map(o => o.code)].map(c => c.toUpperCase());
    const col = [String(cc.color || "").toUpperCase(), String(cc.code).toUpperCase()];
    const hit = (f.photos || []).find(p => {
      const c = p.tokens.filter(t => col.includes(t)), rest = p.tokens.filter(t => !col.includes(t));
      return c.length === 1 && rest.length === sel.length && rest.every(t => sel.includes(t));
    });
    return hit ? hit.src : null;
  }
  // miniatura: foto real > foto recolorida (preenchida depois, assíncrona) > desenho
  const thumb = (sp, uid) => {
    const st = 'style="width:100%;height:100%;object-fit:contain"';
    if (sp.snap) return `<img src="${sp.snap}" alt="" ${st}>`;
    if (sp.photo) return `<img src="${sp.photo}" alt="" ${st}>`;
    if (sp.fam && AS.hasBase(sp.fam)) return `<img data-compose="${uid}" alt="" ${st}>`;
    return AS.render(Object.assign({}, sp, { uid }));
  };
  const specOf = {};
  function fillComposed(root, specs) {
    return Promise.all([...root.querySelectorAll("img[data-compose]")].map(async im => {
      const sp = specs[im.dataset.compose]; if (!sp) return;
      im.src = await AS.compose(sp.fam, sp);
      await (im.decode ? im.decode().catch(() => {}) : 0);
    }));
  }

  // ------------------------------------------------------------ preço
  function current() {
    const f = fam(), v = variant(), opts = famOptions(f);
    const mult = f.optionsPerPair ? 1 : v.units;
    const chosen = opts.filter(o => (o.group in S.sel && S.sel[o.group] === o.code && VISUAL.includes(o.group)) || S.checks.has(o.code));
    let unit = v.price, consult = v.price == null;
    const lines = chosen.map(o => {
      const p = o.price == null ? null : o.price * mult;
      if (p == null) consult = true; else if (unit != null) unit += p;
      return { code: o.code, label: optLabel(o), price: p, group: o.group };
    });
    const cc = v.colors.find(c => c.code === S.color) || v.colors[0];
    return { f, v, col: colorInfo(cc.code, cc.color), lines, unit: v.price == null ? null : unit, consult, mult };
  }

  // ------------------------------------------------------------ desenho da tela
  function draw() {
    const f = fam(), v = variant(), cur = current(), opts = famOptions(f);
    // palco
    $("#st-cat").textContent = f.category;
    $("#st-name").textContent = f.name;
    $("#st-code").textContent = [cur.col.code, ...cur.lines.map(l => l.code)].join(" · ");    const sp = spec("stage");
    const token = (draw.token = (draw.token || 0) + 1);
    if (window.AS3D && AS3D.has(f.key)) {
      AS3D.show($("#st-svg"), sp);
    } else if (!window.AS3D && !draw.no3d && FAMS_3D.has(f.key)) {
      // o 3D ainda está chegando: só o indicador de carregamento, nunca a imagem provisória
      if (!$("#st-svg .stage-loader")) $("#st-svg").innerHTML = `<span class="stage-loader" aria-label="Carregando"></span>`;
      if (!draw.wait3d) draw.wait3d = setTimeout(() => { if (!window.AS3D) { draw.no3d = true; draw(); } }, 12000);
    } else if (sp.photo) {
      $("#st-svg").innerHTML = `<img class="real" src="${sp.photo}" alt="${esc(f.name)}"><span class="badge">Foto real</span>`;
    } else if (AS.hasBase(f.key)) {
      // mantém a imagem anterior até a nova ficar pronta (sem piscar)
      if (!$("#st-svg img.real") || draw.lastFam !== f.key) $("#st-svg").innerHTML = `<img class="real comp" alt="${esc(f.name)}"><span class="badge">Pré-visualização</span>`;
      AS.compose(f.key, sp).then(url => { if (token === draw.token) { const im = $("#st-svg img.real"); if (im) im.src = url; } });
    } else {
      $("#st-svg").innerHTML = AS.render(sp) + `<span class="badge">Ilustração</span>`;
    }
    draw.lastFam = f.key;
    const ar = TOUCH && !!window.AS3D && AS3D.has(f.key);
    $("#ar-btn").hidden = !ar; $("#stage").classList.toggle("has-ar", ar);
    const lightOpt = opts.find(isLight), led = hasLed(f), lit = !!(lightOpt || led) && S.night;
    $("#led-btn").hidden = !(lightOpt || led);
    $("#stage").classList.toggle("has-led", !!(lightOpt || led));
    $("#led-btn").setAttribute("aria-pressed", lit);
    $("#led-btn").classList.toggle("on", lit);
    $("#stage").classList.toggle("night", lit);
    const photo = (v.colors.find(c => c.code === S.color) || {}).photo || v.photo;
    $("#st-ref").innerHTML = photo ? `<img src="${photo}" alt=""><small>Foto de referência da linha ${esc(C.lines[v.line] || v.line)}. A cor exata segue a amostra escolhida.</small>` : "";
    $("#st-note").textContent = f.pairsOnly || v.units > 1 ? `Preço por ${v.units === 2 ? "par" : "conjunto de " + v.units}.` : "";

    // painel
    let h = "";
    // 1. peça
    // 1. peça: primeiro só as famílias; a família aberta mostra os modelos
    const count = cat => C.families.filter(x => x.category === cat).length;
    const order = [...new Set(C.families.map(x => x.category))];
    // famílias com mais modelos primeiro (empate: ordem do catálogo)
    const cats = order.slice().sort((a, b) => count(b) - count(a) || order.indexOf(a) - order.indexOf(b));
    if (!S.openCat) S.openCat = f.category;
    const models = C.families.filter(x => x.category === S.openCat);
    h += step("Peça", f.name, `<div class="cat-list">${cats.map(cat => {
        const n = C.families.filter(x => x.category === cat).length;
        return `<button class="cat-btn ${cat === S.openCat ? "open" : ""} ${cat === f.category ? "on" : ""}" data-cat="${esc(cat)}">${esc(CAT_TXT[cat] || cat)}${n > 1 ? `<span class="n">${n}</span>` : ""}</button>`;
      }).join("")}</div>
      ${models.length > 1 ? `<div class="model-list">${models.map(x =>
        `<button class="model-btn ${x.key === f.key ? "on" : ""}" data-fam="${x.key}">${esc(shortName(x))}</button>`).join("")}</div>` : ""}
      <p class="note" style="margin:16px 0 0">${esc(f.blurb)}</p>`);
    // 2. versão
    const vs = versions();
    if (vs.length > 1) {
      h += step("Versão", S.version, `<div class="opts">${vs.map(name => {
        const cheapest = Math.min(...f.variants.filter(x => x.version === name && x.price != null).map(x => x.price));
        return `<button class="opt ${name === S.version ? "on" : ""}" data-version="${esc(name)}"><span class="l">${esc(name)}</span><span class="price">${isFinite(cheapest) ? "a partir de " + brl(cheapest) : ""}</span></button>`;
      }).join("")}</div>`);
    }
    // 3. material
    const lines = f.variants.filter(x => x.version === S.version);
    h += step("Material", C.lines[v.line] || v.line, `<div class="opts">${lines.map(x => {
      const c0 = colorInfo(x.colors[0].code, x.colors[0].color);
      const dot = c0.img ? `background-image:url(${c0.img})` : `background:${x.line === "aluminum" ? "#1b1b1b" : c0.hex}`;
      return `<button class="opt ${x.line === v.line ? "on" : ""}" data-line="${x.line}"><span class="l"><span class="dot" style="${dot}"></span><span>${esc(C.lines[x.line] || x.line)}<br><span class="small">${esc(LINE_TXT[x.line] || "")}</span></span></span><span class="price">${brl(x.price)}</span></button>`;
    }).join("")}</div>`);
    // 4. cor
    h += step("Cor", `${cur.col.name}`, `<div class="colors">${v.colors.map(c => {
      const ci = colorInfo(c.code, c.color);
      const bg = ci.img ? `background-image:url(${ci.img});background-color:${ci.hex}` : `background:${v.line === "aluminum" ? "#1b1b1b" : ci.hex}`;
      return `<button class="color ${c.code === S.color ? "on" : ""}" data-color="${esc(c.code)}" title="${esc(ci.name)}" aria-label="${esc(ci.name)}"><span style="${bg}"></span></button>`;
    }).join("")}</div>${(C.colors[(v.colors.find(c => c.code === S.color) || {}).color] || {}).note ? `<p class="note" style="margin-top:12px">${esc(C.colors[(v.colors.find(c => c.code === S.color) || {}).color].note)}</p>` : ""}${v.line === "premium" ? `<p class="note" style="margin-top:12px">Pedras premium são escolhidas com o cliente. A pré-visualização é apenas indicativa.</p>` : ""}`);

    // 5. acabamentos visuais
    VISUAL.forEach(g => {
      let list = opts.filter(o => o.group === g && (g !== "base" || o.finish));
      if (g === "body") list = list.filter(o => bodyOptionApplies(o, v.line));
      if (!list.length) return;
      if (S.sel[g] && !list.some(o => o.code === S.sel[g])) delete S.sel[g];
      const def = DEFAULTS[g](f);
      const chosen = list.find(o => o.code === S.sel[g]);
      let inner = `<button class="opt ${!S.sel[g] ? "on" : ""}" data-grp="${g}" data-code=""><span class="l">${esc(def[0])} <span class="tag">padrão</span></span><span class="price">incluso</span></button>`;
      inner += list.map(o => `<button class="opt ${S.sel[g] === o.code ? "on" : ""}" data-grp="${g}" data-code="${esc(o.code)}">
        <span class="l">${o.finish && o.finish !== "ral" ? `<span class="dot" style="background:linear-gradient(90deg,${AS.FIN[o.finish].join(",")})"></span>` : ""}${esc(optLabel(o))}${o.indoorOnly ? '<span class="tag">só indoor</span>' : ""}</span>
        <span class="price">+ ${brl(o.price == null ? null : o.price * cur.mult)}</span></button>`).join("");
      let extra = "";
      if (chosen && /RAL/.test(chosen.code)) {
        const key = g === "body" ? "ral" : "baseRal";
        extra = `<label class="ral">Cor aproximada para visualizar <input type="color" data-ral="${key}" value="${S[key]}"></label>`;
      }
      h += step(GROUP_TXT[g], chosen ? optLabel(chosen) : def[0], `<div class="opts">${inner}</div>${extra}`);
    });

    // 6. iluminação (só onde existir na planilha)
    if (lightOpt) {
      const on = S.checks.has(lightOpt.code);
      h += step("Iluminação", on ? "Com Lighting Mood" : "Sem iluminação", `<div class="opts">
        <button class="opt ${on ? "on" : ""}" data-check="${esc(lightOpt.code)}"><span class="l"><span class="check"></span>${esc(optLabel(lightOpt))}</span><span class="price">+ ${brl(lightOpt.price == null ? null : lightOpt.price * cur.mult)}</span></button></div>
        <p class="note" style="margin-top:10px">Use Dia / Noite no palco para ver o efeito.</p>`);
    }

    // 7. opcionais técnicos (não alteram a aparência)
    const tech = opts.filter(o => !isVisual(o));
    if (tech.length) {
      const n = tech.filter(o => S.checks.has(o.code)).length;
      h += `<div class="step"><details class="tech" ${n ? "open" : ""}><summary class="step-h"><h3>Opcionais técnicos e acessórios</h3><span class="sel">${n ? n + " selecionado" + (n > 1 ? "s" : "") : ""} <span class="plus">+</span></span></summary>
        <p class="note">Não alteram a aparência da peça, mas entram no orçamento.</p>
        <div class="opts">${tech.map(o => `<button class="opt ${S.checks.has(o.code) ? "on" : ""}" data-check="${esc(o.code)}"><span class="l"><span class="check"></span>${esc(optLabel(o))}</span><span class="price">+ ${brl(o.price == null ? null : o.price * cur.mult)}</span></button>`).join("")}</div></details></div>`;
    }

    // 8. quantidade
    h += step("Quantidade", "", `<div class="qty"><button data-q="-1" aria-label="menos">−</button><input id="qty" type="number" min="1" value="${S.qty}"><button data-q="1" aria-label="mais">+</button></div>`);
    $("#panel").innerHTML = h;
    document.documentElement.style.setProperty("--panel-w", $("#panel").getBoundingClientRect().width + "px");

    // total
    const tot = cur.unit == null ? null : cur.unit * S.qty;
    $("#sum-total").innerHTML = `<b>${esc(f.name)} · ${esc(cur.col.name)}</b>${S.qty} × ${brl(cur.unit)}${cur.consult && cur.unit != null ? " + itens sob consulta" : ""} · total ${brl(tot)}`;
  }

  function step(title, sel, inner) {
    return `<div class="step"><div class="step-h"><h3>${esc(title)}</h3><span class="sel">${esc(sel)}</span></div>${inner}</div>`;
  }

  // ------------------------------------------------------------ eventos do painel
  $("#panel").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    const d = b.dataset;
    if (d.cat) {
      const list = C.families.filter(x => x.category === d.cat);
      // abre a coleção já mostrando o primeiro modelo dela (se já estiver nela, mantém o modelo atual)
      if (fam().category !== d.cat) setFamily(list[0].key);
      S.openCat = d.cat;
      if (list.length === 1) window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (d.fam) { setFamily(d.fam); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (d.version) {
      S.version = d.version;
      const v = fam().variants.find(x => x.version === S.version && x.line === S.line) || fam().variants.find(x => x.version === S.version);
      S.line = v.line; if (!v.colors.some(c => c.code.replace(/^.*-(PP)?/, "") === S.color.replace(/^.*-(PP)?/, ""))) S.color = v.colors[0].code;
      else S.color = v.colors.find(c => c.code.replace(/^.*-(PP)?/, "") === S.color.replace(/^.*-(PP)?/, "")).code;
    }
    if (d.line) { S.line = d.line; S.color = variant().colors[0].code; }
    if (d.color) S.color = d.color;
    if (d.grp !== undefined && "code" in d) { if (d.code) S.sel[d.grp] = d.code; else delete S.sel[d.grp]; }
    if (d.check) {
      const code = d.check;
      if (S.checks.has(code)) S.checks.delete(code);
      else {
        if (/HZ\d+/.test(code)) [...S.checks].filter(c => /HZ\d+/.test(c)).forEach(c => S.checks.delete(c));
        S.checks.add(code);
        if (/LIGHTING/i.test((famOptions(fam()).find(o => o.code === code) || {}).desc || "")) S.night = true;
      }
    }
    if (d.q) S.qty = Math.max(1, S.qty + Number(d.q));
    draw();
  });
  $("#panel").addEventListener("input", e => {
    if (e.target.dataset.ral) { S[e.target.dataset.ral] = e.target.value; $("#st-svg").innerHTML = AS.render(spec("stage")); }
    if (e.target.id === "qty") { S.qty = Math.max(1, parseInt(e.target.value) || 1); const cur = current(); $("#sum-total").innerHTML = `<b>${esc(fam().name)} · ${esc(cur.col.name)}</b>${S.qty} × ${brl(cur.unit)} · total ${brl(cur.unit == null ? null : cur.unit * S.qty)}`; }
  });
  $("#panel").addEventListener("change", e => { if (e.target.dataset.ral) draw(); });
  $("#led-btn").addEventListener("click", () => { S.night = !S.night; draw(); });
  addEventListener("hashchange", () => { const k = location.hash.slice(1); if (FAM[k] && k !== S.fam) setFamily(k); });

  // ------------------------------------------------------------ orçamento
  const KEY = "as-orcamento-v1";
  const store = { load() { try { return JSON.parse(localStorage.getItem(KEY)) || { items: [], client: {} }; } catch { return { items: [], client: {} }; } },
                  save(d) { localStorage.setItem(KEY, JSON.stringify(d)); } };
  let Q = store.load();
  // miniaturas 3D: itens salvos com a versão antiga (enquadramento cortado) são refeitos uma vez
  const SNAP_V = 6;
  async function refreshSnaps() {
    const old = Q.items.filter(i => i.spec && AS3D.has(i.spec.fam) && i.spec.snapV !== SNAP_V);
    if (!old.length || refreshSnaps.busy) return;
    refreshSnaps.busy = true;
    for (const i of old) { try { i.spec.snap = await AS3D.snapshot(i.spec); i.spec.snapV = SNAP_V; } catch (e) { console.warn(e); } }
    store.save(Q); renderCart(); draw.lastFam = null; draw();   // volta o palco para a peça atual
    refreshSnaps.busy = false;
  }

  function toast(t) { const el = $("#toast"); el.textContent = t; el.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("show"), 2200); }

  $("#add").addEventListener("click", async () => {
    const cur = current(), sp = spec(null);
    if (window.AS3D && AS3D.has(sp.fam)) { try { sp.snap = await AS3D.snapshot(sp); sp.snapV = SNAP_V; } catch (e) { console.warn(e); } }
    Q.items.push({
      id: Date.now().toString(36), fam: cur.f.key, name: cur.f.name, category: cur.f.category,
      version: cur.v.version, line: C.lines[cur.v.line] || cur.v.line, units: cur.v.units,
      colorCode: cur.col.code, colorName: cur.col.name, base: cur.v.price,
      opts: cur.lines, unit: cur.unit, consult: cur.consult, qty: S.qty, spec: sp,
    });
    store.save(Q); renderCart(); toast("Adicionado ao orçamento");
  });

  function openCart(o) { $("#drawer").classList.toggle("open", o); $("#drawer-bg").classList.toggle("open", o); }
  $("#open-cart").addEventListener("click", e => { e.preventDefault(); renderCart(); openCart(true); });
  $("#close-cart").addEventListener("click", () => openCart(false));
  $("#drawer-bg").addEventListener("click", () => openCart(false));

  function totals() {
    let t = 0, consult = 0;
    Q.items.forEach(i => { if (i.unit == null) consult++; else { t += i.unit * i.qty; if (i.consult) consult++; } });
    return { t, consult };
  }

  function itemLines(i) {
    const out = [`${i.line} · ${i.colorName} <code>${esc(i.colorCode)}</code>`];
    if (i.version !== "Unidade") out.push(i.version);
    i.opts.forEach(o => out.push(`${esc(o.label)} <code>${esc(o.code)}</code>`));
    return out;
  }

  function renderCart() {
    $("#cart-n").textContent = Q.items.reduce((a, i) => a + i.qty, 0);
    if (!$("#drawer").isConnected) return;
    const body = $("#cart-body");
    if (!Q.items.length) {
      body.innerHTML = `<div class="empty">Nenhuma peça no orçamento ainda.<br>Configure uma peça e clique em “Adicionar ao orçamento”.</div>`;
      $("#cart-foot").innerHTML = "";
      return;
    }
    body.innerHTML = Q.items.map(i => `<div class="item" data-id="${i.id}">
      <div class="thumb">${(specOf["c" + i.id] = i.spec, thumb(i.spec, "c" + i.id))}</div>
      <div><h4>${esc(i.name)}</h4><ul>${itemLines(i).map(l => `<li>${l.replace(/<code>/g, '<span style="font-size:10px;opacity:.7"> ').replace(/<\/code>/g, "</span>")}</li>`).join("")}</ul></div>
      <div class="r"><span class="price">${brl(i.unit)}</span><label class="q">Qtd <input type="number" min="1" value="${i.qty}" data-qid="${i.id}"></label><button class="rm" data-rm="${i.id}">remover</button></div>
    </div>`).join("") + `
    <div class="client">
      ${field("cliente", "Nome *", "Seu nome")}${field("empresa", "Empresa / arquiteto")}${field("projeto", "Projeto")}${field("contato", "E-mail ou WhatsApp *", "nome@email.com ou (51) 99999-9999")}
      ${field("vendedor", "Responsável")}${field("validade", "Validade da proposta", "15 dias")}
      <label class="full">Observações<textarea data-cf="obs">${esc(Q.client.obs || "")}</textarea></label>
      ${(window.AS_DB || {}).url ? `<p class="full privacy">Ao gerar o PDF, os dados acima e a cotação ficam registrados pela Architettura Sonora para o atendimento comercial.</p>` : ""}
    </div>`;
    fillComposed(body, specOf);
    const { t, consult } = totals();
    $("#cart-foot").innerHTML =`<div class="totals"><span>Total estimado${consult ? ` · ${consult} item(ns) com valor sob consulta` : ""}</span><b>${brl(t)}</b></div>
      <div style="display:flex;gap:10px;justify-content:space-between"><button class="btn" id="clear">Limpar</button><button class="btn fill" id="pdf">Gerar PDF da cotação</button></div>`;
  }
  function field(k, label, ph = "") { return `<label>${label}<input data-cf="${k}" value="${esc(Q.client[k] || "")}" placeholder="${esc(ph)}"></label>`; }

  // nome e contato são obrigatórios para gerar a cotação (e entrar na base de clientes)
  const validName = s => { s = String(s || "").trim(); return s.length >= 2 && /\p{L}/u.test(s); };
  const validContact = s => {
    s = String(s || "").trim();
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) || s.replace(/\D/g, "").length >= 10;
  };
  function checkClient() {
    const bad = [];
    if (!validName(Q.client.cliente)) bad.push(["cliente", "Informe o seu nome."]);
    if (!validContact(Q.client.contato)) bad.push(["contato", "Informe um e-mail ou telefone com DDD."]);
    $$(".client input").forEach(i => i.classList.remove("invalid"));
    $$(".client .err").forEach(x => x.remove());
    bad.forEach(([k, msg]) => {
      const i = $(`.client input[data-cf="${k}"]`); if (!i) return;
      i.classList.add("invalid");
      i.insertAdjacentHTML("afterend", `<small class="err">${msg}</small>`);
    });
    if (bad.length) { const i = $(`.client input[data-cf="${bad[0][0]}"]`); if (i) { i.scrollIntoView({ block: "center", behavior: "smooth" }); i.focus({ preventScroll: true }); } }
    return !bad.length;
  }

  $("#drawer").addEventListener("input", e => {
    const t = e.target;
    if (t.dataset.cf) {
      Q.client[t.dataset.cf] = t.value; store.save(Q);
      // apaga o aviso assim que o campo fica válido
      const ok = t.dataset.cf === "cliente" ? validName(t.value) : t.dataset.cf === "contato" ? validContact(t.value) : true;
      if (ok && t.classList.contains("invalid")) { t.classList.remove("invalid"); const e = t.nextElementSibling; if (e && e.classList.contains("err")) e.remove(); }
    }
    if (t.dataset.qid) { const it = Q.items.find(i => i.id === t.dataset.qid); it.qty = Math.max(1, parseInt(t.value) || 1); store.save(Q); $("#cart-n").textContent = Q.items.reduce((a, i) => a + i.qty, 0); const { t: tt } = totals(); const b = document.querySelector(".totals b"); if (b) b.textContent = brl(tt); }
  });
  $("#drawer").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.rm) { Q.items = Q.items.filter(i => i.id !== b.dataset.rm); store.save(Q); renderCart(); }
    if (b.id === "clear" && confirm("Remover todas as peças do orçamento?")) { Q.items = []; store.save(Q); renderCart(); }
    if (b.id === "pdf" && checkClient()) printQuote();
  });

  // grava a cotação na base de clientes (Supabase). Não bloqueia o PDF se falhar.
  function saveQuote(num, t, consult) {
    const db = window.AS_DB || {};
    if (!db.url || !db.key) return;
    if (!validName(Q.client.cliente) || !validContact(Q.client.contato)) return;   // sem nome e contato não entra na base
    const c = Q.client, txt = s => String(s).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    const row = {
      numero: num, cliente: c.cliente || null, empresa: c.empresa || null, projeto: c.projeto || null,
      contato: c.contato || null, responsavel: c.vendedor || null, validade: c.validade || "15 dias", obs: c.obs || null,
      itens: Q.items.map(i => ({ nome: i.name, categoria: i.category, configuracao: itemLines(i).map(txt), qtd: i.qty,
        unitario: i.unit, subtotal: i.unit == null ? null : i.unit * i.qty })),
      total: t, sob_consulta: consult, tabela: C.source, pagina: location.href.split("#")[0],
    };
    fetch(db.url.replace(/\/$/, "") + "/rest/v1/cotacoes", {
      method: "POST", keepalive: true,
      headers: { apikey: db.key, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify(row),
    }).then(r => { if (!r.ok) r.text().then(e => console.warn("Base de clientes:", r.status, e)); })
      .catch(e => console.warn("Base de clientes:", e));
  }

  function printQuote() {
    const now = new Date();
    const num = "AS-" + now.toISOString().slice(0, 10).replace(/-/g, "") + "-" + String(now.getHours()).padStart(2, "0") + String(now.getMinutes()).padStart(2, "0");
    const c = Q.client, { t, consult } = totals();
    saveQuote(num, t, consult);
    const cl = [["Cliente", c.cliente], ["Empresa / arquiteto", c.empresa], ["Projeto", c.projeto], ["Contato", c.contato], ["Responsável", c.vendedor], ["Validade", c.validade || "15 dias"]]
      .filter(x => x[1]).map(([k, v]) => `<div><span>${k}</span>${esc(v)}</div>`).join("");
    const P = "assets/img/pdf/";
    const forWho = [c.cliente, c.empresa].filter(Boolean).map(esc).join(" · ");
    const place = (n, w) => `<li><b>${n}</b><span>${w}</span></li>`;
    const intro = `
      <section class="p-page p-cover">
        <img class="p-cover-logo" src="assets/img/logo/logo-branco.png" alt="Architettura Sonora">
        <div class="p-cover-txt">
          <p class="p-eyebrow">Proposta comercial</p>
          <h1>Onde a arquitetura<br>encontra o som.</h1>
          <span class="p-rule"></span>
          <div class="p-cover-meta">
            ${forWho ? `<div><span>Preparada para</span>${forWho}</div>` : ""}
            ${c.projeto ? `<div><span>Projeto</span>${esc(c.projeto)}</div>` : ""}
            <div><span>Cotação</span>${num} · ${now.toLocaleDateString("pt-BR")}</div>
          </div>
        </div>
      </section>

      <section class="p-page p-intro">
        <figure class="p-hero"><img src="${P}quellenhof-lago.jpg" alt=""><figcaption>Quellenhof Luxury Resort · Lago di Garda</figcaption></figure>
        <div class="p-in">
          <p class="p-eyebrow">Onde a Architettura Sonora está</p>
          <h2>Nos endereços mais exclusivos do mundo</h2>
          <div class="p-stats"><div><b>Europa</b></div><div><b>Oriente Médio</b></div><div><b>Américas</b></div><div class="p-stats-note">Hotéis, resorts e residências</div></div>
          <div class="p-where">
            <div><h3>Itália</h3><ul>
              ${place("Belmond Hotel Cipriani", "Veneza")}
              ${place("Four Seasons Hotel Firenze", "Florença")}
              ${place("Palazzo Portinari-Salviati", "Florença")}
              ${place("Plaza Lucchesi Hotel", "Florença")}
              ${place("Annamaria Cammilli", "Florença")}
              ${place("Quellenhof Luxury Resort", "Lazise, Lago di Garda")}
              ${place("Cala Beach Club", "Cala di Volpe, Sardenha")}
              ${place("Tisettanta", "Milão")}
            </ul></div>
            <div><h3>No mundo</h3><ul>
              ${place("Morada dos Canyons", "Santa Catarina, Brasil")}
              ${place("Garza Blanca Resort &amp; Spa", "Cancún, México")}
              ${place("Eden Beach Club", "Palm Island, Dubai")}
              ${place("Corcel Collective", "Dubai Design District")}
              ${place("Can Zol Estate", "Ibiza, Espanha")}
              ${place("Casa Cubo", "St. Moritz, Suíça")}
              ${place("Inveoo Audio Concept Store", "Viena, Áustria")}
              ${place("Shore House", "Catar")}
            </ul></div>
          </div>
          <div class="p-strip">
            <figure><img src="${P}four-seasons-firenze.jpg" alt=""><figcaption>Four Seasons Hotel · Florença</figcaption></figure>
            <figure><img src="${P}portinari.jpg" alt=""><figcaption>Palazzo Portinari-Salviati · Florença</figcaption></figure>
            <figure><img src="${P}four-seasons-beirut.jpg" alt=""><figcaption>Four Seasons Hotel · Beirute</figcaption></figure>
          </div>
        </div>
        <p class="p-pg">02</p>
      </section>

      <section class="p-page p-why">
        <figure class="p-hero"><img src="${P}spa-piscina.jpg" alt=""></figure>
        <div class="p-in">
          <p class="p-eyebrow">Por que escolher</p>
          <h2>Architettura Sonora</h2>
          <div class="p-cols">
            <p>Na interseção entre design e tecnologia, a Architettura Sonora muda a perspectiva sobre o som. Combinamos som e espaço de forma intuitiva e inspiradora, porque ouvir deve ser uma experiência que cativa todos os sentidos.</p>
            <p>A personalização é a essência do nosso trabalho: cada cliente adapta a experiência sonora às demandas acústicas e estéticas do seu espaço. Não se trata de preencher ambientes com som, e sim de aprimorar a maneira como vivemos, trabalhamos e relaxamos.</p>
          </div>
          <ol class="p-reasons">
            <li><b>Materiais nobres</b>Concreto, mármore, travertino e pedras naturais, trabalhados à mão.</li>
            <li><b>Áudio profissional</b>Engenharia B&amp;C Group: precisão e profundidade mesmo em volumes intensos.</li>
            <li><b>Feito sob medida</b>Material, cor, tratamento e acabamentos metálicos definidos para cada projeto.</li>
            <li><b>Indoor &amp; outdoor</b>Peças pensadas para viver dentro e fora de casa, com liberdade de posicionamento.</li>
            <li><b>Design que integra</b>Objetos de arquitetura, nunca caixas acústicas: o som passa a fazer parte do espaço.</li>
            <li><b>Made in Italy</b>Herança artesanal italiana, peça por peça.</li>
          </ol>
          <p class="p-quote">Paisagens sonoras que não são apenas ouvidas, mas sentidas, projetadas em torno de você.</p>
        </div>
        <p class="p-pg">03</p>
      </section>`;
    $("#print-area").innerHTML = intro + `
      <div class="p-head"><img src="assets/img/logo/logo-preto.png" alt="Architettura Sonora">
        <div class="meta">Cotação <b>${num}</b><br>${now.toLocaleDateString("pt-BR")}<br>Tabela ${esc(C.source.replace(/\.xlsx$/i, ""))}</div></div>
      <p class="p-title">Cotação</p>
      <div class="p-client">${cl}</div>
      <table class="p-table"><thead><tr><th style="width:72pt"></th><th>Peça e configuração</th><th style="text-align:right">Qtd</th><th style="text-align:right">Unitário</th><th style="text-align:right">Subtotal</th></tr></thead><tbody>
      ${Q.items.map(i => `<tr><td><div class="p-thumb">${(specOf["p" + i.id] = i.spec, thumb(i.spec, "p" + i.id))}</div></td>
        <td><div class="p-name">${esc(i.name)}</div><ul class="p-cfg">${itemLines(i).map(l => `<li>${l}</li>`).join("")}</ul></td>
        <td class="p-num">${i.qty}</td><td class="p-num">${brl(i.unit)}</td><td class="p-num">${i.unit == null ? "sob consulta" : brl(i.unit * i.qty)}</td></tr>`).join("")}
      </tbody></table>
      <div class="p-total"><span>Total estimado</span><b>${brl(t)}</b></div>
      ${c.obs ? `<div class="p-notes"><b>Observações</b><br>${esc(c.obs).replace(/\n/g, "<br>")}</div>` : ""}
      <div class="p-notes">Valores em reais (R$) conforme a tabela vigente${consult ? `. ${consult} item(ns) com valor sob consulta não estão somados no total` : ""}. As imagens são ilustrativas: cores e veios de materiais naturais variam de peça para peça. Proposta sujeita a confirmação de disponibilidade e prazo.</div>
      <div class="p-foot">ARCHITETTURA SONORA · Crafted by Sound · Made in Italy</div>`;
    fillComposed($("#print-area"), specOf).then(() => {
      const imgs = [...$("#print-area").querySelectorAll("img")];
      return Promise.all(imgs.map(im => im.complete ? 1 : new Promise(r => { im.onload = im.onerror = r; })));
    }).then(() => {
      const old = document.title; document.title = `Cotação ${num}${c.cliente ? " - " + c.cliente : ""}`;
      window.print(); document.title = old;
    });
  }

  // ------------------------------------------------------------ realidade aumentada (celular)
  // Android: WebXR no Chrome · iPhone: AR Quick Look (o model-viewer gera o USDZ a partir do GLB)
  const MV_SRC = "https://cdn.jsdelivr.net/npm/@google/model-viewer@4.0.0/dist/model-viewer.min.js";
  let mv = null;
  const arMsg = t => { $("#ar-msg").textContent = t; };
  async function prepareAR() {
    const sheet = $("#ar-sheet"), go = $("#ar-go");
    sheet.hidden = false; go.disabled = true;
    arMsg("Preparando a peça com os opcionais escolhidos…");
    try {
      await import(MV_SRC);
      await customElements.whenDefined("model-viewer");
      const { blob, usdz, placement } = await AS3D.exportGLB(spec("ar"));
      if (mv) { URL.revokeObjectURL(mv.src); URL.revokeObjectURL(mv.getAttribute("ios-src")); mv.remove(); }
      mv = document.createElement("model-viewer");
      mv.className = "ar-mv";
      mv.setAttribute("ar", ""); mv.setAttribute("ar-modes", "webxr quick-look scene-viewer");
      // iPhone: arquivo próprio com a fixação certa (parede na vertical, teto pelo florão, chão pela base)
      mv.setAttribute("ios-src", URL.createObjectURL(usdz));
      mv.setAttribute("ar-scale", "fixed"); mv.setAttribute("ar-placement", placement === "wall" ? "wall" : "floor");
      mv.setAttribute("alt", fam().name);
      const loaded = new Promise((ok, bad) => { mv.addEventListener("load", ok, { once: true }); mv.addEventListener("error", bad, { once: true }); });
      mv.src = URL.createObjectURL(blob);
      document.body.appendChild(mv);
      await loaded;
      if (!mv.canActivateAR) { arMsg("Este aparelho ou navegador não abre a realidade aumentada. No iPhone, use o Safari; no Android, o Chrome."); return; }
      arMsg(placement === "wall"
        ? "Pronto. Aponte a câmera para a parede, mova o celular devagar e toque para fixar a peça em tamanho real."
        : placement === "ceiling"
        ? "Pronto. Aponte a câmera para o teto, mova o celular devagar e toque para pendurar a peça em tamanho real."
        : "Pronto. Aponte a câmera para o chão, mova o celular devagar e toque para posicionar a peça em tamanho real. Arraste para mover e gire com dois dedos.");
      go.disabled = false;
    } catch (e) {
      console.warn(e); arMsg("Não foi possível preparar a realidade aumentada agora. Verifique a conexão e tente de novo.");
    }
  }
  $("#ar-btn").addEventListener("click", prepareAR);
  $("#ar-go").addEventListener("click", () => { if (mv) { mv.activateAR(); $("#ar-sheet").hidden = true; } });
  $("#ar-close").addEventListener("click", () => { $("#ar-sheet").hidden = true; });

  // ------------------------------------------------------------ início
  setFamily(location.hash.slice(1));
  renderCart();
  addEventListener("as3d-ready", () => { if (AS3D.has(S.fam)) { draw.lastFam = null; draw(); } setTimeout(refreshSnaps, 600); });
  if (window.AS3D) { draw(); setTimeout(refreshSnaps, 600); }
  addEventListener("resize", () => document.documentElement.style.setProperty("--panel-w", $("#panel").getBoundingClientRect().width + "px"));
})();
