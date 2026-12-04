"""
Gera o catálogo do site a partir da price list (aba PriceList-AO_2026-v.1.1).

Uso (a partir da pasta ARCHITETTURA SONORA):
    python ferramentas/gerar_catalogo.py dados/pricelist.xlsx

Regras:
- Itens com preço ou célula marcados em VERMELHO não entram no site.
- Códigos listados em ferramentas/excluir.txt (um por linha) também não entram
  (use para os produtos "riscados").
- Preço usado: coluna G (preço consumidor em R$, valor já calculado na planilha).
"""
import sys, os, re, io, json, zipfile, shutil
from xml.etree import ElementTree as ET
import openpyxl
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = ROOT                                  # o site fica na raiz do projeto
IMG = os.path.join(SITE, "assets", "img")
SHEET = "PriceList-AO_2026-v.1.1"
TABELA = "AS BR PriceList 2026-08-20 · Consumidor"  # nome que aparece na cotação em PDF

# ---------------------------------------------------------------- famílias
# (linha do título, chave, nome, formato, categoria, herda opções de, só em pares, texto)
FAMILIES = [
    (2, "icarus", "Icarus", "icarus", "Icarus", None, False,
     "Uma coluna sonora de proporções arquitetônicas. Corpo em material natural, estrutura em aço inox 316L."),
    (88, "icarus-sub", "Icarus Sub", "sub", "Icarus", None, False,
     "O subwoofer da família Icarus: base sólida que sustenta o grave com discrição."),
    (152, "icarus-wall", "Icarus Wall", "wall", "Icarus", None, True,
     "Parede como palco. Articulação esférica ou orbital para orientar o som com precisão."),
    (250, "icarus-multiwall", "Icarus Multiwall", "multiwall", "Icarus", None, False,
     "Dois emissores sobre uma mesma placa de parede, para composições mais amplas."),
    (322, "icarus-multiceiling", "Icarus Multiceiling", "multiceiling", "Icarus", None, False,
     "Suspensa do teto, a composição Icarus libera o piso e desenha o espaço."),
    (400, "icarus-multistand", "Icarus Multistand", "multistand", "Icarus", None, False,
     "Haste vertical e base maciça: escultura de piso com dois emissores ajustáveis."),
    (479, "daedalus", "Daedalus", "daedalus", "Daedalus", None, True,
     "Compacto e articulado, de parede. Precisão técnica em forma essencial."),
    (554, "small-cylinder", "Small Cylinder 400", "cylinder-s", "Cylinders", None, True,
     "O menor dos cilindros: concreto puro, base em alumínio preto, vendido em pares."),
    (610, "medium-cylinder", "Medium Cylinder 450", "cylinder-m", "Cylinders", None, False,
     "Cilindro de 450 mm sobre base vazada com deflector cônico: som em 360°."),
    (688, "tall-cylinder", "Tall Cylinder 550", "cylinder-t", "Cylinders", None, False,
     "A versão alta do cilindro, para presença vertical e projeção em 360°."),
    (768, "big-cylinder", "Big Cylinder 680", "cylinder-b", "Cylinders", None, False,
     "O maior dos cilindros: corpo e deflector no mesmo material, presença monumental."),
    (837, "sphere-360", "Sphere 360", "sphere", "Spheres", None, False,
     "Uma esfera maciça sobre tripé: som omnidirecional e escultura pura."),
    (918, "spherina-pluma", "Spherina Air Pluma", "spherina-hang", "Spherinas", None, False,
     "Leve como o nome: Spherina suspensa em resina, ideal para áreas de convívio."),
    (988, "spherina-air", "Spherina Air", "spherina-hang", "Spherinas", None, False,
     "Suspensa por cabo de aço, a Spherina flutua sobre o ambiente e espalha o som de cima."),
    (1064, "spherina-midair", "Spherina MidAir", "spherina-mid", "Spherinas", None, False,
     "Spherina sobre estrutura metálica alta: o som à altura do ouvido."),
    (1115, "spherina-floor", "Spherina Floor", "spherina-floor", "Spherinas", None, False,
     "A Spherina pousada no chão, sobre pés em alumínio, para jardins e terraços."),
    (1180, "cubino", "Cubino 300", "cube-s", "Cubes", None, False,
     "O cubo compacto: geometria rigorosa em concreto sobre pés delgados."),
    (1251, "cube-400", "Cube 400-TEN", "cube", "Cubes", None, False,
     "Volume puro de 400 mm sobre base e deflector em aço inox."),
    (1228, "cube-400-ipogeo", "Cube 400-TEN Ipogeo", "cube", "Cubes", "cube-400", False,
     "Edição Ipogeo: mármores italianos raros (Grigio Carnico, Breccia Imperiale) talhados em bloco."),
    (1320, "cube-400-2lv", "Cube 400-2LV Sub", "cube", "Cubes", "cube-400", False,
     "O Cube 400 em versão subwoofer de dois níveis."),
    (1344, "cube-2lv", "Cube 2LV Sub", "cube-legs", "Cubes", None, False,
     "Subwoofer cúbico sobre pés, em concreto, Klondike ou pedra."),
    (1409, "table-tall-cylinder", "Tall Cylinder Table", "table-cyl", "3-Point Table Line", "tall-cylinder", False,
     "O Tall Cylinder coroado por um tampo de vidro fumê: mesa e som em um só objeto."),
    (1438, "table-big-cylinder", "Big Cylinder Table", "table-bigcyl", "3-Point Table Line", "big-cylinder", False,
     "Mesa sobre o Big Cylinder, com tampo em vidro temperado fumê."),
    (1468, "table-cubino", "Cubino Table", "table-cube-s", "3-Point Table Line", "cubino", False,
     "O Cubino transformado em mesa lateral, com tampo de vidro fumê."),
    (1497, "table-cube-400", "Cube 400-TEN Table", "table-cube", "3-Point Table Line", "cube-400", False,
     "Mesa de centro sobre o Cube 400-TEN."),
    (1527, "table-cube-400-2lv", "Cube 400-2LV Sub Table", "table-cube", "3-Point Table Line", "cube-400", False,
     "Mesa sobre o Cube 400-2LV Sub: grave profundo sob o tampo."),
    (1557, "table-cube-2lv", "Cube 2LV Table", "table-cube-legs", "3-Point Table Line", "cube-2lv", False,
     "Mesa sobre o Cube 2LV Sub."),
]
END_ROW = 1586  # começo dos sample kits

