/* ARCHITETTURA SONORA — visualizador 3D (three.js)
   Modelos procedurais das peças de forma geométrica, com as amostras reais de material
   em escala real e metais com reflexo (PBR). Exposto como window.AS3D:
     AS3D.has(key)            → a peça tem modelo 3D?
     AS3D.show(el, spec)      → mostra/atualiza o 3D dentro de el
     AS3D.snapshot(spec)      → Promise<dataURL> (miniatura do orçamento / PDF) */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const CM = 0.01;               // unidades: centímetros → metros
const SAMPLE_CM = 13;          // uma amostra de material representa ~13 cm

// ------------------------------------------------------------------ materiais
const texLoader = new THREE.TextureLoader();
const texCache = {};
// a peça só aparece com as texturas prontas (sem quadro branco/bugado no primeiro acesso)
let texPending = 0, revealTimer = 0, shownOnce = false;
function reveal() { clearTimeout(revealTimer); if (el) { el.classList.remove("loading3d"); shownOnce = true; } requestRender(); }
function texDone() { if (--texPending <= 0) { texPending = 0; reveal(); } }
function baseTex(src) {
  if (!texCache[src]) {
    texPending++;
    const t = texLoader.load(src, () => { requestRender(); texDone(); }, undefined, texDone);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
    t.anisotropy = 8;
    texCache[src] = t;
  }
  return texCache[src];
}
// textura com repetição para uma superfície de (w × h) cm
function texFor(src, wcm, hcm, tileCm) {
  const t = baseTex(src).clone();
  t.repeat.set(Math.max(.2, wcm / tileCm), Math.max(.2, hcm / tileCm));
  t.needsUpdate = true;
  return t;
}

const METAL = {
  black:    { color: "#161616", metalness: .25, roughness: .5 },
  alu:      { color: "#1b1b1d", metalness: .55, roughness: .42 },
  polished: { color: "#e9eaeb", metalness: 1, roughness: .07 },
  satin:    { color: "#cfd0d1", metalness: 1, roughness: .3 },
  brass:    { color: "#b8925b", metalness: 1, roughness: .28 },
  gunmetal: { color: "#55585b", metalness: 1, roughness: .3 },
};
function metalMat(fin, ral) {
  const p = fin === "ral" ? { color: ral || "#6b6f72", metalness: .1, roughness: .55 } : (METAL[fin] || METAL.black);
  return new THREE.MeshPhysicalMaterial({ ...p, clearcoat: fin === "black" || fin === "ral" ? .15 : 0 });
}

// material do corpo: amostra real (concreto, Klondike, pedras) ou pintura.
// A textura é projetada nos 3 eixos (triplanar) em centímetros reais: não depende do UV da peça,
// não estica nos polos da esfera e não cria emendas.
//  - concreto: grão fino, amostra repetida em escala real (13 cm)
//  - pedras / Ipogeo: UMA amostra cobre a peça inteira (veios contínuos, sem repetição)
let pieceCm = 40;   // maior medida da peça montada (definida em setModel)
function bodyMat(m) {
  const src = m.img;
  const isConcrete = /swatches\/cn[pwr]?\.jpg/.test(src || "");
  const isKlondike = /swatches\/kl/.test(src || "");
  const p = { color: "#ffffff", roughness: .88, metalness: 0 };
  let tile = SAMPLE_CM, single = false;
  if (m.paint) Object.assign(p, { color: m.paint, roughness: .78 });
  else if (src) {
    p.map = baseTex(src);
    if (isKlondike) { tile = 20; Object.assign(p, { roughness: .42, metalness: /kl(gl|sl|br)/.test(src) ? .45 : .18, clearcoat: .25, clearcoatRoughness: .4 }); }
    // Ipogeo (amostra grande): uma só cobre a peça; pedras (amostra pequena): repete a cada 24 cm
    else if (!isConcrete) { if (/swatches\/ipo/.test(src)) single = true; else tile = 24; p.roughness = .58; }
  } else p.color = m.hex || "#999";
  if (m.gloss) Object.assign(p, { roughness: .12, clearcoat: .8, clearcoatRoughness: .06 });
  if (m.smooth) Object.assign(p, { roughness: .45 });
  const mat = new THREE.MeshPhysicalMaterial(p);
  if (p.map) triplanar(mat, tile, single, isConcrete ? .4 : 0);
  return mat;
}
// soft: suaviza os poros do concreto (mistura com uma versão desfocada da própria amostra)
function triplanar(mat, tile, single, soft) {
  const u = { tpTile: { value: tile }, tpSingle: { value: single ? 1 : 0 }, tpPiece: { value: pieceCm },
              tpCenter: { value: new THREE.Vector3() }, tpSoft: { value: soft } };
  mat.userData.tp = u;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTpPos;\nvarying vec3 vTpNor;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTpPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvTpNor = normalize(mat3(modelMatrix) * normal);");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTpPos;\nvarying vec3 vTpNor;\nuniform float tpTile;\nuniform float tpSingle;\nuniform float tpPiece;\nuniform vec3 tpCenter;\nuniform float tpSoft;")
      .replace("#include <map_pars_fragment>", "#include <map_pars_fragment>\n#ifdef USE_MAP\nvec4 tpTex(vec2 uv) { return mix(texture2D(map, uv), texture2D(map, uv, 4.0), tpSoft); }\n#endif")
      .replace("#include <map_fragment>", `
        #ifdef USE_MAP
          vec3 tpN = pow(abs(normalize(vTpNor)), vec3(5.0)); tpN /= (tpN.x + tpN.y + tpN.z);
          vec3 tpP = (vTpPos - tpCenter) * 100.0;
          tpP = tpSingle > .5 ? tpP / (tpPiece * 1.08) + .5 : tpP / tpTile;
          float tpO = 1.0 - tpSingle;   // deslocamento por face só quando a amostra repete
          vec4 tpC = tpTex(tpP.zy) * tpN.x + tpTex(tpP.xz + .37 * tpO) * tpN.y + tpTex(tpP.xy + .19 * tpO) * tpN.z;
          diffuseColor *= tpC;
        #endif`);
  };
}

