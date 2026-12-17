// Bouwt de galerij uit tools/galerij.json:
//   - gallery.html            (overzicht van alle series, live op /galerij)
//   - series/<slug>.html      (pagina per serie, live op /galerij/<slug>)
//   - index.html              (alleen de blokken tussen de <!-- galerij:... --> markeringen)
//   - sitemap.xml
// Gebruik: cd tools && node build-galerij.mjs
// Draai eerst optimize-images.mjs als je nieuwe foto's hebt toegevoegd.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { faqBlok, faqSchema } from './faq.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = 'https://vansonfotografie.nl';
const data = JSON.parse(readFileSync(path.join(root, 'tools', 'galerij.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(path.join(root, 'assets', 'images', 'opt', 'manifest.json'), 'utf8'));
const instagram = 'https://www.instagram.com/van_son_fotografie/';

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

// Tekst met links in de vorm [linktekst](/pad) of [linktekst](mailto:...).
const rich = (value) =>
  esc(value).replace(/\[([^\]]+)\]\(((?:\/|mailto:)[^)\s]*)\)/g, (_, label, href) => `<a href="${href}">${label}</a>`);

const footer = `  <footer class="site-foot">
    <div class="container">
      <span class="site-foot__mark">van Son fotografie</span>
      <div class="site-foot__row">
        <ul class="site-foot__links" aria-label="Contact">
          <li><a href="mailto:info@vansonfotografie.nl">Mail</a></li>
          <li><a href="https://www.instagram.com/van_son_fotografie/">Instagram</a></li>
          <li><a href="https://www.linkedin.com/in/gijs-van-son-98b421199/">LinkedIn</a></li>
        </ul>
        <p class="site-foot__note">Fotograaf uit Leiden, door heel Nederland.</p>
      </div>
      <ul class="site-foot__legal" aria-label="Juridisch">
        <li><a href="/assets/documents/algemene-voorwaarden-van-son-fotografie.pdf">Algemene voorwaarden</a></li>
        <li><a href="/assets/documents/privacyverklaring-van-son-fotografie.pdf">Privacyverklaring</a></li>
        <li>KVK 42084375</li>
      </ul>
    </div>
  </footer>`;

// Eén blok uit het verhaal van een serie: een kopje met alinea's of met vragen en antwoorden.
function verhaalBlok(blok, level = 'h2') {
  const kop = `<${level} class="verhaal__kop">${esc(blok.kop)}</${level}>`;
  const alineas = (blok.tekst ?? []).map((alinea) => `<p>${rich(alinea)}</p>`);
  const vragen = (blok.vragen ?? []).map(
    ({ vraag, antwoord }) => `<h3 class="verhaal__vraag">${esc(vraag)}</h3>\n          <p>${rich(antwoord)}</p>`
  );
  return `<section class="verhaal__blok">
          ${kop}
          ${[...alineas, ...vragen].join('\n          ')}
        </section>`;
}

// Het eerste deel van het verhaal staat er meteen; de rest klapt open met "Lees meer".
function leesMeerKnop(id, label = 'Lees meer') {
  return `<button class="lees-meer" type="button" aria-expanded="false" aria-controls="${id}" data-lees-meer hidden>
          <span data-lees-meer-label>${esc(label)}</span> <span class="lees-meer__pijl" aria-hidden="true">&darr;</span>
        </button>`;
}

// De rest van het verhaal als uitklaplijst, net als de veelgestelde vragen: kop zichtbaar, tekst na een klik.
// De tekst staat gewoon in de HTML, dus Google leest hem ook als het vak dicht is.
function verhaalUitklap(blokken) {
  return blokken.map((blok) => `<details class="faq__item">
          <summary class="faq__vraag"><h2 class="serie-verhaal__kop">${esc(blok.kop)}</h2><span class="faq__icoon" aria-hidden="true"></span></summary>
          <div class="faq__antwoord">
            ${(blok.tekst ?? []).map((alinea) => `<p>${rich(alinea)}</p>`).join('\n            ')}
          </div>
        </details>`).join('\n        ');
}

const problems = [];

function photo(file) {
  const entry = manifest[file];
  const alt = data.alt?.[file];
  if (!entry) problems.push(`"${file}" staat niet in manifest.json; draai eerst optimize-images.mjs`);
  if (!alt) problems.push(`"${file}" heeft geen alt-tekst in galerij.json`);
  if (!entry) return null;
  const url = (w) => `/assets/images/opt/${entry.slug}-${w}.webp`;
  const largest = entry.widths.at(-1);
  return {
    file,
    alt: alt || '',
    src: url(entry.widths.filter((w) => w <= 960).at(-1)),
    og: url(entry.widths.filter((w) => w <= 1440).at(-1)),
    full: url(largest),
    srcset: entry.widths.map((w) => `${url(w)} ${w}w`).join(', '),
    width: largest,
    height: Math.round((entry.height / entry.width) * largest),
    ratio: (entry.width / entry.height).toFixed(4),
    portrait: entry.height > entry.width,
  };
}

function img(p, { sizes, eager = false }) {
  return `<img src="${p.src}" srcset="${p.srcset}" sizes="${sizes}" width="${p.width}" height="${p.height}" alt="${esc(p.alt)}" loading="${eager ? 'eager' : 'lazy'}"${eager ? ' fetchpriority="high"' : ''} decoding="async">`;
}

function nav(current) {
  const link = (href, label, isCurrent) => `<li><a href="${href}"${isCurrent ? ' aria-current="page"' : ''}>${label}</a></li>`;
  return `  <header class="site-nav" data-site-nav>
    <nav class="container site-nav__inner" aria-label="Hoofdnavigatie">
      <a class="site-nav__brand" href="/">van Son fotografie</a>
      <button class="site-nav__toggle" type="button" aria-expanded="false" aria-controls="site-menu" data-menu-toggle hidden><span data-menu-label>Menu</span></button>
      <div class="site-nav__menu" id="site-menu">
      <ul class="site-nav__links">
        ${link('/#commercial', 'Opdrachten')}
        ${link('/#about', 'Over mij')}
        ${link('/#art', 'Kunst')}
        ${link('/galerij', 'Galerij', current === 'galerij')}
        ${link('/blogs', 'Blogs')}
        ${link('/#contact', 'Contact')}
      </ul>
      <a class="btn site-nav__action" href="/fotoshoot">Prijscalculator</a>
    </div>
    </nav>
  </header>
  <script src="/nav.js"></script>`;
}

function head({ title, description, url, image, extraScript = '' }) {
  return `<!DOCTYPE html>
<html lang="nl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- Gegenereerd door tools/build-galerij.mjs uit tools/galerij.json. Pas daar aan, niet hier. -->
  <link rel="icon" type="image/png" href="/assets/images/Group16.png">
  <title>${esc(title)}</title>
  <link rel="canonical" href="${site}${url}">
  <meta name="description" content="${esc(description)}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="nl_NL">
  <meta property="og:site_name" content="van Son fotografie">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${site}${url}">
  <meta property="og:image" content="${site}${image}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link
    href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;700;900&display=swap"
    rel="stylesheet"
  >
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/galerij.css">
  <link rel="stylesheet" href="/figma-theme.css">
  <link rel="stylesheet" href="/tokens.css">
  <link rel="stylesheet" href="/site.css">
${extraScript}</head>`;
}

const lightboxMarkup = `  <div class="lightbox" role="dialog" aria-modal="true" aria-label="Foto op volledig scherm" hidden aria-hidden="true">
    <div class="lightbox__backdrop" data-lightbox-close></div>
    <button class="lightbox__close" type="button" aria-label="Sluit foto (Esc)">
      <span aria-hidden="true">&times;</span>
    </button>
    <button class="lightbox__nav lightbox__nav--prev" type="button" aria-label="Vorige foto" hidden>
      <span aria-hidden="true">&#8592;</span>
    </button>
    <button class="lightbox__nav lightbox__nav--next" type="button" aria-label="Volgende foto" hidden>
      <span aria-hidden="true">&#8594;</span>
    </button>
    <figure class="lightbox__figure">
      <img class="lightbox__image" src="" alt="">
    </figure>
    <p class="lightbox__counter" aria-live="polite"></p>
  </div>`;

// ---------- Overzicht ----------
const series = data.series.map((serie) => ({ ...serie, coverPhoto: photo(serie.cover) }));
const usedCategories = Object.keys(data.categorieen).filter((key) => series.some((serie) => serie.categorie === key));

for (const serie of series) {
  if (!data.categorieen[serie.categorie]) problems.push(`Serie "${serie.slug}" heeft onbekende categorie "${serie.categorie}"`);
}


// Kunstserie in de galerij: geen losse omslagfoto, maar een kleine muur met de eerste vier lijsten.
// Alles is decoratie binnen de kaartlink, dus geen eigen links en lege alt-teksten.
function miniMuur(serie) {
  const pieces = serie.layout
    .flat()
    .filter((block) => typeof block === 'string')
    .slice(0, 4)
    .map((file) => {
      const p = photo(file);
      if (!p) return '';
      const shape = p.ratio > 1.7 ? 'panorama' : p.portrait ? 'portrait' : 'landscape';
      return `<span class="kunst-piece kunst-piece--${shape}"><svg class="kunst-hanger" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M4 40 L50 4 L96 40" /></svg><span class="kunst-frame"><span class="kunst-frame__mat">${img({ ...p, alt: '' }, { sizes: '16rem' })}</span></span><span class="kunst-plaque"></span></span>`;
    })
    .join('');
  return `<span class="kunst-mini" aria-hidden="true">${pieces}</span>`;
}

// Eén serie als foto met titel en één regel eronder (homepage en galerij).
function workTile(serie, { sizes, eager = false, meta, heading = 'span', bijschrift = '' }) {
  return `<a class="work-tile" href="/galerij/${esc(serie.slug)}">
            <span class="work-tile__frame${serie.thema === 'muur' ? ' serie-card__media--muur' : ''}">
              ${serie.thema === 'muur' ? miniMuur(serie) : serie.coverPhoto ? img(serie.coverPhoto, { sizes, eager }) : ''}
            </span>
            <div class="work-tile__text">
              <${heading} class="work-tile__title">${esc(serie.titel)}</${heading}>
              <span class="work-tile__meta">${esc(meta)}</span>${bijschrift ? `
              <span class="work-tile__bijschrift">${esc(bijschrift)}</span>` : ''}
            </div>
          </a>`;
}

const cards = series
  .map((serie, index) => {
    const label = data.categorieen[serie.categorie];
    const count = serie.layout.flat().filter((block) => typeof block === 'string' || typeof block?.breed === 'string').length;
    return `        <div class="gallery-grid__item${serie.thema === 'muur' ? ' gallery-grid__item--muur' : ''}" role="listitem" data-serie-card data-category="${esc(serie.categorie)}">
          ${workTile(serie, {
            sizes: index === 0 ? '(max-width: 960px) 92vw, 56rem' : '(max-width: 640px) 92vw, (max-width: 960px) 46vw, 27rem',
            eager: index < 3,
            meta: `${label}, ${count} foto's`,
            heading: 'h2',
            // Korte omschrijving: in de HTML voor Google, op de computer zichtbaar bij hover.
            bijschrift: serie.bijschrift,
          })}
        </div>`;
  })
  .join('\n');

const filters = [
  `<button class="gallery-filter is-active" type="button" data-filter="all" aria-pressed="true">Alles</button>`,
  ...usedCategories.map(
    (key) => `<button class="gallery-filter" type="button" data-filter="${esc(key)}" aria-pressed="false">${esc(data.categorieen[key])}</button>`
  ),
].join('\n          ');

const overview = `${head({
  title: 'Portfolio: bruiloft, events en portret | van Son fotografie',
  description: 'Bekijk het portfolio van van Son fotografie: bruiloften, festivals, 21 diners, zakelijke portretten en vrij werk. Spontaan en sfeervol vastgelegd.',
  url: '/galerij',
  image: series[0].coverPhoto?.og || '',
  extraScript: '  <script src="/gallery.js" defer></script>\n',
})}
<body class="galerij-page v2">
${nav('galerij')}

  <main>
    <section class="gallery-head" aria-labelledby="galerij-title">
      <div class="container">
        <div class="gallery-head__grid">
          <h1 id="galerij-title">Portfolio: evenementen, bruiloften en portretten</h1>
          <p class="lead">Elke serie is een echte opdracht met een eigen verhaal: van een 21 diner in de tuin tot sfeerbeelden aan het strand van Scheveningen.</p>
        </div>
        <div class="gallery-filterbar" role="group" aria-label="Filter series op categorie">
          ${filters}
        </div>
      </div>
    </section>

    <section class="gallery-grid-section" aria-label="Series">
      <div class="container">
        <div class="gallery-grid" role="list">
