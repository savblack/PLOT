// Generates the default share card, 1200×630, for BOTH domains:
//   apps/website/og-image.png      theplot.tv pages
//   apps/web/public/og-image.png   app.theplot.tv bare links, and the fallback
//                                  when the /og card function cannot render
// One design, two outputs, so the cards cannot drift apart again (they had:
// different tagline, different layout, "movie" vs "film").
//
// Colors reversed on 30 Dec 2026 (Savannah): cream wordmark and line on the
// charcoal ink, not charcoal on cream.
// Design (Dec 2026; line changed 30 Dec 2026 for the personal media library
// positioning, SUH-687): the plot wordmark and "Your personal media library."
// in large, tight Gabarito on the cream ground, above a floor
// of identical covers that recedes into the distance. The covers mix movies,
// TV, books, games and anime, every one in Plot's single 2:3 poster shape, no
// cover twice. Text never sits on artwork. Everything that carries the message
// sits in the centre 630px, so a square crop still shows the wordmark and the
// whole line.
//
// Covers are resolved at generation time from the same providers Plot's own
// catalog uses (packages/core/mediaCatalog.js), by title, never by a remembered
// ID (AGENTS.md): TMDB search for movies and TV (must match name and year),
// Open Library for books (title and author), IGDB for games (exact name, most
// rated), AniList for anime (most popular match). If any title fails to
// resolve the script stops rather than ship a wrong or missing cover.
//
// Usage:
//   TMDB_API_KEY=… TWITCH_CLIENT_ID=… TWITCH_CLIENT_SECRET=… node scripts/generate-og-image.mjs
// All three are in the main checkout's .env (the Twitch pair is IGDB's login).
// The keys are only sent to their own provider and never printed.
// CHROMIUM_PATH=… points Playwright at a specific browser binary if needed.
import { chromium } from 'playwright';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { wordmarkSvg } from '../packages/core/wordmark.js';
import { colors } from '../packages/core/tokens.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUTS = [
  path.join(ROOT, 'apps', 'website', 'og-image.png'),
  path.join(ROOT, 'apps', 'web', 'public', 'og-image.png'),
];
const FONTS_DIR = path.join(ROOT, 'apps', 'web', 'public', 'fonts');
const c = colors.light;

const { TMDB_API_KEY, TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET } = process.env;
if (!TMDB_API_KEY || !TWITCH_CLIENT_ID || !TWITCH_CLIENT_SECRET) {
  console.error('Set TMDB_API_KEY, TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET (see .env).');
  process.exit(1);
}

// Laid out in this order, row by row, 14 to a row. Interleaved by media so
// neighbours differ. [kind, title, year-or-author]
const TITLES = [
  ['movie', 'Past Lives', 2023], ['tv', 'Ted Lasso', 2020], ['book', 'Iron Flame', 'Rebecca Yarros'], ['game', 'Stardew Valley'],
  ['movie', 'Everything Everywhere All at Once', 2022], ['anime', 'Frieren'], ['tv', 'The White Lotus', 2021], ['game', 'Hogwarts Legacy'],
  ['movie', 'Deadpool & Wolverine', 2024], ['tv', 'Succession', 2018], ['book', 'The Seven Husbands of Evelyn Hugo', 'Taylor Jenkins Reid'],
  ['game', 'The Legend of Zelda: Tears of the Kingdom'], ['movie', 'Gladiator II', 2024], ['anime', 'Jujutsu Kaisen'],
  ['tv', 'Fallout', 2024], ['game', 'Elden Ring'], ['movie', 'Spider-Man: Across the Spider-Verse', 2023], ['tv', 'Squid Game', 2021],
  ['book', 'Yellowface', 'R. F. Kuang'], ['game', 'Minecraft'], ['movie', 'Inside Out 2', 2024], ['anime', 'One Piece'],
  ['tv', 'Wednesday', 2022], ['game', 'Animal Crossing: New Horizons'], ['movie', 'Wicked', 2024], ['tv', 'Bridgerton', 2020],
  ['book', 'Atomic Habits', 'James Clear'], ['game', 'Red Dead Redemption 2'], ['movie', 'Top Gun: Maverick', 2022], ['anime', 'Spy x Family'],
  ['tv', 'Arcane', 2021], ['game', 'Hades II'], ['movie', 'Poor Things', 2023], ['tv', 'The Last of Us', 2023],
  ['book', 'Dune', 'Frank Herbert'], ['game', 'Cyberpunk 2077'], ['movie', 'Anora', 2024], ['anime', 'Demon Slayer: Kimetsu no Yaiba'],
  ['tv', 'The Bear', 2022], ['game', 'Hollow Knight'], ['movie', 'The Wild Robot', 2024], ['tv', 'Shōgun', 2024],
];

const norm = (t) => String(t || '').toLowerCase();
const json = async (res) => {
  if (!res.ok) throw new Error(`${new URL(res.url).host} answered ${res.status}`);
  return res.json();
};

const tmdbV4 = TMDB_API_KEY.startsWith('eyJ');
async function tmdbPoster(type, title, year) {
  const url = new URL(`https://api.themoviedb.org/3/search/${type}`);
  url.searchParams.set('query', title);
  if (!tmdbV4) url.searchParams.set('api_key', TMDB_API_KEY);
  const { results = [] } = await json(await fetch(url, tmdbV4 ? { headers: { Authorization: `Bearer ${TMDB_API_KEY}` } } : undefined));
  const hit = results.find((r) => norm(r.title || r.name) === norm(title)
    && String(r.release_date || r.first_air_date || '').startsWith(String(year)) && r.poster_path);
  return hit && `https://image.tmdb.org/t/p/w342${hit.poster_path}`;
}

