# globe.garden — github pages edition

Peta dunia 3D untuk menjelajah radio + TV dari seluruh negara, versi **statis**
(github pages): tanpa server, tanpa login, gratis.

- sumber data: [radio-browser.info](https://radio-browser.info) + [iptv-org](https://github.com/iptv-org)
- UI-nya meniru radio.garden: globe monokrom, titik hijau = aktif, merah = mati
- versi lengkap dengan proxy server + pemindai stream: globegarden (next.js standalone)

## perbedaan versi statis

| | versi server | versi github pages (ini) |
| --- | --- | --- |
| proxy stream | ya (`/api/proxy`) | tidak — stream diputar langsung |
| pemindaian otomatis | ya (`/api/probe`) | tidak — titik tv abu-abu sampai dicoba putar |
| filter stream | semua | hanya `https://` (github pages = https, http diblokir browser) |

## struktur

- `app/` — next.js app router (satu halaman)
- `components/` — `GlobeView` (react-globe.gl), `PlayerPanel` (audio/video + hls.js), `icons`
- `lib/data.js` — pipeline data radio + tv (dipakai saat build saja)
- `scripts/build-static-data.mjs` — memanggil pipeline lalu menulis `public/channels.json` + `public/geo/countries.json`
- `public/` — channels.json (prebaked), geo, tekstur globe

## develop

```bash
npm install
npm run build:data                      # segarkan data channel
NEXT_PUBLIC_BASE= npm run build          # build statis ke out/ (root domain)
npx http-server out -p 3000
```

## deploy (otomatis, opsional)

Push ke `main` tadi tidak membawa file workflow karena token yang dipakai tidak
memiliki scope `workflow`. Kalau mau auto-deploy (build + refresh data + push
`gh-pages` setiap push ke `main`), buat file `.github/workflows/deploy.yml`
lewat web GitHub (**Add file → Create new file** di repo, session browser tidak
dibatasi scope token), isi:

```yaml
name: build & deploy (github pages)
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: write
concurrency:
  group: gh-pages-deploy
  cancel-in-progress: true
jobs:
  build-and-deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci
      - run: node scripts/build-static-data.mjs
      - run: npm run build
        env:
          NEXT_PUBLIC_BASE: /globe-garden
      - name: push out/ ke branch gh-pages
        run: |
          cd out
          touch .nojekyll
          git init -b gh-pages .
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add -A
          git commit -m "deploy ${GITHUB_SHA::7}"
          git push -f "https://x-access-token:${{ secrets.GITHUB_TOKEN }}@github.com/${{ github.repository }}.git" gh-pages:gh-pages
```

## deploy (manual)

Build lokal, lalu push isi `out/` ke branch `gh-pages`:

```bash
NEXT_PUBLIC_BASE=/globe-garden npm run build
cd out && git init -b gh-pages . && git add -A && git commit -m deploy
git push -f <remote-url> gh-pages:gh-pages
```

