"""
Prepara as fotos-base da pré-visualização (o configurador recolore estas fotos).

Para cada peça: recorta o fundo, separa CORPO (recebe a textura/cor escolhida)
e METAL (recebe o acabamento escolhido) e extrai a luz/sombra do corpo.

Saída: assets/img/bases/<familia>.png      (foto recortada, com transparência)
       assets/img/bases/<familia>-map.png  (R = corpo, G = metal, B = sombreamento)
       assets/js/bases.js                  (dados para o configurador)

Uso: python ferramentas/gerar_bases.py [--debug pasta]
Para trocar a foto-base de uma peça (ex.: foto nova em alta), coloque o arquivo em
fotos-base/<familia>.jpg e ajuste as regiões em BASES se preciso.
"""
import os, sys, json
import numpy as np
from PIL import Image, ImageFilter
from collections import deque

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = ROOT                                  # o site fica na raiz do projeto
PROD = os.path.join(SITE, "assets", "img", "produtos")
OUT = os.path.join(SITE, "assets", "img", "bases")

# regiões em pixels da foto original: ("r", x0, y0, x1, y1) | ("e", cx, cy, rx, ry)
# body / metal: onde pode haver corpo / metal; exclude: nunca recolorir (telas, vidro, cabo)
# body_min: luminância mínima do corpo; metal_max: luminância máxima do metal
W_ = 9999
BASES = {
    # fotos-base da tabela "AS Tabela Nov 2627" (com máscara): corpo = parte clara, base = parte escura
    "medium-cylinder":   {"photo": "(fotos-base/medium-cylinder.jpg)", "split_auto": True, "body": [], "body_lum": [("r", 0, 0, W_, W_, 78)],
                          "metal": [("r", 0, 0, W_, W_)], "metal_max": 77},
    "tall-cylinder":     {"photo": "(fotos-base/tall-cylinder.jpg)", "split_auto": True, "body": [], "body_lum": [("r", 0, 0, W_, W_, 78)],
                          "metal": [("r", 0, 0, W_, W_)], "metal_max": 77},
    "big-cylinder":      {"photo": "(fotos-base/big-cylinder.jpg)", "split_auto": True, "cone_body": True, "body": [], "body_lum": [("r", 0, 0, W_, W_, 78)],
                          "metal": [("r", 0, 0, W_, W_)], "metal_max": 77},
    "small-cylinder":    {"photo": "(fotos-base/small-cylinder.jpg — site AS)", "split_auto": True, "body": [], "body_lum": [("r", 0, 0, W_, W_, 78)], "metal": [("r", 0, 0, W_, W_)], "metal_max": 77},
    # foto do catálogo The Sound Collection #2 (p. 39): travertino, base em latão, cone no material
    "sphere-360":        {"photo": "(fotos-base/sphere-360.jpg)", "photo_finish": "brass", "sphere": (415, 431, 380),
                          "body": [("e", 415, 431, 380, 380)], "not_body": [("r", 0, 762, W_, W_)],
                          "body_lum": [("p", 415, 826, 452, 895, 525, 970, 625, 1028, 625, 1046, 205, 1046, 205, 1028, 305, 970, 378, 895, 35)], "erase": [("r", 772, 900, W_, W_)],
                          "metal": [("r", 0, 700, 770, W_)], "metal_max": 205},
    "spherina-air":      {"photo": "(fotos-base/spherina-air.jpg)", "open": 11, "body": [], "body_lum": [("r", 0, 0, W_, W_, 48)], "metal": [], "detail": 0.15},
    "cubino":            {"photo": "(fotos-base/cubino.jpg — site AS)", "body": [], "body_lum": [("r", 0, 0, W_, W_, 90)], "metal": [("r", 0, 0, W_, W_)], "metal_max": 89},
    "cube-400":          {"photo": "(fotos-base/cube-400.jpg — Ipogeo Rosso)", "body": [("p", 0, 0, 1851, 0, 1851, 1108, 1440, 1150, 1035, 1392, 0, 1262)], "metal": [("r", 0, 0, W_, W_)], "bg_lum": [("r", 1380, 900, W_, W_, 175)], "detail": 0},
    "cube-400-2lv":      {"photo": "cube-400-2lv-1324.jpg", "body": [("r", 0, 0, W_, 258)], "metal": [("r", 0, 258, W_, W_)]},
    "table-cube-400":    {"photo": "table-cube-400-1502.jpg", "body": [("r", 0, 44, W_, 256)], "metal": [("r", 0, 256, W_, W_)], "exclude": [("r", 0, 0, W_, 43)]},
    "cube-2lv":          {"photo": "cube-2lv-1348.jpg", "body": [("r", 0, 0, W_, W_)],
                          "gap": [("p", 8, 262, 212, 300, 332, 247, 332, 316, 212, 364, 8, 326, 0)],
                          "legs_at": [("r", 49, 262, 64, 332), ("r", 200, 296, 216, 367), ("r", 282, 253, 295, 309)], "metal": [], "legs": True},
    "icarus":            {"photo": "icarus-13.jpg", "body": [], "body_lum": [("r", 0, 630, W_, W_, 90), ("r", 0, 140, W_, 340, 90)],
                          "metal": [("r", 0, 0, W_, W_)]},
    "icarus-sub":        {"photo": "(fotos-base/icarus-sub.jpg)", "body": [("r", 0, 0, W_, 407), ("r", 0, 428, W_, W_)], "metal": [("r", 0, 407, W_, 428)], "legs": True, "detail": 0},
    "icarus-multiwall":  {"photo": "(fotos-base/icarus-multiwall.jpg)", "body": [], "body_sat": 16, "open": 5, "close": 11, "metal": [("r", 0, 0, W_, W_)]},
    "icarus-multiceiling": {"photo": "(fotos-base/icarus-multiceiling.jpg)", "body": [("r", 0, 250, W_, W_)], "body_max": 95, "bg_lum": [("r", 0, 0, W_, 262, 110)], "erase": [("r", 0, 236, W_, 262)], "not_body": [("e", 340, 1118, 82, 86), ("e", 769, 831, 60, 82)], "close": 9, "metal": [("r", 0, 0, W_, W_)]},
    "icarus-multistand": {"photo": "icarus-multistand-403.jpg", "body": [], "body_lum": [("r", 0, 0, W_, W_, 110)],
                          "not_body": [("r", 208, 0, 226, 72), ("r", 208, 234, 226, 412)], "metal": [("r", 0, 0, W_, W_)]},
    "daedalus":          {"photo": "(fotos-base/daedalus.jpg — site AS)", "body": [], "body_sat": 28, "open": 7, "close": 15, "metal": [("r", 0, 0, W_, W_)]},
    "table-tall-cylinder": {"photo": "table-tall-cylinder-1412.jpg", "body": [("r", 0, 98, W_, 348)], "metal": [("r", 0, 348, W_, W_)], "exclude": [("r", 0, 0, W_, 96)]},
    "table-big-cylinder":  {"photo": "table-big-cylinder-1441.jpg", "body": [("r", 0, 44, W_, 335)], "body_lum": [("p", 200, 360, 255, 445, 145, 445, 120)],
                            "metal": [("r", 0, 335, W_, W_)], "metal_max": 119, "exclude": [("r", 0, 0, W_, 42)]},
    "table-cubino":      {"photo": "table-cubino-1471.jpg", "body": [("r", 0, 92, W_, W_)], "metal": [], "exclude": [("r", 0, 0, W_, 92)]},
    "table-cube-2lv":    {"photo": "table-cube-2lv-1560.jpg", "body": [("r", 0, 58, W_, W_)],
                          "gap": [("p", 52, 242, 232, 256, 298, 217, 298, 272, 232, 301, 52, 289, 0)],
                          "legs_at": [("r", 87, 236, 98, 292), ("r", 144, 244, 153, 270), ("r", 215, 245, 227, 302), ("r", 265, 230, 276, 278)], "metal": [],
                          "exclude": [("r", 0, 0, W_, 56)], "legs": True},
}
# bases/estruturas pretas: o que for mais claro que isso dentro da estrutura é fundo
for _k in ("medium-cylinder", "tall-cylinder", "small-cylinder", "cube-400", "cube-400-2lv", "sphere-360",
           "table-tall-cylinder", "icarus", "daedalus", "icarus-sub"):
    BASES[_k].setdefault("metal_max", 125)

