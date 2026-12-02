# ARCHITETTURA SONORA — site de pré-visualização

## Estrutura
- `site/` — o site (abrir `index.html`; o configurador é `configurador.html`)
- `identidade-visual/` — PDF da marca, logos e resumo (`IDENTIDADE.md`)
- `dados/pricelist.xlsx` — price list usada; `dados/itens-removidos.txt` — o que ficou fora
- `ferramentas/gerar_catalogo.py` — lê a planilha e gera `site/assets/js/catalogo.js` e as imagens
- `ferramentas/excluir.txt` — códigos que não devem aparecer (produtos "riscados")

## Ver o site no computador
```
python -m http.server 8765 --directory site
```
e abrir http://localhost:8765

## Atualizar preços / produtos
1. Substituir `dados/pricelist.xlsx` pela nova planilha (mesma aba `PriceList-AO_2026-v.1.1`).
2. Rodar `python ferramentas/gerar_catalogo.py dados/pricelist.xlsx`.

Regras do gerador: itens com preço/célula em **vermelho** e códigos de `excluir.txt` não entram.
Preço = coluna G (consumidor, R$). Itens "POR" aparecem como "sob consulta".

## Como a pré-visualização é montada
Cada peça usa uma foto-base (render da price list) que é recolorida no navegador:
o corpo recebe a textura da cor escolhida mantendo luz e sombra da foto, e as partes metálicas
recebem o acabamento escolhido. As fotos-base e as máscaras (corpo / metal) são geradas por
`python ferramentas/gerar_bases.py` (use `--debug pasta` para ver as máscaras: vermelho = corpo, azul = metal).
Para trocar a foto-base de uma peça por uma melhor: salvar em `fotos-base/<familia>.jpg`
(mesmo enquadramento) e ajustar as regiões dessa peça em `BASES` no script, se necessário.

## Fotos reais na pré-visualização
Colocar as fotos em `fotos/` com o nome `familia__COR__OPCAO.jpg` (ver `fotos/GUIA-DE-NOMES.txt`)
e rodar o gerador. Quando a combinação escolhida bate exatamente com uma foto, o configurador
mostra a foto ("Foto real"); senão mostra a ilustração.

## Remover famílias inteiras
Em `ferramentas/excluir.txt`, uma linha `FAMILIA: chave` (ex.: `FAMILIA: icarus-wall`).

## Cotação em PDF
No configurador: adicionar peças → "Orçamento" → preencher cliente → "Gerar PDF da cotação"
→ na janela de impressão escolher **Salvar como PDF**.

## Pendências
- Nomes das cores (Concrete Pepper, Klondike Sage, Travertino Noce…) foram deduzidos das amostras — confirmar.
- Iluminação "embaixo": aguardando imagem e preço.
- Fonte Adrianna Extended: usando Archivo Expanded até ter a licença web.
- Amostras de material da planilha são pequenas; fotos em alta das texturas deixam a pré-visualização mais fiel.