// ------------------------------------------------------------------ geometria
const mesh = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; return o; };
function cylBody(d, h, m, seg = 128) {
  const g = new THREE.CylinderGeometry(d / 2 * CM, d / 2 * CM, h * CM, seg, 1);
  const side = bodyMat(m, Math.PI * d, h), cap = bodyMat(m, d, d);
  return mesh(g, [side, cap, cap]);
}
function bevelBox(w, h, d, r = .6) {
  // caixa com cantos levemente arredondados (peças artesanais)
  const s = new THREE.Shape(), x = w / 2 - r, y = d / 2 - r;
  s.moveTo(-x, -d / 2); s.lineTo(x, -d / 2); s.quadraticCurveTo(w / 2, -d / 2, w / 2, -y);
  s.lineTo(w / 2, y); s.quadraticCurveTo(w / 2, d / 2, x, d / 2); s.lineTo(-x, d / 2);
  s.quadraticCurveTo(-w / 2, d / 2, -w / 2, y); s.lineTo(-w / 2, -y); s.quadraticCurveTo(-w / 2, -d / 2, -x, -d / 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * r, bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 3, curveSegments: 6 });
  g.rotateX(-Math.PI / 2); g.translate(0, r, 0); g.scale(CM, CM, CM);
  boxUV(g, w, h, d);
  return g;
}
// UV em cm (projeção pela face dominante) → textura em escala real em todas as faces
function boxUV(g) {
  const pos = g.attributes.position, nor = g.attributes.normal, uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / CM, y = pos.getY(i) / CM, z = pos.getZ(i) / CM;
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = x; v = z; } else if (ax >= az) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u; uv[i * 2 + 1] = v;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}
const bodyMatCm = m => bodyMat(m, 1, 1, true);   // geometrias com UV em cm
function cone(dBottom, h, mat, seg = 96) {
  const pts = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(new THREE.Vector2((dBottom / 2) * Math.pow(1 - t, 1.25) * CM + .0004, t * h * CM)); }
  return mesh(new THREE.LatheGeometry(pts, seg), mat);
}
function rod(x1, y1, z1, x2, y2, z2, r, mat) {
  const a = new THREE.Vector3(x1, y1, z1).multiplyScalar(CM), b = new THREE.Vector3(x2, y2, z2).multiplyScalar(CM);
  const g = new THREE.CylinderGeometry(r * CM, r * CM, a.distanceTo(b), 20);
  const o = mesh(g, mat); o.position.copy(a).add(b).multiplyScalar(.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return o;
}
function disc(d, h, mat, y = 0, seg = 96) { const o = mesh(new THREE.CylinderGeometry(d / 2 * CM, d / 2 * CM, h * CM, seg), mat); o.position.y = (y + h / 2) * CM; return o; }
function ring(d, tube, mat, y) { const o = mesh(new THREE.TorusGeometry(d / 2 * CM, tube * CM, 16, 128), mat); o.rotation.x = Math.PI / 2; o.position.y = y * CM; return o; }

// cilindros: corpo sobre gaiola de 4 hastes com deflector cônico
// (foto de fábrica: plinto grosso e chato, 4 barras chatas junto à borda, prato fino sob o corpo
//  e deflector de perfil côncavo com ponta fina; no Big o deflector é no material do corpo)
function cylinder({ D, H, B, coneBody = false }) {
  return (sp) => {
    const g = new THREE.Group(), met = metalMat(sp.base, sp.baseRal), t = 1.5, pl = .8, gap = B - t - pl;   // chapa fina embaixo e prato fino sob o corpo
    g.add(disc(D, t, met, 0));                                      // plinto
    g.add(disc(D, pl, met, B - pl));                                // prato sob o corpo
    for (let i = 0; i < 4; i++) {                                   // barras chatas
      const a = Math.PI / 4 + i * Math.PI / 2, r = D / 2 - 1.3, w = 1.5;
      const bar = mesh(new THREE.BoxGeometry(w * CM, gap * CM, w * CM), met);
      bar.position.set(Math.cos(a) * r * CM, (t + gap / 2) * CM, Math.sin(a) * r * CM); bar.rotation.y = -a; g.add(bar);
    }
    const pts = [], r0 = D * .37, hc = gap * .8;                    // deflector côncavo
    for (let i = 0; i <= 48; i++) { const s = i / 48; pts.push(new THREE.Vector2((r0 * Math.pow(1 - s, 1.6) + .05) * CM, (t + s * hc) * CM)); }
    g.add(mesh(new THREE.LatheGeometry(pts, 128), coneBody ? bodyMat(sp.material) : met));
    const b = cylBody(D, H - B, sp.material); b.position.y = (B + (H - B) / 2) * CM; g.add(b);
    // LED: anel sob o prato do corpo, iluminando o deflector e a base
    g.userData.led = { y: B - pl - .15, r: D * .34, pool: D * 2.1, cam: B * .45 };
    return g;
  };
}
// Small Cylinder: base fundida em forma de corneta com 3 aletas
function smallCylinder({ D, H, B }) {
  return (sp) => {
    const g = new THREE.Group(), met = metalMat(sp.base, sp.baseRal);
    const pts = [];
    for (let i = 0; i <= 40; i++) { const t = i / 40; pts.push(new THREE.Vector2((D * .5 - (D * .5 - D * .09) * Math.pow(t, .45)) * CM, t * (B - 1.6) * CM)); }
    g.add(mesh(new THREE.LatheGeometry(pts, 128), met));
    g.add(disc(D, 1.4, met, 0));
    g.add(disc(D * .97, 1.0, met, B - 1.6));
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3 + Math.PI / 6, fin = mesh(new THREE.BoxGeometry(D * .36 * CM, (B - 2) * CM, .9 * CM), met);
      fin.position.set(Math.cos(a) * D * .2 * CM, (B / 2) * CM, Math.sin(a) * D * .2 * CM); fin.rotation.y = -a; g.add(fin);
    }
    const b = cylBody(D, H - B, sp.material); b.position.y = (B + (H - B) / 2) * CM; g.add(b);
    return g;
  };
}
// Sphere 360: esfera sobre anel de 3 pernas e prato com deflector
// (foto de fábrica: aro inferior chato, piso + deflector côncavo no material do corpo,
//  3 pernas chatas inclinadas até o aro superior, onde a esfera se apoia sobre um copo escuro)
function band(dOut, h, t, y, mat) {            // aro chato (fita de metal)
  const ro = dOut / 2, ri = ro - t;
  const pts = [[ri, y], [ro, y], [ro, y + h], [ri, y + h], [ri, y]].map(([r, yy]) => new THREE.Vector2(r * CM, yy * CM));
  mat.side = THREE.DoubleSide;                   // perfil fechado: garante as faces internas do aro
  return mesh(new THREE.LatheGeometry(pts, 160), mat);
}
function flatBar(r1, y1, r2, y2, a, w, t, mat) {   // perna chata no plano radial do ângulo a
  const p1 = new THREE.Vector3(Math.cos(a) * r1, y1, Math.sin(a) * r1), p2 = new THREE.Vector3(Math.cos(a) * r2, y2, Math.sin(a) * r2);
  const dir = p2.clone().sub(p1), len = dir.length(); dir.normalize();
  const xA = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), zA = new THREE.Vector3().crossVectors(xA, dir);
  const o = mesh(new THREE.BoxGeometry(w * CM, len * CM, t * CM), mat);
  o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xA, dir, zA));
  o.position.copy(p1.add(p2).multiplyScalar(.5 * CM));
  return o;
}
function sphere({ D }) {
  return (sp) => {
    const g = new THREE.Group(), met = metalMat(sp.base, sp.baseRal), R = D / 2, body = bodyMat(sp.material);
    // medidas da ficha técnica: 49 cm de altura total, esfera ⌀36
    const outD = D * .96, topD = D * .56, topY = 14.5, bh = 1.4;
    g.add(band(outD, bh, .7, 0, met));                                          // aro inferior
    g.add(disc(outD - 1.6, .7, body, .1));                                      // piso no material do corpo
    const pts = [];                                                             // deflector côncavo (ponta fina)
    for (let i = 0; i <= 40; i++) { const t = i / 40; pts.push(new THREE.Vector2(((outD / 2 - 1.2) * Math.pow(1 - t, 1.75) + .05) * CM, (.8 + t * 10.4) * CM)); }
    g.add(mesh(new THREE.LatheGeometry(pts, 128), body));
    g.add(band(topD, bh, .8, topY, met));                                       // aro superior
    g.add(band(topD * .9, 1.1, .5, topY - 1.3, met));                           // copo sob a esfera
    g.add(disc(topD * .86, .3, met, topY - 1.3));
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3 - Math.PI / 2;                              // uma perna atrás, duas na frente
      g.add(flatBar(outD / 2 - .35, .2, topD / 2 - .4, topY + bh / 2, a, 1.3, .55, met));
    }
    const s = mesh(new THREE.SphereGeometry(R * CM, 160, 96), body);
    const rIn = topD / 2 - .8;
    s.position.y = (topY + bh + Math.sqrt(R * R - rIn * rIn) - .2) * CM; g.add(s);
    // LED: anel sob o copo da esfera, iluminando o deflector, o piso e o chão
    g.userData.led = { y: topY - 1.45, r: topD * .36, pool: D * 1.8, cam: topY * .45 };
    return g;
  };
}
// Spherina: cúpula suspensa por cabo, prato com deflector preso por 3 hastes
function spherina({ D }) {
  return (sp) => {
    const g = new THREE.Group(), R = D / 2, cut = .27 * R;        // cúpula cortada abaixo do centro (ficha: ~28 cm de altura)
    const met = metalMat("polished"), mat = bodyMat(sp.material, Math.PI * D, Math.PI * D / 2);
    const dome = mesh(new THREE.SphereGeometry(R * CM, 160, 96, 0, Math.PI * 2, 0, Math.PI - Math.acos(cut / R)), mat);
    g.add(dome);
    const rimR = Math.sqrt(R * R - cut * cut);
    const under = mesh(new THREE.CircleGeometry(rimR * CM, 96), new THREE.MeshStandardMaterial({ color: "#1a1a1a", roughness: .9 }));
    under.rotation.x = Math.PI / 2; under.position.y = -cut * CM; g.add(under);
    // prato inferior (calota) + deflector
    const bowlY = -cut - 5, bw = D * .7, pts = [];
    for (let i = 0; i <= 30; i++) { const t = i / 30; pts.push(new THREE.Vector2(bw / 2 * Math.sin(t * Math.PI / 2) * CM, (bowlY - 4.2 * Math.cos(t * Math.PI / 2)) * CM)); }
    pts.push(new THREE.Vector2(bw / 2 * CM, (bowlY + .6) * CM)); pts.push(new THREE.Vector2(0, (bowlY + .6) * CM));
    g.add(mesh(new THREE.LatheGeometry(pts, 128), mat));
    const defl = cone(D * .3, 3.6, mat); defl.position.y = (bowlY + .6) * CM; g.add(defl);
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + Math.PI / 2, r = bw * .42; g.add(rod(Math.cos(a) * r, bowlY + .6, Math.sin(a) * r, Math.cos(a) * r, -cut, Math.sin(a) * r, .22, met)); }
    // cabo
    const curve = new THREE.CatmullRomCurve3([[0, R, 0], [0, R + 14, 1.2], [.8, R + 30, -1], [0, R + 60, 0]].map(p => new THREE.Vector3(...p).multiplyScalar(CM)));
    const cab = mesh(new THREE.TubeGeometry(curve, 64, .32 * CM, 12), new THREE.MeshStandardMaterial({ color: "#111", roughness: .6 }), false);
    cab.userData.cable = true; g.add(cab);   // cabo some na miniatura (peça maior e centralizada)
    const rose = disc(9, 1.4, metalMat("black"), R + 60 - 1.4); rose.userData.cable = true; g.add(rose);   // florão no teto: o cabo sai só daqui
    g.add(disc(2.4, 1.2, metalMat("black"), R - .2));
    g.userData.hanging = true;
    // LED: aro de luz na borda de baixo da cúpula, iluminando o prato e o deflector
    g.userData.led = { y: -cut - .12, r: rimR * .86, cam: -cut - 3 };
    return g;
  };
}
// Cube 400: cubo sobre quadro de inox com deflector piramidal
function cube({ W, Hb, B }) {
  return (sp) => {
    const g = new THREE.Group(), met = metalMat(sp.base, sp.baseRal), t = 1.4;
    const bar = (x, y, z, sx, sy, sz) => { const o = mesh(new THREE.BoxGeometry(sx * CM, sy * CM, sz * CM), met); o.position.set(x * CM, y * CM, z * CM); g.add(o); };
    const h = W / 2 - t / 2;
    [[-h, -h], [h, -h], [h, h], [-h, h]].forEach(([x, z]) => bar(x, B / 2, z, t, B, t));          // pernas
    [0, B - t].forEach(y => { bar(0, y + t / 2, -h, W, t, t); bar(0, y + t / 2, h, W, t, t); bar(-h, y + t / 2, 0, t, t, W); bar(h, y + t / 2, 0, t, t, W); });
    bar(0, .4, 0, W - 2 * t, .8, W - 2 * t);                                                      // fundo
    const pyr = mesh(new THREE.ConeGeometry(W * .38 * Math.SQRT2 * CM, B * .62 * CM, 4, 1), met);
    pyr.rotation.y = Math.PI / 4; pyr.position.y = (.8 + B * .31) * CM; g.add(pyr);
    const body = mesh(bevelBox(W, Hb, W, .5), bodyMatCm(sp.material)); body.position.y = B * CM; g.add(body);
    // LED: moldura quadrada sob o corpo, refletida na pirâmide e no quadro de metal
    g.userData.led = { y: B - .15, square: W / 2 - t - 1.6, pool: W * 1.7, cam: B * .5 };
    return g;
  };
}
// Cubino: corpo sobre plinto piramidal do mesmo material
function cubino({ W, Hb, B }) {
  return (sp) => {
    const g = new THREE.Group(), mat = bodyMatCm(sp.material), met = metalMat("black");
    // plinto: saia reta baixa + pirâmide rasa (como na foto de fábrica), um pouco menor que o corpo
    const P = W * .94, skirt = 2, rise = 4.6;
    const sk = mesh(bevelBox(P, skirt, P, .25), mat); g.add(sk);
    const pyr = new THREE.CylinderGeometry(W * .06 * Math.SQRT2 * CM, P / 2 * Math.SQRT2 * CM, rise * CM, 4, 1);
    pyr.rotateY(Math.PI / 4); pyr.translate(0, (skirt + rise / 2) * CM, 0);
    g.add(mesh(pyr, mat));
    const r = W * .16;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, z]) => g.add(rod(x * r, skirt + 1.2, z * r, x * r, B, z * r, .55, met)));
    const body = mesh(bevelBox(W, Hb, W, .5), mat); body.position.y = B * CM; g.add(body);
    g.userData.low = true;   // peça baixa: câmera mais rente mostra o plinto e as hastes
    return g;
  };
}