${cards}
        </div>
        <p class="galerij-empty" data-gallery-empty hidden>Er staan nog geen series in deze categorie.</p>
      </div>
    </section>

    <section class="gallery-close" aria-labelledby="galerij-close-title">
      <div class="container gallery-close__grid">
        <div class="gallery-close__text">
          <h2 id="galerij-close-title">Zie je iets wat je aanspreekt?</h2>
          <p class="lead">Wat de series gemeen hebben: kleur, spontaniteit en mensen die zichzelf zijn.</p>
        </div>
        <div class="gallery-close__text">
          <a class="btn" href="/fotoshoot">Stel jouw fotoshoot samen</a>
          <a class="text-link" href="/#contact">Of neem contact op</a>
        </div>
      </div>
    </section>
  </main>

${footer}
</body>
</html>
`;

// ---------- Pagina per serie ----------
function seriePage(serie, index) {
  const wall = serie.thema === 'muur';
  const previous = series[(index - 1 + series.length) % series.length];
  const next = series[(index + 1) % series.length];
  let first = true;

  const figure = (p, sizes, extraClass = '') => {
    if (!p) return '';
    const html = `<figure class="serie-photo-wrap${extraClass}">
          <a class="serie-photo" href="${p.full}" data-lightbox>
            ${img(p, { sizes, eager: first })}
          </a>
        </figure>`;
    first = false;
    return html;
  };

  // Kunst: ingelijste foto's aan een muur. Elke lijst is klikbaar.
  const framed = (p) => {
    if (!p) return '';
    const shape = p.ratio > 1.7 ? 'panorama' : p.portrait ? 'portrait' : 'landscape';
    const sizes = { panorama: '(max-width: 720px) 80vw, 34rem', landscape: '(max-width: 720px) 80vw, 28rem', portrait: '(max-width: 720px) 66vw, 17rem' }[shape];
    const html = `      <figure class="kunst-piece kunst-piece--${shape}">
        <svg class="kunst-hanger" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M4 40 L50 4 L96 40" /></svg>
        <a class="kunst-frame" href="${p.full}" data-lightbox aria-label="Bekijk groot: ${esc(p.alt)}">
          <span class="kunst-frame__mat">
            ${img(p, { sizes, eager: first })}
          </span>
        </a>
        <span class="kunst-plaque" aria-hidden="true"></span>
      </figure>`;
    first = false;
    return html;
  };

  // Opbouw zoals Figma "Desktop 5": de eerste losse foto komt bovenaan naast de titel.
  // Een {"tekst"} komt als crème tekstvak op de foto('s) die erna komen.
  // {"recensie": true} zet de recensie van de serie als tekstvak op de foto die erna komt.
  const isReview = (block) => block && block.recensie === true && serie.recensie;
  const isText = (block) => block && (typeof block.tekst === 'string' || isReview(block));
  const isWide = (block) => block && typeof block.breed === 'string';
  const isPhotoBlock = (block) => typeof block === 'string' || Array.isArray(block) || isWide(block);
  let layout = [...serie.layout];
  let heroPhoto = null;
  if (!wall) {
    if (typeof layout[0] === 'string') {
      heroPhoto = photo(layout[0]);
      layout = layout.slice(1);
    } else {
      heroPhoto = photo(serie.cover);
    }
  }
  // De bovenste foto laadt direct; de foto's eronder pas als ze in beeld komen.
  if (heroPhoto) first = false;

  // Tekstvak op een foto, eventueel met een kopje ("kop") erboven.
  const note = (block) => {
    if (!block) return '';
    if (isReview(block)) {
      const r = serie.recensie;
      return `
        <figure class="serie-note serie-recensie">
          <blockquote><p>${esc(r.tekst)}</p></blockquote>
          <figcaption>&mdash; ${esc(r.naam)}${r.over ? `, ${esc(r.over)}` : ''}</figcaption>
        </figure>`;
    }
    if (!block.kop) return `\n        <p class="serie-note">${esc(block.tekst)}</p>`;
    return `\n        <div class="serie-note">
          <h2 class="serie-note__title">${esc(block.kop)}</h2>
          <p>${esc(block.tekst)}</p>
        </div>`;
  };

  const blocks = layout
    .map((block, i) => {
      if (wall) {
        if (isText(block)) return `      <p class="kunst-note">${esc(block.tekst)}</p>`;
        return [block].flat().map((file) => framed(photo(file))).join('\n');
      }
      const previous = layout[i - 1];
      const noteBlock = isText(previous) ? previous : null;
      const noteText = noteBlock ? noteBlock.tekst || 'recensie' : '';
      // {"breed": "foto"}: ook een staande foto over de volle breedte, bijgesneden zoals in het ontwerp.
      if (isWide(block)) {
        const p = photo(block.breed);
        if (!p) return '';
        // "uitsnede": hoe hoog de foto in het kader staat (0% = bovenkant, 100% = onderkant).
        const focus = /^\d{1,3}%$/.test(block.uitsnede || '') ? ` style="--focus: ${block.uitsnede}"` : '';
        if (block.uitsnede && !focus) problems.push(`Serie "${serie.slug}": uitsnede "${block.uitsnede}" moet een percentage zijn, bijvoorbeeld "20%"`);
        return `      <div class="serie-block serie-block--full serie-block--wide${noteText ? ' serie-block--noted' : ''}"${focus}>
        ${figure(p, '(max-width: 1200px) 92vw, 1170px')}${note(noteBlock)}
      </div>`;
      }
      if (typeof block === 'string') {
        const p = photo(block);
        if (!p) return '';
        const sizes = p.portrait ? '(max-width: 720px) 92vw, 40rem' : '(max-width: 1200px) 92vw, 1170px';
        return `      <div class="serie-block serie-block--full${p.portrait ? ' serie-block--portrait' : ''}${noteText ? ' serie-block--noted' : ''}" style="--ratio: ${p.ratio}">
        ${figure(p, sizes)}${note(noteBlock)}
      </div>`;
      }
      if (Array.isArray(block)) {
        if (block.length !== 2) problems.push(`Serie "${serie.slug}": een paar moet precies twee foto's hebben`);
        const figures = block.map((file) => figure(photo(file), '(max-width: 720px) 92vw, 36rem')).join('\n        ');
        return `      <div class="serie-block serie-block--pair${noteText ? ' serie-block--noted' : ''}">
        ${figures}${note(noteBlock)}
      </div>`;
      }
      if (isText(block)) {
        // Staat er een foto na deze tekst, dan komt de tekst als tekstvak op die foto.
        if (isPhotoBlock(layout[i + 1])) return '';
        return `      <p class="serie-block serie-block--text">${esc(block.tekst)}</p>`;
      }
      problems.push(`Serie "${serie.slug}": onbekend layout-blok ${JSON.stringify(block)}`);
      return '';
    })
    .filter(Boolean)
    .join('\n');

  const heroMedia = heroPhoto
    ? `      <figure class="serie-hero__media">
        <a class="serie-photo" href="${heroPhoto.full}" data-lightbox>
          ${img(heroPhoto, { sizes: '(max-width: 920px) 92vw, 39rem', eager: true })}
        </a>
      </figure>
`
    : '';

  const afsluiter = serie.afsluiter;
  const ctaLead = afsluiter
    ? `<h2 class="serie-cta__lead">${esc(afsluiter.kop)}</h2>
      <p class="serie-cta__text">${rich(afsluiter.tekst)}</p>`
    : `<p class="serie-cta__lead">${wall ? 'Benieuwd naar meer vrij werk?' : "Ook zo'n dag laten vastleggen?"}</p>`;
  // Afsluiter links, de rest van het verhaal rechts als uitklaplijst (niet op de kunstmuur).
  const ctaKnop = `<a class="button button-primary" href="/fotoshoot">Stel je fotoshoot samen &rarr;</a>`;
  const verhaalLijst = (serie.verhaal ?? []).filter((blok) => !blok.vragen).slice(1);
  const cta = wall
    ? `    <section class="serie-cta">
      ${ctaLead}
      <a class="button button-primary" href="${instagram}">Bekijk mijn Instagram &rarr;</a>
    </section>`
    : verhaalLijst.length
      ? `    <section class="faq serie-afsluiter" aria-label="Meer over deze opdracht">
      <div class="faq__intro serie-afsluiter__intro">
      ${ctaLead}
      ${ctaKnop}
      </div>
      <div class="faq__lijst">
        ${verhaalUitklap(verhaalLijst)}
      </div>
    </section>`
      : `    <section class="serie-cta">
      ${ctaLead}
      ${ctaKnop}
    </section>`;

  // Verhaal: het eerste blok staat er meteen, de rest klapt open met "Lees meer".
  // Vragen staan niet in het verhaal maar in een eigen blok "Veelgestelde vragen".
  const vragen = (serie.verhaal ?? [])
    .filter((blok) => blok.vragen)
    .flatMap((blok) => blok.vragen.map(({ vraag, antwoord }) => [vraag, antwoord]));
  const vragenTitel = (serie.verhaal ?? []).find((blok) => blok.vragen)?.kop;
  const faq = vragen.length ? `\n${faqBlok(vragen, { titel: vragenTitel })}\n` : '';
  const faqLd = vragen.length ? `  <script type="application/ld+json">${JSON.stringify(faqSchema(vragen))}</script>\n` : '';
  const verhaal = (serie.verhaal ?? []).filter((blok) => !blok.vragen);
  const verhaalId = `verhaal-${serie.slug}`;
  const verhaalStart = verhaal[0] ? verhaalBlok(verhaal[0]) : '';
  const verhaalRest = verhaal.length > 1
    ? `    <div class="verhaal verhaal--rest" id="${verhaalId}" data-lees-meer-inhoud>
        ${verhaal.slice(1).map((blok) => verhaalBlok(blok)).join('\n        ')}
    </div>`
    : '';
  const knop = verhaal.length > 1 ? leesMeerKnop(verhaalId) : '';

  // Staat de recensie al als tekstvak op een foto, dan niet nog een keer onderaan.
  const recensie = serie.recensie && !serie.layout.some(isReview)
    ? `
    <figure class="serie-recensie">
      <blockquote>
        <p>${esc(serie.recensie.tekst)}</p>
      </blockquote>
      <figcaption>&mdash; ${esc(serie.recensie.naam)}${serie.recensie.over ? `, ${esc(serie.recensie.over)}` : ''}</figcaption>
    </figure>
`
    : '';

  return `${head({
    title: serie.seo?.title ?? `${serie.titel} – ${serie.context} | van Son fotografie`,
    description: serie.seo?.description ?? serie.omschrijving,
    url: `/galerij/${serie.slug}`,
    image: serie.coverPhoto?.og || '',
    extraScript: `  <script src="/lightbox.js" defer></script>\n${wall ? '  <script src="/kunstmuur.js" defer></script>\n' : ''}  <script src="/leesmeer.js" defer></script>\n${faqLd}`,
  })}
<body class="serie-page${wall ? ' serie-page--muur' : ''}">
${nav('galerij')}

  <main class="serie-shell">
    <header class="serie-hero${heroPhoto ? (heroPhoto.portrait ? ' serie-hero--staand' : '') : wall ? ' visually-hidden' : ' serie-hero--text'}">
${heroMedia}      <div class="serie-hero__text">
        <h1 class="serie-hero__eyebrow">${esc(serie.seo?.h1 ?? serie.titel)}</h1>
        <p class="serie-hero__title">${esc(serie.titel)}</p>
        <p class="serie-hero__subtitle">${esc(serie.context)}</p>
${wall ? '' : `        <div class="verhaal verhaal--start">
        ${verhaalStart}
        </div>
