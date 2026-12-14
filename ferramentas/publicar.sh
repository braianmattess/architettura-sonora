#!/bin/sh
# Monta a pasta _publico só com os arquivos do site.
# Usado pelo Cloudflare Pages (comando de build: sh ferramentas/publicar.sh) e pelo GitHub Actions.
# Ferramentas, SQL, fotos de trabalho, identidade visual e LEIA-ME nunca vão para o ar.
# Arquivo novo do site fora destas pastas precisa entrar na lista abaixo.
set -e
rm -rf _publico
mkdir _publico
cp -r index.html configurador.html admin.html 404.html _headers CNAME assets site _publico/