// ------------------------------------------------------------------ emissores (Icarus / Daedalus)
// tela do alto-falante: malha metálica escura (textura gerada, sem arquivo)
let grilleTex;
function grilleMat() {
  if (!grilleTex) {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const x = c.getContext("2d"); x.fillStyle = "#151515"; x.fillRect(0, 0, 256, 256);
    x.fillStyle = "#5c5c5c";
    for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) { x.beginPath(); x.arc(i * 8 + (j % 2) * 4 + 2, j * 8 + 2, 1.7, 0, 7); x.fill(); }
    grilleTex = new THREE.CanvasTexture(c); grilleTex.wrapS = grilleTex.wrapT = THREE.RepeatWrapping; grilleTex.repeat.set(3, 3);
    grilleTex.colorSpace = THREE.SRGBColorSpace; grilleTex.anisotropy = 8;
  }
  return new THREE.MeshStandardMaterial({ map: grilleTex, roughness: .5, metalness: .55, color: "#ffffff" });
}
// emissor cilíndrico com eixo em +z (frente = tela). back: tampa traseira também em metal (Daedalus)
function emitter(D, L, sp, fin, back = false) {
  const g = new THREE.Group(), met = metalMat(fin, sp.ral), band = 2.2, R = D / 2 * 1.015;
  const b0 = back ? band : 0, b = cylBody(D, L - band - b0, sp.material);
  b.rotation.x = Math.PI / 2; b.position.z = (b0 - band) / 2 * CM; g.add(b);
  const ringAt = z => { const r = mesh(new THREE.CylinderGeometry(R * CM, R * CM, band * CM, 96, 1, true), met); r.rotation.x = Math.PI / 2; r.position.z = z * CM; g.add(r); };
  ringAt(L / 2 - band / 2);
  const lip = mesh(new THREE.RingGeometry(D / 2 * .84 * CM, R * CM, 96), met); lip.position.z = L / 2 * CM; g.add(lip);
  const well = mesh(new THREE.CylinderGeometry(D / 2 * .84 * CM, D / 2 * .84 * CM, .6 * CM, 96, 1, true), new THREE.MeshStandardMaterial({ color: "#151515", roughness: .7, side: THREE.DoubleSide }));
  well.rotation.x = Math.PI / 2; well.position.z = (L / 2 - .3) * CM; g.add(well);
  const gr = mesh(new THREE.CircleGeometry(D / 2 * .85 * CM, 96), grilleMat()); gr.position.z = (L / 2 - .6) * CM; g.add(gr);
  if (back) {
    ringAt(-L / 2 + band / 2);
    const cap = mesh(new THREE.CircleGeometry(R * CM, 96), met); cap.rotation.y = Math.PI; cap.position.z = -L / 2 * CM; g.add(cap);
  }
  return g;
}
const at = (o, x, y, z) => { o.position.set(x * CM, y * CM, z * CM); return o; };