`}      </div>
    </header>

${wall ? `    <div class="kunst-gallery">
      <button class="kunst-nav kunst-nav--prev" type="button" aria-label="Vorige foto" hidden><span aria-hidden="true">&larr;</span></button>
      <div class="kunst-wall" tabindex="0" aria-label="Kunstmuur, scroll of gebruik de pijlen om alle foto's te zien">
${blocks}
      </div>
      <button class="kunst-nav kunst-nav--next" type="button" aria-label="Volgende foto" hidden><span aria-hidden="true">&rarr;</span></button>
    </div>${verhaal.length ? `

    <div class="verhaal-muur">
      <div class="verhaal verhaal--start">
        ${verhaalStart}
      </div>
${verhaalRest}
      ${knop}
    </div>` : ''}` : `    <div class="serie-story">
${blocks}
    </div>`}
${faq}${recensie}
${cta}

    <nav class="serie-next" aria-label="Andere series">
      <a href="/galerij/${esc(previous.slug)}"><small>&larr; Vorige serie</small>${esc(previous.titel)}</a>
      <a class="serie-next__next" href="/galerij/${esc(next.slug)}"><small>Volgende serie &rarr;</small>${esc(next.titel)}</a>
    </nav>
  </main>

${footer}

${lightboxMarkup}
</body>
</html>
`;
}

