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

## deploy (otomatis)

`.github/workflows/deploy.yml` berjalan pada setiap push ke `main`:
install → refresh data → `NEXT_PUBLIC_BASE=/globe-garden npm run build` →
push `out/` ke branch `gh-pages`. GitHub Pages melayani dari branch itu.

Manual: build lokal, lalu push isi `out/` ke branch `gh-pages`.

```bash
NEXT_PUBLIC_BASE=/globe-garden npm run build
cd out && git init -b gh-pages . && git add -A && git commit -m deploy
git push -f <remote-url> gh-pages:gh-pages
```
