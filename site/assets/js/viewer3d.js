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
function baseTex(src) {
  if (!texCache[src]) {
    const t = texLoader.load(src, () => requestRender());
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
function cylinder({ D, H, B }) {
  return (sp) => {
    const g = new THREE.Group(), met = metalMat(sp.base, sp.baseRal);
    g.add(disc(D * .98, 1.2, met, 0));                              // base
    g.add(ring(D * .93, .55, met, 1.0));
    g.add(ring(D * .99, .5, met, B - .6));                          // anel superior
    g.add(disc(D * .99, .8, met, B - 1.1));
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2, r = D * .44; g.add(rod(Math.cos(a) * r, 1, Math.sin(a) * r, Math.cos(a) * r, B - 1, Math.sin(a) * r, .55, met)); }
    const c = cone(D * .74, B * .72, met); c.position.y = 1.2 * CM; g.add(c);
    const b = cylBody(D, H - B, sp.material); b.position.y = (B + (H - B) / 2) * CM; g.add(b);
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
function sphere({ D, H }) {
  return (sp) => {
    const g = new THREE.Group(), met = metalMat(sp.base, sp.baseRal), R = D / 2;
    const dish = D * 1.12, ringD = D * .56, ringY = 22;
    const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(dish / 2 * CM, 0), new THREE.Vector2(dish / 2 * CM, 1.6 * CM), new THREE.Vector2((dish / 2 - .6) * CM, 1.6 * CM), new THREE.Vector2((dish / 2 - 2) * CM, .9 * CM), new THREE.Vector2(0, .9 * CM)];
    g.add(mesh(new THREE.LatheGeometry(pts, 128), met));
    g.add(ring(ringD, .5, met, ringY));
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + Math.PI / 2; g.add(rod(Math.cos(a) * ringD / 2, ringY, Math.sin(a) * ringD / 2, Math.cos(a) * (dish / 2 - 1.2), 1.4, Math.sin(a) * (dish / 2 - 1.2), .45, met)); }
    const defl = cone(D * .42, 9, bodyMat(sp.material, D * 1.3, 9)); defl.position.y = .9 * CM; g.add(defl);
    const sg = new THREE.SphereGeometry(R * CM, 160, 96);
    const s = mesh(sg, bodyMat(sp.material, Math.PI * D, Math.PI * D / 2));
    s.position.y = (ringY + Math.sqrt(R * R - (ringD / 2) ** 2) + .4) * CM; g.add(s);
    return g;
  };
}
// Spherina: cúpula suspensa por cabo, prato com deflector preso por 3 hastes
function spherina({ D }) {
  return (sp) => {
    const g = new THREE.Group(), R = D / 2, cut = .42 * R;        // cúpula cortada abaixo do centro
    const met = metalMat("polished"), mat = bodyMat(sp.material, Math.PI * D, Math.PI * D / 2);
    const dome = mesh(new THREE.SphereGeometry(R * CM, 160, 96, 0, Math.PI * 2, 0, Math.PI - Math.acos(cut / R)), mat);
    g.add(dome);
    const rimR = Math.sqrt(R * R - cut * cut);
    const under = mesh(new THREE.CircleGeometry(rimR * CM, 96), new THREE.MeshStandardMaterial({ color: "#1a1a1a", roughness: .9 }));
    under.rotation.x = Math.PI / 2; under.position.y = -cut * CM; g.add(under);
    // prato inferior (calota) + deflector
    const bowlY = -cut - 7.5, bw = D * .62, pts = [];
    for (let i = 0; i <= 30; i++) { const t = i / 30; pts.push(new THREE.Vector2(bw / 2 * Math.sin(t * Math.PI / 2) * CM, (bowlY - 4.2 * Math.cos(t * Math.PI / 2)) * CM)); }
    pts.push(new THREE.Vector2(bw / 2 * CM, (bowlY + .6) * CM)); pts.push(new THREE.Vector2(0, (bowlY + .6) * CM));
    g.add(mesh(new THREE.LatheGeometry(pts, 128), mat));
    const defl = cone(D * .3, 3.6, mat); defl.position.y = (bowlY + .6) * CM; g.add(defl);
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + Math.PI / 2, r = bw * .42; g.add(rod(Math.cos(a) * r, bowlY + .6, Math.sin(a) * r, Math.cos(a) * r, -cut, Math.sin(a) * r, .22, met)); }
    // cabo
    const curve = new THREE.CatmullRomCurve3([[0, R, 0], [0, R + 14, 1.2], [.8, R + 30, -1], [0, R + 60, 0]].map(p => new THREE.Vector3(...p).multiplyScalar(CM)));
    g.add(mesh(new THREE.TubeGeometry(curve, 64, .32 * CM, 12), new THREE.MeshStandardMaterial({ color: "#111", roughness: .6 }), false));
    g.add(disc(2.4, 1.2, metalMat("black"), R - .2));
    g.userData.hanging = true;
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
const MODELS = {
  "small-cylinder": smallCylinder({ D: 24, H: 40, B: 14 }),
  "medium-cylinder": cylinder({ D: 24, H: 45, B: 15 }),
  "tall-cylinder": cylinder({ D: 23, H: 55, B: 16 }),
  "big-cylinder": cylinder({ D: 27, H: 68, B: 19 }),
  "sphere-360": sphere({ D: 36 }),
  "spherina-air": spherina({ D: 30 }),
  "spherina-pluma": spherina({ D: 30 }),
  "cube-400": cube({ W: 40, Hb: 40, B: 15 }),
  "cube-400-ipogeo": cube({ W: 40, Hb: 40, B: 15 }),
  "cubino": cubino({ W: 30, Hb: 21, B: 8.5 }),
};

// ------------------------------------------------------------------ cena
let renderer, scene, camera, controls, ground, key, model, curKey, curId, el, dirty = true, raf;
function requestRender() { dirty = true; }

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
  scene.add(new THREE.HemisphereLight("#ffffff", "#d8d2ca", .18));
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
function loop() {
  raf = requestAnimationFrame(loop);
  if (!el || !el.isConnected) return;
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
}

const build = spec => MODELS[spec.fam](spec);
// maior medida de cada peça (cm): a amostra de pedra é esticada para cobrir a peça toda
const PIECE_CM = { "small-cylinder": 54, "medium-cylinder": 60, "tall-cylinder": 71, "big-cylinder": 87,
  "sphere-360": 62, "spherina-air": 40, "spherina-pluma": 40, "cube-400": 56, "cube-400-ipogeo": 56, "cubino": 30 };
function dispose(o) {
  // texturas ficam no cache (compartilhadas): só geometria e material são liberados
  o.traverse(x => { if (x.isMesh) { x.geometry.dispose(); (Array.isArray(x.material) ? x.material : [x.material]).forEach(m => m.dispose()); } });
}

function setModel(spec) {
  const id = JSON.stringify([spec.fam, spec.material, spec.base, spec.baseRal]);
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
  requestRender();
}

const AS3D = {
  has: key => !!MODELS[key],
  show(container, spec) {
    if (!renderer) init();
    if (!container.contains(renderer.domElement)) {
      container.innerHTML = "";
      container.appendChild(renderer.domElement);
      const b = document.createElement("span"); b.className = "badge"; b.textContent = "3D · arraste para girar"; container.appendChild(b);
    }
    el = container;
    setModel(spec); resize();
  },
  async snapshot(spec, w = 420, h = 520) {
    if (!renderer) init();
    const prev = { model, curId, curKey, size: renderer.getSize(new THREE.Vector2()), aspect: camera.aspect, pos: camera.position.clone(), tgt: controls.target.clone() };
    setModel(spec);
    await new Promise(r => setTimeout(r, 350));          // texturas
    renderer.setSize(w, h, false); camera.aspect = w / h; frame(false); renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL("image/webp", .86);
    renderer.setSize(prev.size.x, prev.size.y, false); camera.aspect = prev.aspect; camera.updateProjectionMatrix();
    camera.position.copy(prev.pos); controls.target.copy(prev.tgt); requestRender();
    return url;
  },
};
window.AS3D = AS3D;
window.dispatchEvent(new Event("as3d-ready"));