async function openLibraryCover(title, author) {
  const url = new URL('https://openlibrary.org/search.json');
  url.searchParams.set('title', title);
  url.searchParams.set('author', author);
  url.searchParams.set('limit', '5');
  const { docs = [] } = await json(await fetch(url));
  const doc = docs.find((d) => Number.isInteger(d.cover_i));
  return doc && `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`;
}

let igdbToken;
async function igdbCover(title) {
  if (!igdbToken) {
    const auth = new URL('https://id.twitch.tv/oauth2/token');
    auth.searchParams.set('client_id', TWITCH_CLIENT_ID);
    auth.searchParams.set('client_secret', TWITCH_CLIENT_SECRET);
    auth.searchParams.set('grant_type', 'client_credentials');
    igdbToken = (await json(await fetch(auth, { method: 'POST' }))).access_token;
  }
  const games = await json(await fetch('https://api.igdb.com/v4/games', {
    method: 'POST',
    headers: { 'Client-ID': TWITCH_CLIENT_ID, Authorization: `Bearer ${igdbToken}` },
    body: `search "${title.replace(/"/g, '')}"; fields name,cover.image_id,total_rating_count; limit 10;`,
  }));
  const hit = games.filter((g) => g.cover && norm(g.name) === norm(title))
    .sort((a, b) => (b.total_rating_count || 0) - (a.total_rating_count || 0))[0];
  return hit && `https://images.igdb.com/igdb/image/upload/t_cover_big/${hit.cover.image_id}.jpg`;
}

async function aniListCover(title) {
  const res = await json(await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: 'query($s:String){Media(search:$s,type:ANIME,sort:POPULARITY_DESC){coverImage{large}}}',
      variables: { s: title },
    }),
  }));
  return res?.data?.Media?.coverImage?.large;
}

async function coverFor([kind, title, extra]) {
  const url = kind === 'movie' || kind === 'tv' ? await tmdbPoster(kind, title, extra)
    : kind === 'book' ? await openLibraryCover(title, extra)
    : kind === 'game' ? await igdbCover(title)
    : await aniListCover(title);
  if (!url) throw new Error(`No ${kind} cover found for "${title}"`);
  // Shrink each cover to what the card draws, so the page and the PNG stay small.
  const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
  const small = await sharp(buf).resize(236, 354, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer();
  console.log(`  ${kind} ${title}`);
  return `data:image/jpeg;base64,${small.toString('base64')}`;
}

// One at a time: IGDB allows four requests a second, and the list is short.
const covers = [];
for (const t of TITLES) covers.push(await coverFor(t));
if (new Set(TITLES.map((t) => t[1])).size !== TITLES.length) throw new Error('A title is listed twice');

// page.setContent() never navigates, so font URLs cannot resolve — embed the
// same file apps/web self-hosts.
const gabarito = `data:font/ttf;base64,${readFileSync(path.join(FONTS_DIR, 'Gabarito-Bold.ttf')).toString('base64')}`;

const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><style>
  @font-face { font-family: 'Gabarito'; src: url(${gabarito}) format('truetype'); font-weight: 700; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { width: 1200px; height: 630px; overflow: hidden; position: relative; background: ${c.textPrimary}; -webkit-font-smoothing: antialiased; }
  .msg { position: absolute; left: 50%; top: 52px; transform: translateX(-50%); text-align: center; color: ${c.bg}; z-index: 1; }
  .wm { width: 124px; margin: 0 auto 22px; }
  .wm svg { display: block; width: 100%; height: auto; }
  h1 { font-family: 'Gabarito', sans-serif; font-weight: 700; font-size: 56px; line-height: 0.88; letter-spacing: -0.04em; white-space: nowrap; }
  /* The floor: a flat grid tipped back from its bottom edge, so the rows recede toward the text. */
  .stage { position: absolute; inset: 0; perspective: 900px; perspective-origin: 50% 20%; }
  .floor { position: absolute; left: 50%; bottom: -150px; width: 2000px; margin-left: -1000px; display: grid; grid-template-columns: repeat(14, 118px); gap: 16px; justify-content: center; transform: rotateX(52deg); transform-origin: 50% 100%; }
  .floor img { display: block; width: 118px; aspect-ratio: 2 / 3; object-fit: cover; border-radius: 10px; }
</style></head><body>
  <div class="msg">
    <div class="wm">${wordmarkSvg({ label: null })}</div>
    <h1>Your personal<br>media library.</h1>
  </div>
  <div class="stage"><div class="floor">${covers.map((src) => `<img src="${src}" alt="">`).join('')}</div></div>
</body></html>`;

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
// WhatsApp drops link previews whose image is much over 300KB, so quantise to
// a 256-colour palette with light dithering: about 185KB, and the covers do
// not visibly band at preview sizes. The script reports the size it wrote.
const shot = await page.screenshot({ type: 'png' });
const out = await sharp(shot).png({ compressionLevel: 9, palette: true, quality: 95, colours: 256, dither: 0.6, effort: 10 }).toBuffer();
for (const file of OUTS) {
  writeFileSync(file, out);
  console.log(`Wrote ${path.relative(ROOT, file)} (${Math.round(out.length / 1024)}KB)`);
}
await browser.close();