# ---------------------------------------------------------------- cores
COLORS = {
    # nomes oficiais conforme "AS Tabela Nov 2627"
    # Concreto
    "CN": "Cinza Concreto", "CNP": "Concreto Cinza Escuro", "CNW": "Concreto Branco", "CNR": "Concreto Vermelho",
    # Klondike
    "KLSY": "Amarelo Brilhante", "KLSG": "Verde Brilhante", "KLDG": "Cinza Escuro Brilhante", "KLCR": "Efeito Corten",
    "KLGL": "Ouro", "KLSL": "Prata", "KLBR": "Bronze",
    # Pedras
    "ST01": "Travertino Clássico", "ST02": "Travertino de Nozes", "ST03": "Flor de Pêssego",
    "ST04": "Pedra Marquina", "ST05": "Pedra ST05",
    "PM": "Premium Stone (à escolha)",
    "TC": "Terracotta", "LAC": "Laccato (cor à escolha)", "ALBLA": "Alumínio preto",
    "IPOGREY": "Grigio Carnico", "IPORED": "Rosso Cardinale", "IPOGREEN": "Breccia Imperiale",
}
COLOR_NOTES = {k: "Apenas para áreas cobertas (internas ou externas)" for k in ("KLSY", "KLSG", "KLDG", "KLGL", "KLSL", "KLBR")}
COLOR_NOTES.update({"KLCR": "Também para uso exterior", "ST01": "Poroso / plasterado", "ST02": "Poroso / plasterado",
                    "ST03": "Mármore branco", "ST04": "Mármore preto",
                    "CN": "Poroso", "CNP": "Poroso", "CNW": "Poroso", "CNR": "Poroso"})
