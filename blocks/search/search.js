import { createOptimizedPicture, decorateIcons } from '../../scripts/aem.js';
import {
  appendHighlightedText,
  fetchSearchIndex,
  filterSearchResults,
  parseSearchTerms,
} from '../../scripts/search.js';

/**
 * Renders a single search result list item.
 * @param {object} result Index entry
 * @param {Array<string>} terms Search terms for highlighting
 * @param {string} titleTag Heading tag name
 * @returns {HTMLLIElement}
 */
function renderResult(result, terms, titleTag) {
  const li = document.createElement('li');
  li.className = 'search-result';

  const link = document.createElement('a');
  link.href = result.path || '/';

  if (result.image && !result.image.includes('default-meta-image.png')) {
    const imgWrapper = document.createElement('div');
    imgWrapper.className = 'search-result-image';
    const pic = createOptimizedPicture(result.image, result.title || '', false, [{ width: '375' }]);
    imgWrapper.append(pic);
    link.append(imgWrapper);
  }

  const body = document.createElement('div');
  body.className = 'search-result-body';

  const title = document.createElement(titleTag);
  title.className = 'search-result-title';
  appendHighlightedText(title, result.title || result.path, terms);
  body.append(title);

  if (result.description) {
    const desc = document.createElement('p');
    desc.className = 'search-result-description';
    appendHighlightedText(desc, result.description, terms);
    body.append(desc);
  }

  const pathEl = document.createElement('span');
  pathEl.className = 'search-result-path';
  pathEl.textContent = result.path;
  body.append(pathEl);

  link.append(body);
  li.append(link);
  return li;
}

/**
 * Renders the search results list and status message.
 * @param {HTMLElement} resultsEl Results container
 * @param {HTMLElement} statusEl Live status element
 * @param {Array<object>} matches Matching index entries
 * @param {string} query Current search query
 * @param {string} titleTag Heading tag for result titles
 */
function renderResults(resultsEl, statusEl, matches, query, titleTag) {
  resultsEl.textContent = '';
  const trimmed = query.trim();

  if (!trimmed) {
    statusEl.textContent = '';
    return;
  }

  if (!matches.length) {
    statusEl.textContent = `No results found for "${trimmed}".`;
    const empty = document.createElement('li');
    empty.className = 'search-no-results';
    empty.textContent = 'Try different or fewer keywords.';
    resultsEl.append(empty);
    return;
  }

  const label = matches.length === 1 ? 'result' : 'results';
  statusEl.textContent = `${matches.length} ${label} for "${trimmed}"`;

  const terms = parseSearchTerms(trimmed);
  const fragment = document.createDocumentFragment();
  matches.forEach((match) => {
    fragment.append(renderResult(match, terms, titleTag));
  });
  resultsEl.append(fragment);
}

/**
 * Syncs the `?q=` URL parameter without adding browser history entries per keystroke.
 * @param {string} query Search query
 */
function updateQueryParam(query) {
  const url = new URL(window.location.href);
  const trimmed = query.trim();
  if (trimmed) {
    url.searchParams.set('q', trimmed);
  } else {
    url.searchParams.delete('q');
  }
  window.history.replaceState({}, '', url);
}

/**
 * Decorates the search block.
 * @param {Element} block The search block element
 */
export default async function decorate(block) {
  const sourceLink = block.querySelector('a[href]');
  const source = sourceLink ? new URL(sourceLink.href, window.location.origin).pathname : '/query-index.json';
  const titleTag = document.querySelector('main h1') ? 'h2' : 'h1';
  const resultTitleTag = titleTag === 'h1' ? 'h2' : 'h3';

  block.textContent = '';

  const form = document.createElement('form');
  form.className = 'search-box';
  form.setAttribute('role', 'search');

  const icon = document.createElement('span');
  icon.className = 'icon icon-search';

  const input = document.createElement('input');
  input.type = 'search';
  input.className = 'search-input';
  input.name = 'q';
  input.placeholder = 'Search...';
  input.setAttribute('aria-label', 'Search');

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'search-clear';
  clearBtn.setAttribute('aria-label', 'Clear search');
  clearBtn.textContent = '\u00d7';
  clearBtn.hidden = true;

  form.append(icon, input, clearBtn);

  const status = document.createElement('p');
  status.className = 'search-status';
  status.setAttribute('aria-live', 'polite');

  const results = document.createElement('ul');
  results.className = 'search-results';

  block.append(form, status, results);
  decorateIcons(block);

  const executeSearch = async (query) => {
    const trimmed = query.trim();
    clearBtn.hidden = !trimmed;
    updateQueryParam(trimmed);

    if (!trimmed) {
      renderResults(results, status, [], '', resultTitleTag);
      return;
    }

    status.textContent = 'Searching...';
    const entries = await fetchSearchIndex(source);
    const matches = filterSearchResults(entries, trimmed);
    renderResults(results, status, matches, trimmed, resultTitleTag);
  };

  let debounceTimer;
  input.addEventListener('input', () => {
    clearBtn.hidden = !input.value.trim();
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      executeSearch(input.value);
    }, 150);
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    window.clearTimeout(debounceTimer);
    executeSearch(input.value);
  });

  clearBtn.addEventListener('click', () => {
    input.value = '';
    executeSearch('');
    input.focus();
  });

  const initialQuery = new URLSearchParams(window.location.search).get('q') || '';
  if (initialQuery) {
    input.value = initialQuery;
    await executeSearch(initialQuery);
  }
}