# borda inferior do corpo (aresta clara logo acima da base): conta como corpo, não como fundo
for _k, (_y, _h) in {"cube-400": (418, 26), "table-tall-cylinder": (348, 14)}.items():
    BASES[_k].setdefault("body_lum", []).append(("r", 0, _y, W_, _y + _h, 126))

# peças que usam a foto-base de outra
ALIAS = {"cube-400-ipogeo": "cube-400", "spherina-pluma": "spherina-air", "table-cube-400-2lv": "table-cube-400"}


def shape_mask(shape, r):
    h, w = shape
    yy, xx = np.mgrid[0:h, 0:w]
    if r[0] == "r":
        return (xx >= r[1]) & (yy >= r[2]) & (xx < r[3]) & (yy < r[4])
    if r[0] == "e":
        return ((xx - r[1]) / r[3]) ** 2 + ((yy - r[2]) / r[4]) ** 2 <= 1
    if r[0] == "p":  # polígono: ("p", x1, y1, x2, y2, ...)
        from PIL import ImageDraw
        img = Image.new("L", (w, h), 0)
        ImageDraw.Draw(img).polygon(list(zip(r[1::2], r[2::2])), fill=255)
        return np.array(img) > 0
    return np.zeros((h, w), bool)


def region_mask(shape, regs):
    m = np.zeros(shape, bool)
    for r in regs:
        m |= shape_mask(shape, r)
    return m