# swatch: (linha da planilha onde ficam as amostras, ordem igual aos códigos)
SWATCH_ROWS = {"concrete": (91, 92, ["CN", "CNP", "CNW", "CNR"]),
               "klondike": (93, 96, ["KLSY", "KLSG", "KLDG", "KLCR", "KLGL", "KLSL", "KLBR"]),
               "stones": (97, 99, ["ST01", "ST02", "ST03", "ST04", "ST05"])}
FALLBACK_HEX = {"PM": "#8a7d6d", "TC": "#b4613f", "LAC": "#c9c3ba", "ALBLA": "#1d1d1d",
                "IPOGREY": "#7d7f80", "IPORED": "#7a2a2a", "IPOGREEN": "#2f4a3a"}

LINE_NAMES = {"concrete": "Concrete", "klondike": "Klondike", "stones": "Basic Stones", "premium": "Premium Stones",
              "aluminum": "Alumínio", "terracotta": "Terracotta", "lacquer": "Laccato", "ipogeo": "Ipogeo"}

GROUPS = {"MAIN FUNCTIONAL OPTIONS": "functional", "BODY OPTIONS": "body", "METAL PARTS OPTIONS": "metal",
          "ACCESSORIES": "accessories", "LEGS OPTIONS": "legs", "BASE OPTIONS": "base", "COVER OPTIONS": "cover",
          "GLASS TABLE OPTIONS": "glass"}


def fill_rgb(c):
    f = c.fill.fgColor
    if c.fill.fill_type and f is not None and f.type == "rgb":
        return str(f.rgb).upper()
    return None


def is_red(*cells):
    for c in cells:
        if fill_rgb(c) in ("FFFF0000", "FFC00000"):
            return True
        col = c.font.color
        if col is not None and col.type == "rgb" and str(col.rgb).upper() in ("FFFF0000", "FFC00000"):
            return True
    return False


def line_of(desc, codes):
    d = desc.lower()
    if any(re.sub(r"-B$", "", c).endswith("PM") for c in codes): return "premium"
    if "ipogeo" in d: return "ipogeo"
    if "terracotta" in d: return "terracotta"
    if "lacquer" in d: return "lacquer"
    if "klondike" in d: return "klondike"
    if "basic stone" in d: return "stones"
    if "premium" in d: return "premium"
    if "aluminum bodies" in d or any(c.endswith("ALBLA") for c in codes): return "aluminum"
    return "concrete"


def color_of(code):
    code = re.sub(r"-B$", "", code)
    for k in sorted(COLORS, key=len, reverse=True):
        if code.endswith(k):
            return k
    return None


def version_of(fam_key, desc, pairs_only=False):
    d = desc.upper()
    if fam_key == "icarus-wall":
        return "Spherical (20°)" if "SPHERICAL" in d else "Orbital (45°)"
    if "8-SMALL" in d or "8 SMALL" in d: return "Bundle 8 + amplificador"
    if "4-SMALL" in d or "4 SMALL" in d: return "Bundle 4 + amplificador"
    if "PAIR" in d or pairs_only: return "Par (pair-pack)"
    return "Unidade"


def units_of(version):
    return {"Par (pair-pack)": 2, "Bundle 4 + amplificador": 4, "Bundle 8 + amplificador": 8}.get(version, 1)


def finish_of(code, desc):
    c, d = code.upper(), desc.upper()
    if "RAL" in c: return "ral"
    if c.endswith("BLK"): return "black"
    if "SAT" in c or "INX" in c: return "satin"
    if "POL" in c: return "polished"
    if "BRS" in c: return "brass"
    return None


# fotos do catálogo "The Sound Overview #2" (dados/produtos.pdf): (recorte, ambiente)
CATALOG_PHOTOS = {k: (f"assets/img/catalogo/{v}.jpg", f"assets/img/catalogo/{v}-amb.jpg") for k, v in {
    "icarus": "icarus", "icarus-sub": "icarus-sub", "icarus-multiwall": "icarus-multiwall",
    "icarus-multiceiling": "icarus-multiceiling", "icarus-multistand": "icarus-multistand", "daedalus": "daedalus",
    "small-cylinder": "small-cylinder", "medium-cylinder": "medium-tall-cylinder", "tall-cylinder": "medium-tall-cylinder",
    "big-cylinder": "big-cylinder", "table-tall-cylinder": "table", "table-big-cylinder": "table",
    "table-cubino": "table", "table-cube-400": "table", "table-cube-400-2lv": "table", "table-cube-2lv": "table",
    "cubino": "cubino", "cube-400": "cube-400", "cube-400-2lv": "cube-400", "cube-400-ipogeo": "cube-400",
    "cube-2lv": "cube-2lv", "sphere-360": "sphere-360", "spherina-air": "spherina", "spherina-pluma": "spherina",
}.items()}