const pages = series.map((serie, index) => [serie.slug, seriePage(serie, index)]);

// ---------- Homepage: opdrachten en kunstmuur ----------
// Vult de blokken tussen de <!-- galerij:... --> markeringen in index.html.
// "homepagina" in galerij.json bepaalt welke series op de homepage staan; anders de eerste vier.
const homeSlugs = data.homepagina ?? series.filter((serie) => serie.thema !== 'muur').slice(0, 4).map((serie) => serie.slug);
const opdrachtSeries = homeSlugs
  .map((slug) => {
    const serie = series.find((item) => item.slug === slug);
    if (!serie) problems.push(`homepagina: serie "${slug}" bestaat niet`);
    return serie;
  })
  .filter(Boolean);
const kunstSerie = series.find((serie) => serie.thema === 'muur');

// De series als een rij foto's; het laatste vak gaat naar de hele galerij.
const homeWork = [
  ...opdrachtSeries.map(
    (serie) => `        <li class="work__item">
          ${workTile(serie, { sizes: '(max-width: 640px) 78vw, 28rem', meta: serie.context, heading: 'h3' })}
        </li>`
  ),
  `        <li class="work__item">
          <a class="work-tile work-tile--more" href="/galerij">
            <span class="work-tile__frame"><span class="work-tile__more">Alle ${series.length} series</span></span>
            <div class="work-tile__text">
              <h3 class="work-tile__title">Galerij</h3>
              <span class="work-tile__meta">Ook festivals en vrij werk</span>
            </div>
          </a>
        </li>`,
].join('\n');

