import { createOptimizedPicture, getMetadata, readBlockConfig } from '../../scripts/aem.js';

const DEFAULT_MAX_CARDS = 3;
const DESCRIPTION_MAX_LENGTH = 140;
const SITEMAP_FETCH_LIMIT = 12;

/**
 * Strips trailing slashes from a URL pathname while keeping `/` intact.
 * @param {string} pathname Raw pathname
 * @returns {string}
 */
function normalizePath(pathname) {
  return (pathname || '').replace(/\/+$/, '') || '/';
}

/**
 * Parses comma-separated or array tags into trimmed unique values.
 * @param {string|string[]} raw Raw tags value
 * @returns {string[]}
 */
function parseTags(raw) {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : String(raw).split(',');
  return [...new Set(items.map((tag) => tag.trim()).filter(Boolean))];
}

/**
 * Parses a timestamp from numeric or date-string metadata.
 * @param {number|string} value Raw lastModified value
 * @returns {number}
 */
function parseLastModified(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return numeric;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Truncates text cleanly at a word boundary when exceeding maxLength.
 * @param {string} text Source text
 * @param {number} maxLength Maximum character length
 * @returns {string}
 */
function truncateText(text, maxLength) {
  const clean = (text || '').trim();
  if (clean.length <= maxLength) return clean;
  const sliced = clean.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 0 ? sliced.slice(0, lastSpace) : sliced).trim()}...`;
}

/**
 * Extracts optional index path and max card count from authored block content.
 * @param {Element} block The block element
 * @returns {{ indexPath: string, maxCards: number }}
 */
function parseBlockOptions(block) {
  const config = readBlockConfig(block);
  const link = block.querySelector('a[href]');
  let indexPath = config.index || config.source || null;
  if (link) {
    try {
      indexPath = new URL(link.href, window.location.origin).pathname;
    } catch {
      indexPath = link.getAttribute('href') || indexPath;
    }
  }

  let rawCount = config.limit || config.count || config.max;
  if (!rawCount) {
    const numericCell = [...block.querySelectorAll('div > div > div')]
      .map((cell) => cell.textContent.trim())
      .find((text) => /^\d+$/.test(text));
    rawCount = numericCell;
  }

  const parsedCount = Number.parseInt(rawCount, 10);
  const maxCards = Number.isFinite(parsedCount) && parsedCount > 0
    ? parsedCount
    : DEFAULT_MAX_CARDS;

  return { indexPath, maxCards };
}

/**
 * Removes the block wrapper and empty parent section cleanly.
 * @param {Element} block The block element
 */
function removeBlockCleanly(block) {
  const wrapper = block.closest('.related-blogs-wrapper');
  const section = block.closest('.section');
  if (wrapper) {
    wrapper.remove();
  } else {
    block.remove();
  }
  if (section && !section.children.length) {
    section.remove();
  }
}

/**
 * Builds a single related blog card element.
 * @param {object} post Candidate post record
 * @param {Set<string>} currentTagSet Lowercase tag set of current page
 * @returns {HTMLLIElement}
 */
function createBlogCard(post, currentTagSet) {
  const li = document.createElement('li');
  li.className = 'related-blogs-card';

  const link = document.createElement('a');
  link.className = 'related-blogs-card-link';
  link.href = post.path;

  const imageWrapper = document.createElement('div');
  imageWrapper.className = 'related-blogs-card-image';
  if (post.image && !post.image.includes('default-meta-image.png')) {
    const picture = createOptimizedPicture(post.image, post.title || '', false, [{ width: '600' }]);
    imageWrapper.append(picture);
  } else {
    const placeholder = document.createElement('div');
    placeholder.className = 'related-blogs-card-placeholder';
    placeholder.setAttribute('aria-hidden', 'true');
    imageWrapper.append(placeholder);
  }
  link.append(imageWrapper);

  const body = document.createElement('div');
  body.className = 'related-blogs-card-body';

  const title = document.createElement('h3');
  title.className = 'related-blogs-card-title';
  title.textContent = post.title || post.path;
  body.append(title);

  if (post.description) {
    const desc = document.createElement('p');
    desc.className = 'related-blogs-card-description';
    desc.textContent = truncateText(post.description, DESCRIPTION_MAX_LENGTH);
    body.append(desc);
  }

  const tags = parseTags(post.tags);
  if (tags.length) {
    const tagsContainer = document.createElement('div');
    tagsContainer.className = 'related-blogs-card-tags';
    tags.forEach((tag) => {
      const pill = document.createElement('span');
      pill.className = 'related-blogs-tag';
      if (currentTagSet.has(tag.toLowerCase())) {
        pill.classList.add('related-blogs-tag-match');
      }
      pill.textContent = tag;
      tagsContainer.append(pill);
    });
    body.append(tagsContainer);
  }

  link.append(body);
  li.append(link);
  return li;
}

/**
 * Extracts blog post metadata by fetching and parsing an individual page's HTML.
 * @param {string} pathname Blog post pathname
 * @param {string} fallbackLastMod Fallback lastmod date string from sitemap
 * @returns {Promise<object|null>}
 */
async function fetchBlogPageMeta(pathname, fallbackLastMod) {
  try {
    const resp = await fetch(pathname);
    if (!resp.ok) return null;
    const html = await resp.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');

    const title = (
      doc.querySelector('meta[property="og:title"]')?.getAttribute('content')
      || doc.querySelector('main h1')?.textContent
      || doc.querySelector('title')?.textContent
      || ''
    ).trim();

    const description = (
      doc.querySelector('meta[name="description"]')?.getAttribute('content')
      || doc.querySelector('meta[property="og:description"]')?.getAttribute('content')
      || doc.querySelector('main p')?.textContent
      || ''
    ).trim();

    const ogImage = doc.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
    const bodyImg = doc.querySelector('main img')?.getAttribute('src') || '';
    const image = ogImage && !ogImage.includes('default-meta-image.png') ? ogImage : bodyImg;

    const tags = (
      doc.querySelector('meta[name="tags"]')?.getAttribute('content')
      || doc.querySelector('meta[name="keywords"]')?.getAttribute('content')
      || ''
    ).trim();

    const lastModified = resp.headers.get('last-modified') || fallbackLastMod || 0;

    return {
      path: pathname,
      title: title || pathname,
      description,
      image,
      tags,
      lastModified,
    };
  } catch {
    return null;
  }
}

/**
 * Discovers `/blogs/` articles via `/sitemap.xml`.
 * @param {string} currentPath Normalized current page pathname
 * @returns {Promise<Array<object>>}
 */
async function fetchBlogsFromSitemap(currentPath) {
  try {
    const resp = await fetch('/sitemap.xml');
    if (!resp.ok) return [];
    const xml = await resp.text();
    const urlBlocks = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1]);
    const candidates = urlBlocks
      .map((blockXml) => {
        const loc = blockXml.match(/<loc>(.*?)<\/loc>/)?.[1]?.trim();
        const lastmod = blockXml.match(/<lastmod>(.*?)<\/lastmod>/)?.[1]?.trim() || '';
        if (!loc) return null;
        try {
          const path = normalizePath(new URL(loc, window.location.origin).pathname);
          if (!path.startsWith('/blogs/') || path === '/blogs/index' || path === currentPath) {
            return null;
          }
          return { path, lastmod };
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => parseLastModified(b.lastmod) - parseLastModified(a.lastmod))
      .slice(0, SITEMAP_FETCH_LIMIT);

    const entries = await Promise.all(
      candidates.map(({ path, lastmod }) => fetchBlogPageMeta(path, lastmod)),
    );
    return entries.filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Decorates the related-blogs block.
 * @param {Element} block The related-blogs block element
 */
export default async function decorate(block) {
  const { indexPath, maxCards } = parseBlockOptions(block);
  const currentPath = normalizePath(window.location.pathname);

  let entries = [];
  if (indexPath) {
    try {
      const resp = await fetch(indexPath);
      if (resp.ok) {
        const json = await resp.json();
        entries = Array.isArray(json.data) ? json.data : [];
      }
    } catch {
      entries = [];
    }
  } else {
    entries = await fetchBlogsFromSitemap(currentPath);
  }

  if (!entries.length) {
    removeBlockCleanly(block);
    return;
  }

  const currentTags = parseTags(getMetadata('tags') || getMetadata('keywords'));
  const currentTagSet = new Set(currentTags.map((tag) => tag.toLowerCase()));

  const ranked = entries
    .filter((entry) => {
      if (!entry?.path) return false;
      const entryPath = normalizePath(entry.path);
      return entryPath !== currentPath && entryPath !== '/blogs' && entryPath !== '/blogs/index';
    })
    .map((entry) => {
      const entryTags = parseTags(entry.tags);
      const matchCount = entryTags.reduce(
        (count, tag) => (currentTagSet.has(tag.toLowerCase()) ? count + 1 : count),
        0,
      );
      return {
        entry,
        matchCount,
        lastModified: parseLastModified(entry.lastModified),
      };
    })
    .sort((a, b) => (b.matchCount - a.matchCount) || (b.lastModified - a.lastModified))
    .slice(0, maxCards);

  if (!ranked.length) {
    removeBlockCleanly(block);
    return;
  }

  block.textContent = '';

  const heading = document.createElement('h2');
  heading.className = 'related-blogs-heading';
  heading.textContent = 'Related Articles';

  const list = document.createElement('ul');
  list.className = 'related-blogs-list';
  ranked.forEach(({ entry }) => {
    list.append(createBlogCard(entry, currentTagSet));
  });

  block.append(heading, list);
}