def scan_photos():
    """Fotos reais em ARCHITETTURA SONORA/fotos/, nome: familia__COR__OPCAO.jpg
    ex.: medium-cylinder__KLCR.jpg, medium-cylinder__KLCR__CYBS-BRS.jpg"""
    src = os.path.join(ROOT, "fotos")
    dst = os.path.join(IMG, "fotos")
    res = {}
    if not os.path.isdir(src):
        return res
    os.makedirs(dst, exist_ok=True)
    for fn in sorted(os.listdir(src)):
        base, ext = os.path.splitext(fn)
        if ext.lower() not in (".jpg", ".jpeg", ".png", ".webp"):
            continue
        parts = [p.strip() for p in base.split("__") if p.strip()]
        key, tokens = parts[0].lower(), [t.upper() for t in parts[1:]]
        im = Image.open(os.path.join(src, fn))
        if im.mode in ("RGBA", "LA", "P"):
            im = im.convert("RGBA"); bg = Image.new("RGB", im.size, (255, 255, 255)); bg.paste(im, mask=im.split()[3]); im = bg
        im = im.convert("RGB")
        # corta a margem branca em volta da peça (enquadramento igual em todas as fotos)
        import numpy as _np
        a = _np.asarray(im).astype(int); fgm = (a.min(axis=2) < 238)
        ys, xs = _np.where(fgm)
        if len(xs):
            pad = int(max(xs.max() - xs.min(), ys.max() - ys.min()) * .04)
            im = im.crop((max(0, xs.min() - pad), max(0, ys.min() - pad), min(im.width, xs.max() + pad), min(im.height, ys.max() + pad)))
        im.thumbnail((1600, 1600))
        out = re.sub(r"[^a-z0-9_\-]+", "-", base.lower()) + ".jpg"
        im.save(os.path.join(dst, out), quality=88)
        res.setdefault(key, []).append({"tokens": tokens, "src": f"assets/img/fotos/{out}"})
    return res


VISUAL_GROUPS = {"body": "corpo", "metal": "metais", "base": "base", "legs": "pés", "cover": "tampas", "glass": "tampo"}


def write_photo_guide(fams):
    by = {f["key"]: f for f in fams}
    L = ["GUIA DE NOMES DAS FOTOS — pasta fotos/",
         "",
         "Nome do arquivo:  familia__COR.jpg   ou   familia__COR__OPCAO.jpg   (separador = dois sublinhados)",
         "A foto aparece no configurador quando a combinação escolhida é EXATAMENTE a do nome:",
         "  medium-cylinder__KLCR.jpg            -> Klondike Corten, todos os acabamentos no padrão",
         "  medium-cylinder__KLCR__CYBS-BRS.jpg  -> Klondike Corten + base em latão",
         "Fundo branco ou cinza-claro, peça inteira, vista frontal 3/4. Depois de colocar as fotos, rode:",
         "  python ferramentas/gerar_catalogo.py dados/pricelist.xlsx",
         ""]
    for f in fams:
        L.append(f"== {f['key']}   ({f['name']})")
        cores = []
        for v in f["variants"]:
            for c in v["colors"]:
                if c["color"] and c["color"] not in cores:
                    cores.append(c["color"])
        L.append("   cores:  " + "  ".join(f"{c} ({COLORS.get(c, '')})" for c in cores))
        opts = f["options"] + (by[f["inherit"]]["options"] if f.get("inherit") in by else [])
        seen = set()
        for g, label in VISUAL_GROUPS.items():
            cs = [o["code"] for o in opts if o["group"] == g and (g != "base" or o["finish"]) and not (o["code"] in seen or seen.add(o["code"]))]
            if cs:
                L.append(f"   {label}:  " + "  ".join(cs))
        L.append("")
    os.makedirs(os.path.join(ROOT, "fotos"), exist_ok=True)
    open(os.path.join(ROOT, "fotos", "GUIA-DE-NOMES.txt"), "w", encoding="utf8").write("\n".join(L))


