const indexCache = new Map();

const EXCLUDED_PATHS = new Set(['/nav', '/footer', '/search']);

/**
 * Normalizes whitespace in extracted text.
 * @param {string} text Raw text
 * @returns {string}
 */
function normalizeText(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

/**
 * Formats a fallback title from a URL pathname when no heading/title exists.
 * @param {string} pathname URL pathname
 * @returns {string}
 */
function titleFromPath(pathname) {
  if (pathname === '/') return 'Home';
  const slug = pathname.split('/').filter(Boolean).pop() || '';
  return slug
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

/**
 * Builds an index entry by parsing a page's plain HTML.
 * @param {string} pathname Page pathname
 * @returns {Promise<object|null>}
 */
async function fetchPageEntry(pathname) {
  const plainPath = pathname.endsWith('/') ? `${pathname}index.plain.html` : `${pathname}.plain.html`;
  try {
    const resp = await fetch(plainPath);
    if (!resp.ok) return null;
    const html = await resp.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const heading = doc.querySelector('h1, h2');
    const paragraphs = [...doc.querySelectorAll('p')].map((p) => normalizeText(p.textContent)).filter(Boolean);
    const description = paragraphs.find((text) => text.length > 25) || paragraphs[0] || '';
    const img = doc.querySelector('img');

    return {
      path: pathname,
      title: normalizeText(heading?.textContent) || titleFromPath(pathname),
      description,
      image: img?.getAttribute('src') || '',
      content: normalizeText(doc.body?.textContent),
    };
  } catch {
    return null;
  }
}

/**
 * Builds a fallback index from `/sitemap.xml` when `/query-index.json` is unavailable.
 * @returns {Promise<Array<object>>}
 */
async function fetchSitemapIndex() {
  try {
    const resp = await fetch('/sitemap.xml');
    if (!resp.ok) return [];
    const xml = await resp.text();
    const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
    const paths = [...new Set(locs.map((loc) => {
      try {
        return new URL(loc, window.location.origin).pathname;
      } catch {
        return null;
      }
    }).filter((p) => p && !EXCLUDED_PATHS.has(p)))];

    const entries = await Promise.all(paths.map(fetchPageEntry));
    return entries.filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Fetches and caches the site search index, with `/sitemap.xml` fallback if unconfigured.
 * @param {string} [source='/query-index.json'] Query index JSON path
 * @returns {Promise<Array<object>>}
 */
export async function fetchSearchIndex(source = '/query-index.json') {
  if (indexCache.has(source)) {
    return indexCache.get(source);
  }

  const promise = (async () => {
    try {
      const limit = 500;
      const resp = await fetch(`${source}?offset=0&limit=${limit}`);
      if (!resp.ok) {
        return source === '/query-index.json' ? fetchSitemapIndex() : [];
      }

      const json = await resp.json();
      const data = Array.isArray(json.data) ? [...json.data] : [];
      const total = Number(json.total) || data.length;

      if (total > data.length) {
        const requests = [];
        for (let offset = data.length; offset < total; offset += limit) {
          requests.push(
            fetch(`${source}?offset=${offset}&limit=${limit}`)
              .then((r) => (r.ok ? r.json() : { data: [] })),
          );
        }
        const pages = await Promise.all(requests);
        pages.forEach((page) => {
          if (Array.isArray(page.data)) data.push(...page.data);
        });
      }

      return data;
    } catch {
      return source === '/query-index.json' ? fetchSitemapIndex() : [];
    }
  })();

  indexCache.set(source, promise);
  return promise;
}

/**
 * Parses a raw query string into unique lowercase search terms.
 * @param {string} query User search query
 * @returns {Array<string>}
 */
export function parseSearchTerms(query) {
  return [...new Set(
    (query || '')
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .filter(Boolean),
  )];
}

/**
 * Filters and ranks index entries matching all search terms.
 * @param {Array<object>} entries Search index entries
 * @param {string} query User search query
 * @returns {Array<object>}
 */
export function filterSearchResults(entries, query) {
  const terms = parseSearchTerms(query);
  if (!terms.length) return [];

  return entries
    .map((entry) => {
      const title = (entry.title || '').toLowerCase();
      const description = (entry.description || '').toLowerCase();
      const path = (entry.path || '').toLowerCase();
      const content = (entry.content || '').toLowerCase();
      const tags = Array.isArray(entry.tags)
        ? entry.tags.join(' ').toLowerCase()
        : (entry.tags || '').toLowerCase();

      const haystack = `${title} ${description} ${tags} ${path} ${content}`;
      if (!terms.every((term) => haystack.includes(term))) return null;

      let score = 0;
      terms.forEach((term) => {
        if (title.startsWith(term)) score += 10;
        else if (title.includes(term)) score += 6;
        if (description.includes(term)) score += 3;
        if (tags.includes(term)) score += 3;
        if (path.includes(term)) score += 2;
        if (content.includes(term)) score += 1;
      });

      return { entry, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.entry);
}

/**
 * Appends text with matched search terms wrapped in `<mark>` safely without innerHTML.
 * @param {Element} container Target element
 * @param {string} text Text to render
 * @param {Array<string>} terms Lowercase search terms
 */
export function appendHighlightedText(container, text, terms) {
  if (!text) return;
  if (!terms.length) {
    container.textContent = text;
    return;
  }

  const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);

  parts.forEach((part) => {
    if (!part) return;
    if (terms.includes(part.toLowerCase())) {
      const mark = document.createElement('mark');
      mark.textContent = part;
      container.append(mark);
    } else {
      container.append(document.createTextNode(part));
    }
  });
}

/**
 * Checks whether a dedicated `/search` page exists on the site.
 * @returns {Promise<boolean>}
 */
export async function hasSearchPage() {
  if (indexCache.has('__hasSearchPage')) {
    return indexCache.get('__hasSearchPage');
  }

  const check = fetch('/search.plain.html', { method: 'HEAD' })
    .then((resp) => resp.ok)
    .catch(() => false);

  indexCache.set('__hasSearchPage', check);
  return check;
}