// Icarus: coluna com corpo cilíndrico na base, quadro de duas barras e dois emissores orientáveis no topo
function icarus({ D = 28, Hb = 34, H = 165, eD = 13, eL = 22 } = {}) {
  return (sp) => {
    const g = new THREE.Group(), met = metalMat(sp.metal, sp.ral);
    g.add(disc(D * .98, 2.5, bodyMat(sp.material), 0));                                     // pé no material do corpo
    g.add(disc(D * .86, 1.6, metalMat("black"), 2.5));                                      // sombra/recuo
    // ficha técnica: o quadro tem a mesma largura do pé (27 cm); o corpo fica entre as barras
    const bw = 2, bx = D / 2 - bw / 2, bd = 1.3;                                            // barras chatas
    const b = cylBody(D - 2 * bw + .4, Hb - 4.1, sp.material); b.position.y = (4.1 + (Hb - 4.1) / 2) * CM; g.add(b);
    [-bx, bx].forEach(x => g.add(at(mesh(new THREE.BoxGeometry(bw * CM, H * CM, bd * CM), met), x, H / 2, 0)));
    const cross = y => g.add(at(mesh(new THREE.BoxGeometry((2 * bx + bw) * CM, 1.6 * CM, bd * CM), met), 0, y, 0));
    const top = H - .8, mid = H - eD - 4.6;
    cross(top); cross(mid);
    [[top - .8 - (top - mid - 1.6) / 2, .62], [mid - .8 - (eD / 2 + 2.2), .5]].forEach(([y, a]) => {
      const e = emitter(eD, eL, sp, sp.metal); e.rotation.y = a; g.add(at(e, 0, y, 0));
      g.add(rod(0, y + eD / 2, 0, 0, y + eD / 2 + 2.4, 0, .5, met));                        // pino de giro
    });
    return g;
  };
}
// Icarus Sub: cilindro largo sobre pés curtos e disco no mesmo material
// ficha técnica: 34,6 cm de altura × ⌀27
function icarusSub({ D = 27, Hb = 30.1 } = {}) {
  return (sp) => {
    const g = new THREE.Group(), legs = metalMat(sp.legs, sp.ral);
    g.add(disc(D, 1.5, bodyMat(sp.material), 0));
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6, r = D * .4; g.add(rod(Math.cos(a) * r, 1.5, Math.sin(a) * r, Math.cos(a) * r, 4.5, Math.sin(a) * r, .7, legs)); }
    const b = cylBody(D * .97, Hb, sp.material); b.position.y = (4.5 + Hb / 2) * CM; g.add(b);
    return g;
  };
}
// Multiwall: placa de parede com dois emissores
function multiwall() {
  return (sp) => {
    const g = new THREE.Group(), met = metalMat(sp.metal, sp.ral), blk = metalMat("black");
    // ficha técnica: placa 27 × 12 × 2,3 cm, emissores ⌀7,3, 14,1 cm de profundidade total
    g.add(at(mesh(bevelBox(27, 12, 2.3, .3), met), 0, -6, 1.15));                      // placa (bevelBox cresce em y)
    [[-6.1, -.42], [6.1, .3]].forEach(([x, a], i) => {
      g.add(rod(x, 0, 2.3, x, 0, 4.2, .6, blk));
      const p = new THREE.Group(); at(p, x, 0, 4.2); p.rotation.set(.12, a, 0);
      const e = emitter(7.3, 10.5, sp, sp.metal); e.position.z = 5.1 * CM; p.add(e); g.add(p);
    });
    g.userData.hanging = true;
    return g;
  };
}
// Multiceiling: florão no teto, haste e dois emissores em pivôs laterais
function multiceiling() {
  return (sp) => {
    const g = new THREE.Group(), met = metalMat(sp.metal === "black" ? "polished" : sp.metal, sp.ral);   // "preto" = só as tampas
    // ficha técnica: 50,8 cm de altura, florão ⌀11, emissores ⌀7,3, 20,4 cm de largura
    g.add(disc(11, 1.4, metalMat("black"), -1.4));
    g.add(ring(11, .2, met, -1.4));
    g.add(rod(0, -1.4, 0, 0, -50.8, 0, .6, met));
    [[-30.4, 1, .5], [-43.6, -1, .55]].forEach(([y, s, tilt]) => {
      const piv = mesh(new THREE.CylinderGeometry(3.6 * CM, 3.6 * CM, 2 * CM, 64), bodyMat(sp.material));
      piv.rotation.z = Math.PI / 2; g.add(at(piv, s * 1.6, y, 0));
      const p = new THREE.Group(); at(p, s * 6.3, y, 0); p.rotation.x = tilt;
      const e = emitter(7.3, 12, sp, sp.metal); e.position.z = 2.5 * CM; p.add(e); g.add(p);
    });
    g.userData.hanging = true;
    return g;
  };
}
// Multistand: base maciça, haste fina e dois emissores no alto
function multistand() {
  return (sp) => {
    const g = new THREE.Group(), met = metalMat(sp.metal === "black" ? "polished" : sp.metal, sp.ral);
    // ficha técnica: 133 cm de altura, base ⌀30, emissores ⌀7,3
    g.add(disc(30, 2.5, bodyMat(sp.material), 0));
    g.add(rod(0, 2.5, 0, 0, 133, 0, .6, met));
    [[124.5, -1, -.3], [115.5, 1, .3]].forEach(([y, s, a]) => {
      g.add(rod(0, y, 0, s * 1.6, y, 0, .5, met));
      const e = emitter(7.3, 12, sp, sp.metal); e.rotation.y = a; g.add(at(e, s * (1.6 + 3.65), y, 0));
    });
    return g;
  };
}
// Daedalus: emissor compacto de parede em garfo articulado
function daedalus() {
  return (sp) => {
    const g = new THREE.Group(), blk = metalMat("alu"), D = 14, L = 21;   // ficha técnica: 21 × ⌀14 cm
    const plate = disc(12, 2.2, blk, 0); plate.rotation.x = Math.PI / 2; plate.position.set(0, 0, 1.1 * CM); plate.position.y = 0; g.add(plate);
    g.add(rod(0, 0, 2.2, 0, 0, 6.5, 1.1, blk));
    // garfo do lado direito (voltado para a câmera), emissor à esquerda apontando para frente/direita
    const yaw = new THREE.Group(); at(yaw, 0, 0, 6.5); yaw.rotation.y = .45; g.add(yaw);
    yaw.add(at(mesh(new THREE.BoxGeometry(4.6 * CM, 3 * CM, 1.4 * CM), blk), -1.6, 0, 0));
    yaw.add(at(mesh(new THREE.BoxGeometry(1.4 * CM, 3 * CM, 6 * CM), blk), -3.6, 0, 2.6));
    const knob = mesh(new THREE.CylinderGeometry(1.3 * CM, 1.3 * CM, 2 * CM, 32), blk); knob.rotation.z = Math.PI / 2; yaw.add(at(knob, -4.8, 0, 5));
    const tilt = new THREE.Group(); at(tilt, -(5.6 + D / 2), 0, 5); tilt.rotation.x = .18; yaw.add(tilt);
    tilt.add(emitter(D, L, sp, sp.cover, true));
    g.userData.hanging = true;
    return g;
  };
}
// Mesas 3-Point: a peça + 3 apoios redondos + tampo de vidro fumê
const glassMat = () => new THREE.MeshPhysicalMaterial({ color: "#2b2b2b", roughness: .04, metalness: 0, transparent: true, opacity: .6, clearcoat: 1, clearcoatRoughness: .02 });
function table(baseBuilder, topY, glass, puckR) {
  return (sp) => {
    const g = baseBuilder(sp), flat = sp.glassFlat, blk = metalMat("black");
    if (!flat) for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + Math.PI / 2; g.add(disc(3.6, 1.6, blk, topY).translateX(Math.cos(a) * puckR * CM).translateZ(Math.sin(a) * puckR * CM)); }
    const y = topY + (flat ? 0 : 1.6), t = 1;
    const geo = glass.round ? new THREE.CylinderGeometry(glass.round / 2 * CM, glass.round / 2 * CM, t * CM, 128) : new THREE.BoxGeometry(glass.w * CM, t * CM, glass.w * CM);
    const top = mesh(geo, glassMat(), false); top.position.y = (y + t / 2) * CM; top.renderOrder = 2; g.add(top);
    g.userData.low = !glass.round;
    return g;
  };
}