def clean(s):
    s = re.sub(r"[ \t]+", " ", str(s))
    s = re.sub(r"\s*\n\s*", "\n", s).strip()
    return s


def main(xlsx):
    wb = openpyxl.load_workbook(xlsx)
    ws = wb[SHEET]
    wv = openpyxl.load_workbook(xlsx, data_only=True)[SHEET]
    excl_path = os.path.join(ROOT, "ferramentas", "excluir.txt")
    exclude = set()
    if os.path.exists(excl_path):
        exclude = {l.strip().upper() for l in open(excl_path, encoding="utf8") if l.strip() and not l.startswith("#")}
    excl_fams = {e.split(":", 1)[1].strip().lower() for e in exclude if e.startswith("FAMILIA:")}
    real_photos = scan_photos()

    drawing = load_drawing(xlsx)
    for sub in ("swatches", "produtos", "ambientes"):
        os.makedirs(os.path.join(IMG, sub), exist_ok=True)
    zf = zipfile.ZipFile(xlsx)

    # --- swatches
    swatches = {}
    for line, (r0, r1, codes) in SWATCH_ROWS.items():
        pics = sorted([p for p in drawing if r0 <= p["row"] <= r1 and p["col"] == 0],
                      key=lambda p: (p["row"], p["rowOff"]))
        for code, p in zip(codes, pics):
            fn = f"{code.lower()}.jpg"
            hi = os.path.join(ROOT, "dados", "amostras", f"{code}.jpg")  # amostra em alta (extrair_amostras.py)
            if os.path.exists(hi):
                im = Image.open(hi).convert("RGB"); im.thumbnail((800, 800))
                im.save(os.path.join(IMG, "swatches", fn), quality=90)
                c = im.resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))
                swatches[code] = {"img": f"assets/img/swatches/{fn}", "hex": "#%02x%02x%02x" % c}
                continue
            save_img(zf, p["media"], os.path.join(IMG, "swatches", fn), maxside=400, crop=.14)
            swatches[code] = {"img": f"assets/img/swatches/{fn}", "hex": avg_hex(zf, p["media"])}
    for code in ("IPOGREY", "IPORED", "IPOGREEN"):  # amostras Ipogeo (site da AS)
        hi = os.path.join(ROOT, "dados", "amostras", f"{code}.jpg")
        if os.path.exists(hi):
            fn = f"{code.lower()}.jpg"
            im = Image.open(hi).convert("RGB"); im.thumbnail((900, 900))
            im.save(os.path.join(IMG, "swatches", fn), quality=90)
            c = im.resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))
            swatches[code] = {"img": f"assets/img/swatches/{fn}", "hex": "#%02x%02x%02x" % c}
    colors = {}
    for k, name in COLORS.items():
        sw = swatches.get(k, {})
        colors[k] = {"name": name, "img": sw.get("img"), "hex": sw.get("hex") or FALLBACK_HEX.get(k, "#999"),
                     "note": COLOR_NOTES.get(k)}

    # --- famílias
    rows_sorted = sorted(FAMILIES, key=lambda f: f[0])
    bounds = {f[0]: (rows_sorted[i + 1][0] if i + 1 < len(rows_sorted) else END_ROW) for i, f in enumerate(rows_sorted)}
    out, removed = [], []
    for (r0, key, name, shape, cat, inherit, pairs_only, blurb) in FAMILIES:
        r1 = bounds[r0]
        fam = {"key": key, "name": name, "shape": shape, "category": cat, "inherit": inherit,
               "pairsOnly": pairs_only, "blurb": blurb, "variants": [], "options": [],
               "optionsPerPair": False, "photos": [], "hero": None}
        group = "main"
        for r in range(r0 + 1, r1):
            a = ws.cell(r, 1).value
            a_s = clean(a) if a is not None else ""
            up = a_s.upper()
            if up in GROUPS:
                group = GROUPS[up]; continue
            if up.startswith(("PAIR-PACK SOLUTION", "4 UNITS", "8 UNITS", "ORBITAL JOINT", "SPHERICAL JOINT")):
                group = "main"; continue
            g = ws.cell(r, 7).value
            if isinstance(g, str) and "REUPX" in g.upper().replace(" ", "") and group != "main":
                fam["optionsPerPair"] = True
            f, c = ws.cell(r, 6).value, ws.cell(r, 3).value
            if c is None or f is None or not a_s or up == "REF CODE":
                continue
            if isinstance(f, str) and f.upper() != "POR":
                continue
            codes = [x.strip() for x in re.split(r"[\n]", a_s) if x.strip() and x.strip() != "/"]
            codes = [x for x in codes if re.match(r"^[A-Z0-9][A-Z0-9_\-]+$", x)]
            if not codes:
                continue
            desc = clean(c)
            gv = wv.cell(r, 7).value
            price = round(gv) if isinstance(gv, (int, float)) else None
            red = is_red(ws.cell(r, 1), ws.cell(r, 6), ws.cell(r, 7))
            if red or ws.row_dimensions[r].hidden:
                removed.append(f"{name}: {codes[0]} ({desc.splitlines()[0]}) — {'vermelho' if red else 'linha oculta'}")
                continue
            codes_kept = [x for x in codes if x.upper() not in exclude]
            if not codes_kept:
                removed.append(f"{name}: {codes[0]} — excluir.txt"); continue
            if group == "main":
                line = line_of(desc, codes_kept)
                version = version_of(key, desc, pairs_only)
                photo = product_photo(zf, drawing, r, key)
                cols = [{"code": code, "color": color_of(code), "photo": photo} for code in codes_kept]
                same = [v for v in fam["variants"] if v["line"] == line and v["version"] == version
                        and v["price"] == price]
                if same:  # ex.: Ipogeo — uma linha por cor, mesmo preço
                    same[0]["colors"] += cols
                    continue
                fam["variants"].append({"row": r, "line": line, "version": version, "units": units_of(version),
                                        "price": price, "colors": cols, "desc": desc, "photo": photo})
            else:
                fam["options"].append({"row": r, "group": group, "code": codes_kept[0], "desc": desc,
                                       "price": price, "finish": finish_of(codes_kept[0], desc),
                                       "notePt": clean(ws.cell(r, 8).value) if ws.cell(r, 8).value else None,
                                       "indoorOnly": "ONLY INDOOR" in desc.upper()})
        fam["hero"] = hero_photo(zf, drawing, r0, key)
        cat = CATALOG_PHOTOS.get(key)
        if cat and os.path.exists(os.path.join(SITE, cat[0])):
            fam["catalogPhoto"] = cat[0]
            if cat[1] and os.path.exists(os.path.join(SITE, cat[1])):
                fam["hero"] = cat[1]
        fam["photos"] = real_photos.get(key, [])
        if key in excl_fams:
            removed.append(f"{name}: família inteira — excluir.txt")
            continue
        out.append(fam)

    data = {"generated": __import__("datetime").date.today().isoformat(),
            "source": TABELA, "colors": colors, "lines": LINE_NAMES, "families": out}
    js = "/* Gerado por ferramentas/gerar_catalogo.py — não editar à mão */\nwindow.AS_CATALOG = " + \
         json.dumps(data, ensure_ascii=False, indent=1) + ";\n"
    os.makedirs(os.path.join(SITE, "assets", "js"), exist_ok=True)
    open(os.path.join(SITE, "assets", "js", "catalogo.js"), "w", encoding="utf8").write(js)
    open(os.path.join(ROOT, "dados", "itens-removidos.txt"), "w", encoding="utf8").write("\n".join(removed) + "\n")
    write_photo_guide(out)
    # força o navegador a baixar os arquivos novos (evita cache antigo)
    ver = __import__("datetime").datetime.now().strftime("%Y%m%d%H%M")
    for page in ("index.html", "configurador.html", "admin.html"):
        pth = os.path.join(SITE, page)
        if os.path.exists(pth):
            t = open(pth, encoding="utf8").read()
            t = re.sub(r'(assets/(?:js|css)/[a-z0-9]+\.(?:js|css))(\?v=[^"]*)?"', rf'\1?v={ver}"', t)
            open(pth, "w", encoding="utf8").write(t)
    print(f"{len(out)} famílias, {sum(len(f['variants']) for f in out)} versões, "
          f"{sum(len(f['options']) for f in out)} opcionais. Removidos: {len(removed)}")
    for r in removed:
        print("  -", r)


