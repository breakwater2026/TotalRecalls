# TotalRecalls — Own Every AI Conversation  
Official marketing site | Astro + React + Tailwind

TotalRecalls is a small Windows app that saves your ChatGPT, Claude, Perplexity, Gemini, and Grok conversations into a private folder on your computer — readable Markdown + JSON you keep forever.

---

## 🚀 Tech Stack

| Layer | Technology |
|-------|------------|
| Site Generator | **Astro 5** |
| Components | **Astro** (`.astro`) + **React islands** |
| Styling | **TailwindCSS** (`src/styles/variables.css`, `src/styles/main.css`) |
| Build | `npm run build` → static `site/dist/` |
| Deploy | **Cloudflare Pages** (`site/dist`; worker via `wrangler`) |
| CI | **GitHub Actions** (`.github/workflows/ci.yml`) |

---

## 📁 Project Structure

```
TotalRecalls/
├── Dockerfile
├── cloudbuild.yaml
├── cloudbuild.deploy.yaml
├── .dockerignore
├── site/
│   ├── astro.config.mjs          # output: 'static', trailingSlash: 'always'
│   ├── package.json
│   ├── tsconfig.json
│   ├── public/
│   │   ├── favicon.svg
│   │   ├── robots.txt
│   │   ├── sitemap.xml
│   │   ├── js/config.js          # LemonSqueezy checkout URL, pricing
│   │   ├── img/library.png
│   │   └── img/markdown.png
│   └── src/
│       ├── layouts/
│       │   └── BaseLayout.astro
│       ├── styles/
│       │   ├── variables.css
│       │   └── main.css
│       └── pages/
│           ├── index.astro         # Homepage
│           ├── buy.astro           # Checkout redirect
│           ├── download.astro
│           ├── pricing.astro
│           ├── faq.astro
│           ├── how-it-works.astro
│           ├── support.astro
│           ├── privacy.astro
│           ├── terms.astro
│           ├── thanks.astro
│           ├── release-notes.astro
│           ├── roadmap.astro
│           ├── feature-requests.astro
│           ├── help.astro
│           ├── press.astro
│           ├── why-this-matters.astro
│           ├── 404.astro
│           ├── guides/             # 9 guide pages
│           ├── compare/            # 8 compare pages
│           └── previews/           # 6 preview pages
└── docs/
    ├── TR-UserGuides/          # md + pdf + docx per guide
    ├── PAYWALL-HARDENING.md    # entitlement model
    └── archive/                # handoffs, plans, retired deploy stack
```

---

## 🔌 Deployment

**Live target: Cloudflare Pages** for `totalrecalls.app` (config in `wrangler.toml`:
`[assets] directory = "site/dist"`).

```bash
cd site
npm ci
npm run build          # astro build + gen-sitemap.mjs -> site/dist
npx wrangler pages deploy site/dist
```

Git-connected deploys build with root directory `site/`, output `site/dist`.

The licence worker (`paddle-fulfillment-worker/`) deploys separately:

```bash
npx wrangler deploy --config paddle-fulfillment-worker/wrangler.toml
```

### Legacy: Cloud Run

The site used to ship as a container to Cloud Run (`totalrecalls-web`,
`us-central1`, HTTP/2 off). That path is retired — the Dockerfile, both
`cloudbuild*.yaml` files, `site/serve.py` and `deploy/` all live in
`_archive/legacy-cloudrun-2026-11-29/` for reference. Do not resurrect them
without checking that the Cloud Run service is still expected to exist; Pages
serves production today.

---

## 🏗️ Local Development

```bash
cd site
npm ci
npm run dev     # http://localhost:3000
npm run build   # output to site/dist/
```

## 🖥️ Desktop builds

Build the PyInstaller desktop app on the target operating system (no cross
compiler or extra runtime dependency is bundled):

```text
Windows: .venv\Scripts\python.exe tools\build_exe.py --edition free
macOS:   .venv/bin/python tools/build_exe.py --edition free
Linux:   .venv/bin/python tools/build_exe.py --edition free
```

See [`docs/PLATFORM_SUPPORT.md`](docs/PLATFORM_SUPPORT.md) for local state
locations, secure-storage fallbacks, and native folder/process commands.

---

## 🎨 Design System

Design tokens are defined in `src/styles/variables.css`:

- `--color-bg`: charcoal background
- `--color-accent`: electric blue
- `--color-text`: primary text
- `--font-sans`: Inter (400/500/600/700)
- `--font-mono`: IBM Plex Mono

---

## 🔑 Configuration

`public/js/config.js` contains product configuration:

- `lemonCheckoutUrl` — LemonSqueezy checkout URL
- `price` — $24 launch price
- `priceNormal` — $49 normal price

---

## 📜 License

MIT License  
© TotalRecalls