// ------------------------------------------------------------------ LED (3000 K)
// Fita de LED sob o corpo da peça: o próprio anel brilha, luzes quentes iluminam deflector e base,
// um halo pousa no chão e os metais polidos refletem o anel (mapa de reflexo capturado da cena).
const LED_COLOR = "#ffb46a";          // 3000 K
const LED_POWER = .085;               // por ponto de luz (candela, a ~10 cm da superfície)
let poolTexture = null;
function poolTex() {
  if (poolTexture) return poolTexture;
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d"), gr = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(.35, "rgba(255,255,255,.55)");
  gr.addColorStop(.7, "rgba(255,255,255,.14)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
  poolTexture = new THREE.CanvasTexture(c); poolTexture.colorSpace = THREE.SRGBColorSpace;
  return poolTexture;
}
function ledFx(L) {
  const fx = new THREE.Group(), y = L.y * CM;
  const emCol = new THREE.Color("#ffe3bd");
  const em = new THREE.MeshBasicMaterial({ color: emCol.clone(), toneMapped: false, transparent: true });
  const halo = new THREE.MeshBasicMaterial({ color: LED_COLOR, map: poolTex(), transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  const pts = [];
  if (L.square) {
    const s = L.square, tb = .45;
    [[0, -s, 2 * s, tb], [0, s, 2 * s, tb], [-s, 0, tb, 2 * s], [s, 0, tb, 2 * s]].forEach(([x, z, w, d]) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w * CM, .25 * CM, d * CM), em); o.position.set(x * CM, y, z * CM); fx.add(o);
    });
    const h = new THREE.Mesh(new THREE.PlaneGeometry(s * 2.5 * CM, s * 2.5 * CM), halo); h.rotation.x = Math.PI / 2; h.position.y = y - .05 * CM; fx.add(h);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; pts.push([Math.cos(a) * s * .8, Math.sin(a) * s * .8]); }
  } else {
    const o = new THREE.Mesh(new THREE.TorusGeometry(L.r * CM, .3 * CM, 12, 180), em); o.rotation.x = Math.PI / 2; o.position.y = y; fx.add(o);
    const h = new THREE.Mesh(new THREE.RingGeometry(L.r * .55 * CM, L.r * 1.45 * CM, 96), halo); h.rotation.x = Math.PI / 2; h.position.y = y - .05 * CM; fx.add(h);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; pts.push([Math.cos(a) * L.r * .75, Math.sin(a) * L.r * .75]); }
  }
  const lights = pts.map(([x, z]) => { const l = new THREE.PointLight(LED_COLOR, 0, 0, 2); l.position.set(x * CM, y - 1 * CM, z * CM); fx.add(l); return l; });
  let pool = null;
  if (L.pool) {   // luz no chão
    pool = new THREE.Mesh(new THREE.CircleGeometry(L.pool / 2 * CM, 96), new THREE.MeshBasicMaterial({ color: LED_COLOR, map: poolTex(),
      transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.y = .03 * CM; pool.renderOrder = 1; fx.add(pool);
  }
  fx.userData = { ledFx: true, em, emCol, halo, lights, pool, n: lights.length, cam: L.cam * CM };
  fx.visible = false;
  return fx;
}
function setLed(fx, k) {
  const u = fx.userData;
  fx.visible = k > .002;
  u.lights.forEach(l => { l.intensity = LED_POWER * (6 / u.n) * k; });
  u.em.color.copy(u.emCol).multiplyScalar(Math.min(1, .15 + k)); u.em.opacity = Math.min(1, k * 1.4);
  u.halo.opacity = .55 * k;
  if (u.pool) u.pool.material.opacity = .5 * k;
}

const MODELS = {
  // medidas das fichas técnicas (cm)
  "icarus": icarus({ D: 27, Hb: 34.6, H: 166, eD: 11.9, eL: 20 }),
  "icarus-sub": icarusSub(),
  "icarus-multiwall": multiwall(),
  "icarus-multiceiling": multiceiling(),
  "icarus-multistand": multistand(),
  "daedalus": daedalus(),
  "table-tall-cylinder": table(cylinder({ D: 22, H: 55, B: 14.7 }), 55, { round: 60 }, 22 * .3),
  "table-cubino": table(cubino({ W: 30, Hb: 20.5, B: 9.5 }), 30, { w: 60 }, 30 * .25),
  "small-cylinder": smallCylinder({ D: 22, H: 39.3, B: 14.7 }),
  "medium-cylinder": cylinder({ D: 24, H: 45, B: 15 }),        // sem ficha técnica: medida estimada
  "tall-cylinder": cylinder({ D: 22, H: 55, B: 14.7 }),
  "big-cylinder": cylinder({ D: 27, H: 68, B: 18.3, coneBody: true }),
  "sphere-360": sphere({ D: 36 }),
  "spherina-air": spherina({ D: 30 }),
  "spherina-pluma": spherina({ D: 30 }),
  "cube-400": cube({ W: 40, Hb: 40, B: 17 }),
  "cube-400-ipogeo": cube({ W: 40, Hb: 40, B: 17 }),
  "cubino": cubino({ W: 30, Hb: 20.5, B: 9.5 }),
};

// ------------------------------------------------------------------ cena
let renderer, scene, camera, controls, ground, key, hemi, model, curKey, curId, el, dirty = true, raf;
function requestRender() { dirty = true; }

// modo LED: a cena escurece e o LED acende aos poucos (0 = dia, 1 = LED aceso)
let nightK = 0, nightTarget = 0, lastT = 0, cubeRT = null, cubeCam = null;
const ease = t => t * t * (3 - 2 * t);
function fxOf(m) { let f = null; m && m.traverse(o => { if (o.userData.ledFx) f = o; }); return f; }
function metalsOf(m) { const out = new Set(); m && m.traverse(o => { if (o.isMesh && !o.parent.userData.ledFx) [].concat(o.material).forEach(x => { if (x.metalness >= .5) out.add(x); }); }); return [...out]; }
function captureReflections() {
  // o anel aceso vira o mapa de reflexo dos metais (inox polido, latão…): o reflexo acompanha a peça
  const fx = fxOf(model); if (!fx) return;
  if (!cubeRT) { cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }); cubeCam = new THREE.CubeCamera(.002, 6, cubeRT); }
  const saveK = nightK; nightK = 1; applyNight(true);
  const mets = metalsOf(model); mets.forEach(m => m.visible = false);   // o metal não reflete a si mesmo
  model.updateMatrixWorld(true);
  cubeCam.position.set(0, fx.userData.cam, 0).applyMatrix4(model.matrixWorld);
  const g = ground.visible; ground.visible = false;
  const bg = scene.background; scene.background = new THREE.Color("#3b342d");   // sala à meia-luz: o cromado continua parecendo metal
  cubeCam.update(renderer, scene);
  scene.background = bg; ground.visible = g; mets.forEach(m => m.visible = true);
  nightK = saveK; fx.userData.captured = true;
}
function applyNight(skipEnv) {
  const k = ease(nightK), fx = fxOf(model);
  // à noite a peça continua legível (luz ambiente baixa e quente), o LED domina embaixo
  key.intensity = 1.25 + (.2 - 1.25) * k;
  hemi.intensity = .18 + (.05 - .18) * k;
  scene.environmentIntensity = .62 + (.2 - .62) * k;
  if (fx) {
    setLed(fx, k);
    if (!skipEnv) metalsOf(model).forEach(m => {
      const want = k > .01 && cubeRT ? cubeRT.texture : null;
      if (m.envMap !== want) { m.envMap = want; m.needsUpdate = true; }
      m.envMapIntensity = want ? 1.6 * k : 1;
    });
  }
  requestRender();
}
function stepNight(t) {
  const dt = lastT ? Math.min(.1, (t - lastT) / 1000) : 0; lastT = t;
  if (nightK === nightTarget) return;
  if (nightTarget > 0 && !(fxOf(model) || {}).userData?.captured) captureReflections();
  nightK = nightTarget > nightK ? Math.min(nightTarget, nightK + dt / .9) : Math.max(nightTarget, nightK - dt / .6);
  applyNight();
}