def foreground(rgb):
    """fundo = região conectada às bordas com cor próxima da cor da borda"""
    h, w, _ = rgb.shape
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]]).astype(float)
    bg = np.median(border, axis=0)
    dist = np.sqrt(((rgb.astype(float) - bg) ** 2).sum(2))
    near = dist < 16
    seen = np.zeros((h, w), bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if near[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if near[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not seen[ny, nx] and near[ny, nx]:
                seen[ny, nx] = True; q.append((ny, nx))
    fg = ~seen
    return fg, dist


def build(key, cfg, debug=None):
    src = os.path.join(ROOT, "fotos-base", f"{key}.jpg")
    if not os.path.exists(src):
        src = os.path.join(PROD, cfg["photo"])
    im = Image.open(src).convert("RGB")
    # amplia fotos pequenas para o palco ficar nítido o bastante
    if max(im.size) < 1400:  # fotos pequenas: amplia com filtro suave (evita pixelar no palco)
        s = 1400 / max(im.size)
        im = im.resize((round(im.width * s), round(im.height * s)), Image.Resampling.LANCZOS)
        scale = s
    else:
        scale = 1
    sc = lambda regs: [(r[0],) + tuple(v * scale for v in r[1:]) for r in regs]
    rgb = np.array(im)
    lum = rgb.astype(float) @ [.299, .587, .114]
    mask_path = os.path.join(ROOT, "fotos-base", f"{key}-mask.jpg")
    if os.path.exists(mask_path):  # máscara pronta (tabela Nov 26/27): branco = peça
        mk = Image.open(mask_path).convert("L").resize(im.size, Image.Resampling.LANCZOS)
        fg = np.array(mk) > 128
        bgdist = np.where(fg, 255.0, 0.0)
    else:
        fg, bgdist = foreground(rgb)
    excl = region_mask(lum.shape, sc(cfg.get("exclude", [])))
    body_min = cfg.get("body_min", 0)
    metal_max = cfg.get("metal_max", 255)
    body = fg & ~excl & region_mask(lum.shape, sc(cfg["body"])) & (lum >= body_min) & (lum <= cfg.get("body_max", 255))
    body &= ~region_mask(lum.shape, sc(cfg.get("not_body", [])))
    split = None
    if cfg.get("split_auto"):  # corpo só acima da gaiola: 1ª linha (abaixo de 35%) com maioria escura
        H = lum.shape[0]
        for y in range(int(H * .35), H):
            row = fg[y]
            if row.sum() > 20 and ((lum[y] < 78) & row).sum() / row.sum() > .5:
                split = y; break
    if cfg.get("body_lum"):  # regiões onde só a parte clara é corpo: ("r",..., lum_min)
        for r in cfg["body_lum"]:
            body |= fg & ~excl & shape_mask(lum.shape, sc([r[:-1]])[0]) & (lum >= r[-1]) & (bgdist >= 20)
    if cfg.get("not_body") and cfg.get("body_lum"):
        body &= ~region_mask(lum.shape, sc(cfg["not_body"]))
    if split is not None:
        yy = np.arange(lum.shape[0])[:, None]
        below = np.broadcast_to(yy >= split, lum.shape)
        body &= ~below
        if cfg.get("cone_body"):  # Big Cylinder: deflector no material do corpo (parte clara, no centro)
            W = lum.shape[1]; xx = np.arange(W)[None, :]
            cone = below & (xx > W * .22) & (xx < W * .78) & (yy < lum.shape[0] * .93) & (lum > 95) & fg
            body |= cone
    if cfg.get("body_sat"):  # corpo colorido (ex.: Klondike Ouro): separa por saturação, não por claridade
        sat = rgb.max(2).astype(float) - rgb.min(2)
        body = fg & ~excl & (sat >= cfg["body_sat"]) & (lum >= 25)
    if cfg.get("open"):  # remove partes finas (cabos, hastes) do corpo
        k = cfg["open"]
        o = Image.fromarray((body * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(k)).filter(ImageFilter.MaxFilter(k))
        body = np.array(o) > 127
    # limpa ruído: abre/fecha a máscara
    bimg = Image.fromarray((body * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(3))
    if cfg.get("close"):  # fecha buracos em texturas muito marcadas
        k = cfg["close"]
        bimg = bimg.filter(ImageFilter.MaxFilter(k)).filter(ImageFilter.MinFilter(k))
    body = (np.array(bimg) > 127) & fg & ~excl
    # fundo visto por dentro das estruturas vazadas (gaiolas, entre pés) → transparente
    hd = cfg.get("hole_dist")
    if hd:  # fundo claro entre partes do corpo (ex.: entre cúpula e prato das Spherinas)
        body &= ~(bgdist < hd)
    hole = ~body & (bgdist < (hd or 14))
    # vão entre corpo e placa (Cube 2LV): escuro = pé (metal), claro = fundo
    gap_metal = np.zeros(lum.shape, bool)
    for g in cfg.get("gap", []):
        gm = shape_mask(lum.shape, sc([g[:-1]])[0])
        is_bg = gm & (bgdist < 30)
        body = (body & ~gm) | (gm & ~is_bg)
        hole |= is_bg
    legs_m = region_mask(lum.shape, sc(cfg.get("legs_at", [])))
    gap_metal |= legs_m & ~hole
    body &= ~legs_m
    mreg = region_mask(lum.shape, sc(cfg["metal"]))
    if metal_max < 255:  # dentro da estrutura, o que é claro demais para ser metal é fundo
        hole |= mreg & ~body & (lum > metal_max) & ~excl
    hole |= region_mask(lum.shape, sc(cfg.get("erase", [])))  # sombra/recorte da foto
    for r in cfg.get("bg_lum", []):  # fundo não branco (ex.: teto): claro dentro da região = fundo
        hole |= shape_mask(lum.shape, sc([r[:-1]])[0]) & (lum >= r[-1])
    body &= ~hole
    force = region_mask(lum.shape, sc(cfg.get("force_metal", [])))  # ex.: reflexo branco na haste
    hole &= ~force
    body &= ~force
    body &= ~hole
    fg = (fg & ~hole) | force
    metal = (fg & ~excl & ~body & mreg & (lum <= metal_max)) | force
    metal |= fg & gap_metal
    metal &=~region_mask(lum.shape, sc(cfg.get("not_metal", [])))
    alpha = np.array(Image.fromarray((fg * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.8)))
    # sombreamento do corpo: luminância suavizada (tira a textura, mantém a luz)
    bh = max(1, int(body.sum() ** .5 / 14))
    L = np.where(body, lum, np.nan)
    mean = np.nanmean(L) if body.any() else 128
    Lf = np.where(body, lum, mean)
    shade = np.array(Image.fromarray(Lf.astype(np.uint8)).filter(ImageFilter.GaussianBlur(bh))).astype(float)
    # normaliza: 128 = luz média do corpo
    shade_n = np.clip(shade / mean * 128, 0, 255)
    os.makedirs(OUT, exist_ok=True)
    # recorta a imagem ao redor da peça (centraliza no palco), com uma margem
    fy, fx = np.where(alpha > 8)
    pad = int(max(fx.max() - fx.min(), fy.max() - fy.min()) * .04)
    cx0, cy0 = max(0, fx.min() - pad), max(0, fy.min() - pad)
    cx1, cy1 = min(rgb.shape[1], fx.max() + pad + 1), min(rgb.shape[0], fy.max() + pad + 1)
    crop = lambda a: a[cy0:cy1, cx0:cx1]
    rgb_c, alpha_c, body_c, metal_c, shade_c = crop(rgb), crop(alpha), crop(body), crop(metal), crop(shade_n)
    rgba = np.dstack([rgb_c, alpha_c])
    Image.fromarray(rgba.astype(np.uint8)).save(os.path.join(OUT, f"{key}.png"), optimize=True)
    mp = np.dstack([body_c * 255, metal_c * 255, shade_c, np.full(body_c.shape, 255)]).astype(np.uint8)
    Image.fromarray(mp, "RGBA").save(os.path.join(OUT, f"{key}-map.png"), optimize=True)
    ys, xs = np.where(body_c)
    box = [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())] if body_c.any() else [0, 0, cx1 - cx0, cy1 - cy0]
    out_w, out_h, off = int(cx1 - cx0), int(cy1 - cy0), (int(cx0), int(cy0))
    # faixa de luminância do metal (para o mapa de acabamento)
    mlum = lum[metal]
    mrange = [float(np.percentile(mlum, 3)), float(np.percentile(mlum, 97))] if metal.any() else [0, 255]
    if debug:
        from PIL import ImageDraw
        dbg = rgb.copy().astype(float)
        dbg[body] = dbg[body] * .4 + np.array([255, 0, 0]) * .6
        dbg[metal] = dbg[metal] * .4 + np.array([0, 90, 255]) * .6
        dbg[~fg] = [255, 255, 255]
        di = Image.fromarray(dbg.astype(np.uint8))
        dr = ImageDraw.Draw(di)
        step = 20 if max(im.size) / scale < 500 else 50
        for v in range(0, int(max(im.size) / scale), step):  # grade em pixels da foto ORIGINAL
            p = v * scale
            dr.line([(0, p), (8, p)], fill=(0, 150, 0)); dr.text((10, p - 5), str(v), fill=(0, 150, 0))
            dr.line([(p, im.height - 8), (p, im.height)], fill=(150, 0, 150)); dr.text((p + 1, im.height - 20), str(v), fill=(150, 0, 150))
        di.save(os.path.join(debug, f"{key}.png"))
    return {"src": f"assets/img/bases/{key}.png", "map": f"assets/img/bases/{key}-map.png",
            "w": int(out_w), "h": int(out_h), "box": box, "metalRange": mrange, "mean": float(mean), "legs": bool(cfg.get("legs")),
            "photoFinish": cfg.get("photo_finish"), "detail": cfg.get("detail"),
            "sphere": [cfg["sphere"][0] * scale - off[0], cfg["sphere"][1] * scale - off[1], cfg["sphere"][2] * scale] if cfg.get("sphere") else None}


def main():
    debug = None
    if "--debug" in sys.argv:
        debug = sys.argv[sys.argv.index("--debug") + 1]; os.makedirs(debug, exist_ok=True)
    only = [a for a in sys.argv[1:] if not a.startswith("--") and a != debug]
    data = {}
    js = os.path.join(SITE, "assets", "js", "bases.js")
    if only and os.path.exists(js):
        t = open(js, encoding="utf8").read()
        data = json.loads(t[t.index("{"):t.rstrip().rindex(";")])
    for key, cfg in BASES.items():
        if only and key not in only:
            continue
        data[key] = build(key, cfg, debug)
        print("ok", key, data[key]["w"], "x", data[key]["h"])
    for a, b in ALIAS.items():
        if b in data:
            data[a] = data[b]
    open(js, "w", encoding="utf8").write("/* Gerado por ferramentas/gerar_bases.py */\nwindow.AS_BASES = " + json.dumps(data, indent=1, default=lambda o: o.item() if hasattr(o, "item") else str(o)) + ";\n")


if __name__ == "__main__":
    main()
