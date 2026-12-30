# apps/site

The landing page for lelap.app. Astro, static output, no client-side framework.

- **Content rules:** everything in the root `AGENTS.md` applies. Never name piracy-oriented services,
  and keep the copyright contact on the page.
- **Config, not constants:** hosts, the repository URL and the released state come from `src/site.ts`,
  which reads `PUBLIC_LELAP_*` variables. Don't hard-code `lelap.app` in pages.
- **Unreleased state:** while `site.released` is false, nothing may link to the APK or the web app.
- **No third-party requests:** fonts come from `@fontsource-variable/*`, icons are inline SVG in
  `src/components/Icon.astro`. The privacy page promises this.
- **JavaScript:** one small script, `public/theme.js`, loaded in `<head>` by `src/layouts/Base.astro`: it sets the saved theme
  before first paint, runs the theme switch and the scroll reveals. Keep it
  progressive: the page must be complete without it, and nothing moves under
  `prefers-reduced-motion: reduce`. The one other script is the manifest builder's
  (`src/pages/docs/manifest-builder.astro`), bundled by Astro and making no requests; its rules
  live in `src/lib/manifest-builder.ts`, tested against the SDK's schema in `test/`. Don't add
  frameworks or other client scripts.
- **Content-Security-Policy** in `public/_headers`: `script-src 'self'`, nothing from other sites.
  No inline scripts or `on*=` attributes; a script goes in a file. Inline styles are allowed.
- **Styling:** tokens and shared classes in `src/styles/global.css`, component styles in each
  `.astro` file. Two themes, night and day, from one set of styles: every colour is a token in
  `global.css` written as `light-dark(day, night)`, so components never pick colours per theme.
  The page follows the system unless the header switch saved a choice. Pictures of the app
  (`.night`) keep the night theme. Amber is the only accent: `--accent` for text and icons (darker
  by day), `--accent-fill` for amber surfaces. `test/contrast.test.ts` checks every text pair
  against WCAG AA; add a new token or pair there.
- **Pictures of the app** are drawn in markup and CSS, not screenshots: `PhoneMockup.astro` (the
  player, with a sleep timer on `/sleep/`), `CatalogMockup.astro` (Home), `ServersMockup.astro` (Add a
  server), `ImportMockup.astro` (Import from another app) and `CarMockup.astro` (car mode), in a
  Pixel-sized phone from `PhoneScreen.astro` where
  every size is the app's own dp (`--dp`), with the app's icons (`AppIcon.astro`) and colours
  (`--app-*`). The content is a demo library: a made-up book, shelves of real titles as metadata
  only, drawn covers. After a UI change to those screens, run the `site-screenshots` skill
  (`.claude/skills/site-screenshots/`) for reference shots of the real app and bring the drawings
  in line; the shots never go into the site.
- **Topic pages:** `/sleep/`, `/servers/`, `/add-ons/`, `/switch/` and `/car-and-offline/` each answer one thing
  people search for, on `src/layouts/Topic.astro`, with `TopicPart.astro` saying where each part
  works (Android, web or both). A new one goes into `src/lib/guides.ts`, the header and footer
  (`Base.astro`) and a home page card; `test/guides.test.ts` checks that. When the app changes what
  a page says, change the page in the same pull request.
- **Comparison:** `/compare/` is drawn from `src/compare.ts`, which says how to answer. Nothing
  about another app goes in without a page of its own to point to, and `CHECKED` moves only when
  every answer has been read again.
- **Languages:** the home page exists in English (`/`) and Bahasa Melayu (`/ms/`), both rendered
  by `src/components/Home.astro`. Text goes through `t(lang, 'English text')` from `src/i18n`, with
  the Malay line in `src/i18n/ms.ts`; `test/i18n.test.ts` fails on a missing or unused line. The
  topic pages, the comparison, docs, help, the changelog (built from the root `CHANGELOG.md` by `src/lib/changelog.ts`), privacy,
  terms and the 404 page stay English only.
- **Search engines:** `src/pages/sitemap.xml.ts` lists every `.astro` page by itself, with the
  home page's language versions as hreflang alternates; `robots.txt` is an endpoint too, so both
  follow the configured domain. A page that must stay out of search passes `noindex` to `Base`
  and goes into the sitemap's exclusions in `src/lib/sitemap.ts`.
- **Commands:** `pnpm --filter @lelap/site dev | build | check | test`. Deploy setup is in `README.md`.