function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.className = "as3d";
  scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .62;
  camera = new THREE.PerspectiveCamera(26, 1, .05, 50);
  key = new THREE.DirectionalLight("#fff4e8", 1.25);
  key.position.set(-.7, 3, 1); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.bias = -.0004; key.shadow.normalBias = .01;
  const sc = key.shadow.camera; sc.left = sc.bottom = -.8; sc.right = sc.top = .8; sc.near = .5; sc.far = 6;
  scene.add(key, key.target);
  hemi = new THREE.HemisphereLight("#ffffff", "#d8d2ca", .18); scene.add(hemi);
  ground = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ opacity: .16 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  controls = new OrbitControls(camera, renderer.domElement);
  renderer.domElement.style.touchAction = "pan-y";   // celular: deslizar na vertical rola a página, na horizontal gira
  controls.enableDamping = true; controls.dampingFactor = .08; controls.enablePan = false;
  controls.minPolarAngle = .35; controls.maxPolarAngle = 1.62;
  controls.autoRotate = true; controls.autoRotateSpeed = .6;
  controls.addEventListener("change", requestRender);
  controls.addEventListener("start", () => { controls.autoRotate = false; });
  new ResizeObserver(resize).observe(document.body);
  loop();
}
function loop(t) {
  raf = requestAnimationFrame(loop);
  if (!el || !el.isConnected) return;
  stepNight(t || 0);
  if (controls.autoRotate || controls.enableDamping) controls.update();
  if (dirty || controls.autoRotate) { renderer.render(scene, camera); dirty = false; }
}
function resize() {
  if (!el || !el.isConnected) return;
  const r = el.getBoundingClientRect(), w = Math.max(50, r.width), h = Math.max(50, r.height);
  renderer.setSize(w, h, false); renderer.domElement.style.width = w + "px"; renderer.domElement.style.height = h + "px";
  camera.aspect = w / h; frame(); requestRender();
}
// enquadra a peça inteira com margem (sem "zoom absurdo")
function frame(keepAngle) {
  if (!model) return;
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const fov = camera.fov * Math.PI / 180, fitH = size.y / .74, fitW = Math.max(size.x, size.z) / .62 / camera.aspect;
  const dist = Math.max(fitH, fitW) / 2 / Math.tan(fov / 2) + Math.max(size.x, size.z) / 2;
  controls.target.copy(c);
  const dir = keepAngle ? camera.position.clone().sub(controls.target).normalize() : new THREE.Vector3(.55, model.userData.low ? .1 : .26, 1).normalize();
  camera.position.copy(c).addScaledVector(dir, dist);
  controls.minDistance = dist * .55; controls.maxDistance = dist * 1.6;
  camera.near = dist / 50; camera.far = dist * 10; camera.updateProjectionMatrix();
  const hang = model.userData.hanging;
  ground.visible = !hang;
  key.target.position.copy(c); key.position.copy(c).add(new THREE.Vector3(-.7, 3, 1));
  // área de sombra acompanha o tamanho da peça (peças altas como o Icarus projetam sombra longa)
  const sc = key.shadow.camera, ext = Math.max(.8, Math.max(size.x, size.y, size.z) * 1.1);
  sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.far = 4 + ext * 2; sc.updateProjectionMatrix();
}