const homeArt = kunstSerie
  ? kunstSerie.layout
      .flat()
      .filter((block) => typeof block === 'string')
      .slice(0, 3)
      .map((file) => {
        const p = photo(file);
        if (!p) return '';
        const shape = p.ratio > 1.7 ? 'panorama' : p.portrait ? 'portrait' : 'landscape';
        return `          <figure class="kunst-piece kunst-piece--${shape}">
            <svg class="kunst-hanger" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M4 40 L50 4 L96 40" /></svg>
            <a class="kunst-frame" href="/galerij/${esc(kunstSerie.slug)}" aria-label="Naar de kunstmuur: ${esc(p.alt)}">
              <span class="kunst-frame__mat">
                ${img(p, { sizes: '(max-width: 720px) 80vw, 24rem' })}
              </span>
            </a>
            <span class="kunst-plaque" aria-hidden="true"></span>
          </figure>`;
      })
      .join('\n')
  : '';

function fillMarker(html, name, content) {
  const pattern = new RegExp(`(<!-- galerij:${name} -->)[\\s\\S]*?(\\s*<!-- /galerij:${name} -->)`);
  if (!pattern.test(html)) {
    problems.push(`Markering <!-- galerij:${name} --> ontbreekt in index.html`);
    return html;
  }
  return html.replace(pattern, (match, open, close) => `${open}\n${content}${close}`);
}