# ---------------------------------------------------------------- imagens
NS = {"xdr": "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing",
      "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}


def load_drawing(xlsx):
    z = zipfile.ZipFile(xlsx)
    # descobre o drawing da aba de preços
    wbx = ET.fromstring(z.read("xl/workbook.xml"))
    wrels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    sheet_file = None
    for s in wbx.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}sheet"):
        if s.get("name") == SHEET:
            sheet_file = "xl/" + wrels[s.get("{%s}id" % NS["r"])].lstrip("/").replace("xl/", "")
    srels = ET.fromstring(z.read(sheet_file.replace("worksheets/", "worksheets/_rels/") + ".rels"))
    dfile = [r.get("Target") for r in srels if r.get("Type").endswith("/drawing")][0]
    dfile = "xl/drawings/" + dfile.split("/")[-1]
    drels = ET.fromstring(z.read(dfile.replace("drawings/", "drawings/_rels/") + ".rels"))
    rmap = {r.get("Id"): "xl/media/" + r.get("Target").split("/")[-1] for r in drels}
    pics = []
    for anc in ET.fromstring(z.read(dfile)):
        fr = anc.find("xdr:from", NS)
        pic = anc.find("xdr:pic", NS)
        if fr is None or pic is None:
            continue
        blip = pic.find(".//a:blip", NS)
        if blip is None:
            continue
        pics.append({"row": int(fr.find("xdr:row", NS).text) + 1, "col": int(fr.find("xdr:col", NS).text),
                     "rowOff": int(fr.find("xdr:rowOff", NS).text),
                     "media": rmap.get(blip.get("{%s}embed" % NS["r"]))})
    return pics