const build = spec => { const g = MODELS[spec.fam](spec); if (g.userData.led) g.add(ledFx(g.userData.led)); return g; };
// maior medida de cada peça (cm): a amostra de pedra é esticada para cobrir a peça toda
const PIECE_CM = { "small-cylinder": 52, "medium-cylinder": 60, "tall-cylinder": 70, "big-cylinder": 87,
  "sphere-360": 58, "spherina-air": 40, "spherina-pluma": 40, "cube-400": 57, "cube-400-ipogeo": 57, "cubino": 30,
  "icarus": 166, "icarus-sub": 40, "icarus-multiwall": 27, "icarus-multiceiling": 51, "icarus-multistand": 133,
  "daedalus": 28, "table-tall-cylinder": 60, "table-cubino": 60 };
function dispose(o) {
  // texturas ficam no cache (compartilhadas): só geometria e material são liberados
  o.traverse(x => { if (x.isMesh) { x.geometry.dispose(); (Array.isArray(x.material) ? x.material : [x.material]).forEach(m => m.dispose()); } });
}

function setModel(spec) {
  const id = JSON.stringify([spec.fam, spec.material, spec.base, spec.baseRal, spec.metal, spec.legs, spec.cover, spec.ral, spec.glassFlat]);
  if (id === curId) return;
  const famChanged = spec.fam !== curKey;
  if (model) { scene.remove(model); dispose(model); }
  pieceCm = PIECE_CM[spec.fam] || 50;
  model = build(spec); scene.add(model);
  // centro da peça: a amostra única de pedra fica centrada (sem espelhamento visível no meio)
  const ctr = new THREE.Box3().setFromObject(model).getCenter(new THREE.Vector3());
  model.traverse(x => x.isMesh && [].concat(x.material).forEach(m => m.userData.tp && m.userData.tp.tpCenter.value.copy(ctr)));
  curKey = spec.fam; curId = id;
  frame(!famChanged);
  if (famChanged) controls.autoRotate = !AS3D.still;
  if (!fxOf(model)) nightK = nightTarget = 0;
  else if (nightK > 0) { model.updateMatrixWorld(true); captureReflections(); }
  applyNight();
}

const LED_FAMS = new Set(["medium-cylinder", "tall-cylinder", "big-cylinder", "table-tall-cylinder", "sphere-360",
  "spherina-air", "spherina-pluma", "cube-400", "cube-400-ipogeo"]);