const indexPath = path.join(root, 'index.html');
const indexBefore = readFileSync(indexPath, 'utf8');
const lineEnding = indexBefore.includes('\r\n') ? '\r\n' : '\n';
let indexAfter = fillMarker(indexBefore.replace(/\r\n/g, '\n'), 'opdrachten', homeWork);
indexAfter = fillMarker(indexAfter, 'kunst', homeArt);
if (kunstSerie) indexAfter = indexAfter.replace(/data-kunst-link href="[^"]*"/g, `data-kunst-link href="/galerij/${kunstSerie.slug}"`);

const slugs = new Set();
for (const serie of series) {
  if (!/^[a-z0-9-]+$/.test(serie.slug)) problems.push(`Slug "${serie.slug}" mag alleen kleine letters, cijfers en streepjes bevatten`);
  if (slugs.has(serie.slug)) problems.push(`Slug "${serie.slug}" komt twee keer voor`);
  slugs.add(serie.slug);
}

if (problems.length) {
  console.error('Niet gebouwd, los eerst dit op:\n- ' + [...new Set(problems)].join('\n- '));
  process.exit(1);
}

// ---------- Schrijven ----------
writeFileSync(path.join(root, 'gallery.html'), overview);
writeFileSync(indexPath, indexAfter.replace(/\n/g, lineEnding));
const seriesDir = path.join(root, 'series');
mkdirSync(seriesDir, { recursive: true });
for (const file of readdirSync(seriesDir)) {
  if (file.endsWith('.html') && !slugs.has(file.replace(/\.html$/, ''))) rmSync(path.join(seriesDir, file));
}
for (const [slug, html] of pages) writeFileSync(path.join(seriesDir, `${slug}.html`), html);

const urls = [
  '/',
  '/galerij',
  ...series.map((serie) => `/galerij/${serie.slug}`),
  '/blogs',
  '/blogs/evenementen-fotografie',
  '/blogs/verjaardag-fotoshoot',
  '/blogs/21-diner-organiseren',
  '/blogs/linkedin-foto-laten-maken',
  '/fotoshoot',
];
writeFileSync(
  path.join(root, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((url) => `  <url><loc>${site}${url}</loc></url>`)
    .join('\n')}\n</urlset>\n`
);

console.log(`Galerij gebouwd: overzicht + ${pages.length} series (${[...slugs].join(', ')}) + homepage-blokken + sitemap.xml`);
