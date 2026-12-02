"""
Extrai as amostras de material (cartões "Concreto / Pedras / Klondike") da tabela
"AS Tabela Nov 2627" e salva em dados/amostras/<CODIGO>.jpg, já sem o sombreamento
cilíndrico da foto (para não somar com a luz da foto-base).

Uso: python ferramentas/extrair_amostras.py
Depois: python ferramentas/gerar_catalogo.py dados/pricelist.xlsx
"""
import os, sys
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "dados", "tabela-img")
OUT = os.path.join(ROOT, "dados", "amostras")

# faixa de cartões (imagem, máscara) -> códigos na ordem da esquerda para a direita
STRIPS = [
    ("p11-6", "p11-7", ["CNW", "CN", "CNP", "CNR"]),            # Concreto: Branco, Cinza, Cinza Escuro, Vermelho
    ("p11-4", "p11-5", ["ST03", "ST04", "ST01", "ST02"]),       # Pedras: Flor de Pêssego, Marquina, Trav. Clássico, Trav. Nozes
    ("p11-0", "p11-1", ["KLSY", "KLSG", "KLDG", "KLCR"]),       # Klondike: Amarelo, Verde, Cinza Escuro, Corten
    ("p11-2", "p11-3", ["KLGL", "KLSL", "KLBR"]),               # Klondike: Ouro, Prata, Bronze
]


def runs(mask1d, min_len):
    out, start = [], None
    for i, v in enumerate(list(mask1d) + [False]):
        if v and start is None: start = i
        if not v and start is not None:
            if i - start >= min_len: out.append((start, i))
            start = None
    return out


def flatten(a):
    """remove o degradê horizontal (luz do cilindro) mantendo a textura"""
    lum = a @ [.299, .587, .114]
    col = lum.mean(axis=0)
    col = np.array(Image.fromarray(col.astype(np.float32)[None, :]).filter(ImageFilter.BoxBlur(max(3, a.shape[1] // 10))))[0] \
        if False else np.convolve(col, np.ones(max(3, a.shape[1] // 6)) / max(3, a.shape[1] // 6), mode="same")
    edge = max(3, a.shape[1] // 12)  # bordas da convolução
    col[:edge] = col[edge]; col[-edge:] = col[-edge - 1]
    gain = (lum.mean() / np.maximum(col, 1))[None, :, None]
    return np.clip(a * gain, 0, 255)


def main():
    os.makedirs(OUT, exist_ok=True)
    for img, mask, codes in STRIPS:
        a = np.array(Image.open(os.path.join(SRC, img + ".jpg")).convert("RGB")).astype(float)
        m = np.array(Image.open(os.path.join(SRC, mask + ".jpg")).convert("L")) > 128
        cards = runs(m.mean(axis=0) > .3, a.shape[1] // 10)
        if len(cards) != len(codes):
            print("aviso:", img, "cartões encontrados", len(cards), "esperados", len(codes))
        for (x0, x1), code in zip(cards, codes):
            card = a[:, x0:x1]
            rows = m[:, x0:x1].mean(axis=1) > .5
            y0 = int(np.argmax(rows))
            # a área da textura termina onde começa o fundo claro e uniforme do texto
            lum = card @ [.299, .587, .114]
            rowstd = card[:, int((x1 - x0) * .15):int((x1 - x0) * .85)].std(axis=(1, 2))
            light = (lum[:, (x1 - x0) // 2] > 228) & (rowstd < 4)
            y1 = y0 + 10
            while y1 < card.shape[0] and not light[y1]:
                y1 += 1
            pad_x, pad_y = int((x1 - x0) * .08), int((y1 - y0) * .06)
            sw = card[y0 + pad_y:y1 - pad_y, pad_x:(x1 - x0) - pad_x]
            sw = flatten(sw)
            Image.fromarray(sw.astype(np.uint8)).save(os.path.join(OUT, f"{code}.jpg"), quality=92)
            print(code, sw.shape[1], "x", sw.shape[0])


if __name__ == "__main__":
    main()