const AS3D = {
  has: key => !!MODELS[key],
  hasLed: key => !!MODELS[key] && LED_FAMS.has(key),
  show(container, spec) {
    if (!renderer) init();
    if (!container.contains(renderer.domElement)) {
      container.innerHTML = "";
      container.appendChild(renderer.domElement);
      const b = document.createElement("span"); b.className = "badge"; b.textContent = "3D · arraste para girar"; container.appendChild(b);
    }
    el = container;
    setModel(spec); resize();
    if (texPending > 0 && !shownOnce) {
      el.classList.add("loading3d");
      if (!el.querySelector(".stage-loader")) { const s = document.createElement("span"); s.className = "stage-loader"; el.appendChild(s); }
      clearTimeout(revealTimer); revealTimer = setTimeout(reveal, 10000);
    } else reveal();
    nightTarget = spec.led && fxOf(model) ? 1 : 0;
  },
  // Realidade aumentada: a peça configurada vira um arquivo GLB em tamanho real (metros).
  // A textura triplanar do palco é um shader próprio; no arquivo ela vira UV comum com repetição na escala certa.
  async exportGLB(spec) {
    if (!renderer) init();
    const prevPiece = pieceCm; pieceCm = PIECE_CM[spec.fam] || 50;
    const g = build(spec); pieceCm = prevPiece;
    const fxs = []; g.traverse(o => o.userData.ledFx && fxs.push(o)); fxs.forEach(o => o.parent.remove(o));   // LED não vai para o arquivo AR
    g.updateMatrixWorld(true);
    const maps = [];
    g.traverse(o => {
      if (!o.isMesh) return;
      const arr = [].concat(o.material), gt = o.geometry.type;
      o.geometry.computeBoundingBox();
      const s = o.geometry.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(100);   // cm
      const mats = arr.map((m, idx) => {
        if (m.map) maps.push(m.map);
        if (!m.userData.tp || !m.map) return m;
        const tile = m.userData.tp.tpTile.value, single = m.userData.tp.tpSingle.value > .5, L = single ? pieceCm : tile;
        let u, v;
        if (gt === "ExtrudeGeometry") { u = 1 / L; v = 1 / L; }                                   // bevelBox: UV já em cm
        else if (gt === "CylinderGeometry") { if (idx === 0) { u = Math.PI * s.x / L; v = s.y / L; } else { u = s.x / L; v = s.z / L; } }
        else if (gt === "SphereGeometry") { u = Math.PI * s.x / L; v = Math.PI * s.x / 2 / L; }
        else if (gt === "LatheGeometry") { u = Math.PI * s.x / L; v = Math.max(s.y, 1) / L; }
        else { u = Math.max(s.x, s.z) / L; v = Math.max(s.y, s.z) / L; }
        const e = m.clone(); e.onBeforeCompile = () => {};
        e.map = m.map.clone(); e.map.repeat.set(single && gt !== "ExtrudeGeometry" ? 1 : u, single && gt !== "ExtrudeGeometry" ? 1 : v); e.map.needsUpdate = true;
        return e;
      });
      o.material = Array.isArray(o.material) ? mats : mats[0];
    });
    // espera as amostras de material carregarem (o arquivo precisa das imagens)
    for (let t = 0; t < 50 && maps.some(m => !m.image || (m.image.complete === false)); t++) await new Promise(r => setTimeout(r, 100));
    // peças com vários materiais (corpo + tampas) viram uma malha por material (o formato do iPhone exige)
    const multi = []; g.traverse(o => { if (o.isMesh && Array.isArray(o.material)) multi.push(o); });
    multi.forEach(o => {
      const geo = o.geometry, idx = geo.index;
      geo.groups.forEach(gr => {
        const m = o.material[gr.materialIndex]; if (!m || !idx) return;
        const part = geo.clone(); part.clearGroups(); part.setIndex(Array.from(idx.array.slice(gr.start, gr.start + gr.count)));
        const p = new THREE.Mesh(part, m); p.position.copy(o.position); p.quaternion.copy(o.quaternion); p.scale.copy(o.scale);
        o.parent.add(p);
      });
      o.parent.remove(o);
    });
    // ponto de fixação: chão = base da peça · parede = placa (frente em +z) · teto = topo (cabo/florão)
    const wall = ["icarus-multiwall", "daedalus"].includes(spec.fam), ceiling = !wall && !!g.userData.hanging;
    const root = new THREE.Group(); root.add(g);
    if (ceiling) g.position.y = -new THREE.Box3().setFromObject(g).max.y;
    root.updateMatrixWorld(true);
    const { GLTFExporter } = await import("three/addons/exporters/GLTFExporter.js");
    const { USDZExporter } = await import("three/addons/exporters/USDZExporter.js");
    const buf = await new GLTFExporter().parseAsync(root, { binary: true, maxTextureSize: 1024 });
    const usdz = await new USDZExporter().parseAsync(root, {
      ar: { anchoring: { type: "plane" }, planeAnchoring: { alignment: wall ? "vertical" : "horizontal" } },
      includeAnchoringProperties: true, quickLookCompatible: true, maxTextureSize: 1024 });
    return { blob: new Blob([buf], { type: "model/gltf-binary" }), usdz: new Blob([usdz], { type: "model/vnd.usdz+zip" }),
             placement: wall ? "wall" : ceiling ? "ceiling" : "floor" };
  },
  async snapshot(spec, w = 420, h = 520) {
    if (!renderer) init();
    const prev = { model, curId, curKey, size: renderer.getSize(new THREE.Vector2()), aspect: camera.aspect, pos: camera.position.clone(), tgt: controls.target.clone(),
                   nightK, nightTarget };
    nightK = nightTarget = 0;   // miniatura do orçamento/PDF: sempre com luz de dia
    setModel(spec);
    await new Promise(r => setTimeout(r, 350));          // texturas
    // renderiza quadrado e com folga (a peça nunca sai cortada), sem o cabo das peças suspensas
    const S = 1000, hidden = [];
    model.traverse(o => { if (o.userData.cable && o.visible) { o.visible = false; hidden.push(o); } });
    renderer.setSize(S, S, false); camera.aspect = 1; frame(false);
    camera.position.sub(controls.target).multiplyScalar(1.35).add(controls.target);
    camera.lookAt(controls.target); camera.updateProjectionMatrix();   // depois de o cliente girar, a câmera precisa voltar a mirar a peça
    renderer.render(scene, camera);
    hidden.forEach(o => o.visible = true);
    // recorta pelo conteúdo (peça + sombra) e centraliza na miniatura com margem igual para todas as peças
    const src = document.createElement("canvas"); src.width = src.height = S;
    const sx = src.getContext("2d", { willReadFrequently: true }); sx.drawImage(renderer.domElement, 0, 0, S, S);
    const px = sx.getImageData(0, 0, S, S).data;
    let x0 = S, y0 = S, x1 = 0, y1 = 0;
    for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) if (px[(y * S + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const out = document.createElement("canvas"); out.width = w; out.height = h;
    if (x1 > x0) {
      const bw = x1 - x0 + 2, bh = y1 - y0 + 2, pad = .1, k = Math.min(w * (1 - 2 * pad) / bw, h * (1 - 2 * pad) / bh);
      out.getContext("2d").drawImage(src, x0, y0, bw, bh, (w - bw * k) / 2, (h - bh * k) / 2, bw * k, bh * k);
    }
    const url = x1 > x0 ? out.toDataURL("image/webp", .9) : null;   // nada na imagem: o orçamento usa a foto
    renderer.setSize(prev.size.x, prev.size.y, false); camera.aspect = prev.aspect; camera.updateProjectionMatrix();
    camera.position.copy(prev.pos); controls.target.copy(prev.tgt);
    nightTarget = prev.nightTarget; nightK = prev.nightK; applyNight();
    return url;
  },
};
window.AS3D = AS3D;
window.dispatchEvent(new Event("as3d-ready"));