def save_img(zf, media, dest, maxside=900, crop=0):
    im = Image.open(io.BytesIO(zf.read(media)))
    if crop:  # remove a moldura das amostras
        w, h = im.size
        im = im.crop((int(w * crop), int(h * crop), int(w * (1 - crop)), int(h * (1 - crop))))
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, (255, 255, 255)); bg.paste(im, mask=im.split()[3]); im = bg
    else:
        im = im.convert("RGB")
    im.thumbnail((maxside, maxside))
    im.save(dest, quality=88)


def avg_hex(zf, media):
    im = Image.open(io.BytesIO(zf.read(media))).convert("RGB")
    w, h = im.size
    im = im.crop((int(w * .2), int(h * .2), int(w * .8), int(h * .8))).resize((1, 1), Image.Resampling.BOX)
    return "#%02x%02x%02x" % im.getpixel((0, 0))


def product_photo(zf, drawing, row, key):
    cand = [p for p in drawing if p["col"] == 1 and row <= p["row"] <= row + 1]
    for p in cand:
        im = Image.open(io.BytesIO(zf.read(p["media"])))
        if max(im.size) >= 180:
            fn = f"{key}-{row}.jpg"
            save_img(zf, p["media"], os.path.join(IMG, "produtos", fn))
            return f"assets/img/produtos/{fn}"
    return None


def hero_photo(zf, drawing, title_row, key):
    cand = [p for p in drawing if title_row - 3 <= p["row"] <= title_row + 2 and p["col"] >= 2
            and p["media"].lower().endswith((".jpeg", ".jpg"))]
    best, area = None, 0
    for p in cand:
        im = Image.open(io.BytesIO(zf.read(p["media"])))
        a = im.size[0] * im.size[1]
        if a > area and min(im.size) >= 400:
            best, area = p, a
    if not best:
        return None
    fn = f"{key}.jpg"
    save_img(zf, best["media"], os.path.join(IMG, "ambientes", fn), maxside=1600)
    return f"assets/img/ambientes/{fn}"


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "dados", "pricelist.xlsx"))
