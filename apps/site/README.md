# @lelap/site

The landing page for lelap.app: Astro with static output, deployed to Cloudflare Pages.

## Develop

From the repository root:

```bash
pnpm dev:site
```

| Command                             | What it does                    |
| ----------------------------------- | ------------------------------- |
| `pnpm --filter @lelap/site dev`     | Dev server on localhost:4321    |
| `pnpm --filter @lelap/site build`   | Static build into `dist/`       |
| `pnpm --filter @lelap/site preview` | Serve the build locally         |
| `pnpm --filter @lelap/site check`   | Type-check `.astro` and `.ts`   |
| `pnpm --filter @lelap/site test`    | Unit tests, Malay catalog       |
| `pnpm --filter @lelap/site icons`   | Regenerate the home screen icon |

`icons` renders `public/apple-touch-icon.png`, the icon for a bookmark on a home screen, with sharp.
The site has no web app manifest on purpose: it's an information site, so browsers don't offer to
install it. The installable app is the web app (`apps/app`).

## Languages

The home page is in English at `/` and in Bahasa Melayu at `/ms/`, both from
`src/components/Home.astro`. Malay text lives in `src/i18n/ms.ts`, keyed by the English;
`pnpm --filter @lelap/site test` checks it. The docs and legal pages are English only.

## Configuration

Build-time environment variables, all optional:

| Variable                | Default                              | What                                                         |
| ----------------------- | ------------------------------------ | ------------------------------------------------------------ |
| `PUBLIC_LELAP_DOMAIN`   | `lelap.app`                          | Base domain; app, download and email hosts derive from it    |
| `PUBLIC_LELAP_REPO_URL` | `https://github.com/lelap-app/lelap` | Repository links                                             |
| `PUBLIC_LELAP_RELEASED` | unset                                | `true` swaps "Follow on GitHub" for download and app buttons |
| `PUBLIC_LELAP_BETA`     | unset                                | `true`, before release: offers the beta APK (`beta.apk`)     |
| `PUBLIC_LELAP_PLAY`     | unset                                | `true`, once released: Google Play instead of the direct APK |

In CI the repository variables `LELAP_RELEASED`, `LELAP_BETA` and `LELAP_PLAY` set these; change one
and re-run the site workflow.

## Deploy

`.github/workflows/site.yml` builds and deploys to the Cloudflare Pages project `lelap-site` on
every push to `main` that touches the site. One-time setup:

1. Create the Pages project: `pnpm dlx wrangler pages project create lelap-site --production-branch main`.
2. Add the custom domain `lelap.app` to the project in the Cloudflare dashboard.
3. Create a Cloudflare API token with **Account → Cloudflare Pages → Edit** only.
4. In GitHub, create the environment `web`, limited to the `main` branch, with:
   - secret `CLOUDFLARE_API_TOKEN`
   - variable `CLOUDFLARE_ACCOUNT_ID`
5. Set up Cloudflare Email Routing for `copyright@lelap.app` and `privacy@lelap.app`; both are on
   the site.

The terms and privacy pages still want a review: see Later in
[M161](../../docs/milestones/m161.md#later).
