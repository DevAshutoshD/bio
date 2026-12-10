import { getMetadata } from '../../scripts/aem.js';
import { loadFragment } from '../fragment/fragment.js';
import {
  appendHighlightedText,
  fetchSearchIndex,
  filterSearchResults,
  hasSearchPage,
  parseSearchTerms,
} from '../../scripts/search.js';

// media query match that indicates mobile/tablet width
const isDesktop = window.matchMedia('(min-width: 900px)');

/**
 * Closes the open nav dropdown (desktop) or the nav menu (mobile) on Escape
 * @param {KeyboardEvent} e keydown event
 */
function closeOnEscape(e) {
  if (e.code === 'Escape') {
    const nav = document.getElementById('nav');
    const navSections = nav.querySelector('.nav-sections');
    if (!navSections) return;
    const navSectionExpanded = navSections.querySelector('[aria-expanded="true"]');
    if (navSectionExpanded && isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleAllNavSections(navSections);
      navSectionExpanded.focus();
    } else if (!isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleMenu(nav, navSections);
      nav.querySelector('button').focus();
    }
  }
}

/**
 * Closes the open nav dropdown (desktop) or the nav menu (mobile) when focus leaves the nav
 * @param {FocusEvent} e focusout event
 */
function closeOnFocusLost(e) {
  const nav = e.currentTarget;
  if (!nav.contains(e.relatedTarget)) {
    const navSections = nav.querySelector('.nav-sections');
    if (!navSections) return;
    const navSectionExpanded = navSections.querySelector('[aria-expanded="true"]');
    if (navSectionExpanded && isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleAllNavSections(navSections, false);
    } else if (!isDesktop.matches) {
      // eslint-disable-next-line no-use-before-define
      toggleMenu(nav, navSections, false);
    }
  }
}

/**
 * Toggles all nav sections
 * @param {Element} sections The container element
 * @param {Boolean|string} expanded Whether the element should be expanded or collapsed
 */
function toggleAllNavSections(sections, expanded = false) {
  if (!sections) return;
  sections.querySelectorAll('.nav-drop > button').forEach((button) => {
    button.setAttribute('aria-expanded', expanded);
  });
}

/**
 * Toggles the entire nav
 * @param {Element} nav The container element
 * @param {Element} navSections The nav sections within the container element
 * @param {*} forceExpanded Optional param to force nav expand behavior when not null
 */
function toggleMenu(nav, navSections, forceExpanded = null) {
  const expanded = forceExpanded !== null ? !forceExpanded : nav.getAttribute('aria-expanded') === 'true';
  const button = nav.querySelector('.nav-hamburger button');
  document.body.style.overflowY = (expanded || isDesktop.matches) ? '' : 'hidden';
  // the desktop nav is always expanded, so aria-expanded only applies to the mobile menu
  if (isDesktop.matches) nav.removeAttribute('aria-expanded');
  else nav.setAttribute('aria-expanded', expanded ? 'false' : 'true');
  toggleAllNavSections(navSections, expanded || isDesktop.matches ? 'false' : 'true');
  button.setAttribute('aria-label', expanded ? 'Open navigation' : 'Close navigation');

  // enable menu collapse on escape keypress
  if (!expanded || isDesktop.matches) {
    // collapse menu on escape press
    window.addEventListener('keydown', closeOnEscape);
    // collapse menu on focus lost
    nav.addEventListener('focusout', closeOnFocusLost);
  } else {
    window.removeEventListener('keydown', closeOnEscape);
    nav.removeEventListener('focusout', closeOnFocusLost);
  }
}

/**
 * Renders live search results inside the header search panel.
 * @param {HTMLElement} resultsEl Results list element
 * @param {HTMLElement} statusEl Status text element
 * @param {Array<object>} matches Matching search entries
 * @param {string} query Current search query
 */
function renderHeaderResults(resultsEl, statusEl, matches, query) {
  resultsEl.textContent = '';
  const trimmed = query.trim();
  if (!trimmed) {
    statusEl.textContent = '';
    return;
  }

  if (!matches.length) {
    statusEl.textContent = `No results found for "${trimmed}".`;
    return;
  }

  const label = matches.length === 1 ? 'result' : 'results';
  statusEl.textContent = `${matches.length} ${label} for "${trimmed}"`;
  const terms = parseSearchTerms(trimmed);

  matches.slice(0, 8).forEach((match) => {
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href = match.path || '/';

    const title = document.createElement('span');
    title.className = 'nav-search-result-title';
    appendHighlightedText(title, match.title || match.path, terms);
    link.append(title);

    if (match.description) {
      const desc = document.createElement('span');
      desc.className = 'nav-search-result-desc';
      appendHighlightedText(desc, match.description, terms);
      link.append(desc);
    }

    li.append(link);
    resultsEl.append(li);
  });
}

/**
 * Wires interactive site search into the `.nav-tools` search icon.
 * @param {HTMLElement} nav The `<nav>` element
 * @param {HTMLElement} navWrapper The `.nav-wrapper` element
 * @param {HTMLElement|null} navSections The `.nav-sections` element
 */
function setupHeaderSearch(nav, navWrapper, navSections) {
  const navTools = nav.querySelector('.nav-tools');
  const searchIcon = navTools?.querySelector('.icon-search');
  if (!navTools || !searchIcon) return;

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'nav-search-button';
  trigger.setAttribute('aria-label', 'Open search');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', 'nav-search-panel');

  const iconHost = searchIcon.closest('a, p') || searchIcon;
  trigger.append(searchIcon);
  iconHost.replaceWith(trigger);

  const panel = document.createElement('div');
  panel.id = 'nav-search-panel';
  panel.className = 'nav-search-panel';
  panel.hidden = true;

  const panelInner = document.createElement('div');
  panelInner.className = 'nav-search-panel-inner';

  const form = document.createElement('form');
  form.className = 'nav-search-form';
  form.setAttribute('role', 'search');

  const input = document.createElement('input');
  input.type = 'search';
  input.className = 'nav-search-input';
  input.name = 'q';
  input.placeholder = 'Search...';
  input.setAttribute('aria-label', 'Search');

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'nav-search-submit';
  submitBtn.textContent = 'Search';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'nav-search-close';
  closeBtn.setAttribute('aria-label', 'Close search');
  closeBtn.textContent = '\u00d7';

  form.append(input, submitBtn, closeBtn);

  const status = document.createElement('p');
  status.className = 'nav-search-status';
  status.setAttribute('aria-live', 'polite');

  const results = document.createElement('ul');
  results.className = 'nav-search-results';

  panelInner.append(form, status, results);
  panel.append(panelInner);
  navWrapper.append(panel);

  const runSearch = async (query) => {
    const trimmed = query.trim();
    if (!trimmed) {
      renderHeaderResults(results, status, [], '');
      return;
    }
    status.textContent = 'Searching...';
    const entries = await fetchSearchIndex();
    const matches = filterSearchResults(entries, trimmed);
    renderHeaderResults(results, status, matches, trimmed);
  };

  const setOpen = (open, returnFocus = false) => {
    panel.hidden = !open;
    trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    trigger.setAttribute('aria-label', open ? 'Close search' : 'Open search');
    if (open) {
      toggleAllNavSections(navSections, false);
      fetchSearchIndex();
      input.focus();
    } else if (returnFocus) {
      trigger.focus();
    }
  };

  trigger.addEventListener('click', () => {
    setOpen(panel.hidden);
  });

  closeBtn.addEventListener('click', () => {
    setOpen(false, true);
  });

  let debounceTimer;
  input.addEventListener('input', () => {
    window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      runSearch(input.value);
    }, 120);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const trimmed = input.value.trim();
    if (!trimmed) return;
    if (await hasSearchPage()) {
      window.location.href = `/search?q=${encodeURIComponent(trimmed)}`;
      return;
    }
    window.clearTimeout(debounceTimer);
    await runSearch(trimmed);
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && !panel.hidden) {
      setOpen(false, true);
    }
  });

  document.addEventListener('click', (e) => {
    if (!panel.hidden && !navWrapper.contains(e.target)) {
      setOpen(false);
    }
  });
}

/**
 * loads and decorates the header, mainly the nav
 * @param {Element} block The header block element
 */
export default async function decorate(block) {
  // load nav as fragment
  const navMeta = getMetadata('nav');
  const navPath = navMeta ? new URL(navMeta, window.location).pathname : '/nav';
  const fragment = await loadFragment(navPath);

  // decorate nav DOM
  block.textContent = '';
  const nav = document.createElement('nav');
  nav.id = 'nav';
  while (fragment.firstElementChild) nav.append(fragment.firstElementChild);

  const classes = ['brand', 'sections', 'tools'];
  classes.forEach((c, i) => {
    const section = nav.children[i];
    if (section) section.classList.add(`nav-${c}`);
  });

  const navBrand = nav.querySelector('.nav-brand');
  const brandLink = navBrand.querySelector('.button');
  if (brandLink) {
    brandLink.className = '';
    brandLink.closest('.button-container').className = '';
  }

  const navSections = nav.querySelector('.nav-sections');
  if (navSections) {
    navSections.querySelectorAll(':scope .default-content-wrapper > ul > li').forEach((navSection) => {
      const subList = navSection.querySelector(':scope > ul');
      if (!subList) return;
      navSection.classList.add('nav-drop');
      // wrap the dropdown label in a button so it is announced as expandable
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-expanded', false);
      [...navSection.childNodes].forEach((node) => {
        if (node !== subList) button.append(node);
      });
      navSection.prepend(button);
      button.addEventListener('click', () => {
        const expanded = button.getAttribute('aria-expanded') === 'true';
        if (isDesktop.matches) {
          button.focus();
          toggleAllNavSections(navSections);
        }
        button.setAttribute('aria-expanded', !expanded);
      });
    });
  }

  // hamburger for mobile
  const hamburger = document.createElement('div');
  hamburger.classList.add('nav-hamburger');
  hamburger.innerHTML = `<button type="button" aria-controls="nav" aria-label="Open navigation">
      <span class="nav-hamburger-icon"></span>
    </button>`;
  hamburger.addEventListener('click', () => toggleMenu(nav, navSections));
  nav.prepend(hamburger);
  nav.setAttribute('aria-expanded', 'false');
  // prevent mobile nav behavior on window resize
  toggleMenu(nav, navSections, isDesktop.matches);
  isDesktop.addEventListener('change', () => toggleMenu(nav, navSections, isDesktop.matches));

  const navWrapper = document.createElement('div');
  navWrapper.className = 'nav-wrapper';
  navWrapper.append(nav);
  block.append(navWrapper);

  setupHeaderSearch(nav, navWrapper, navSections);
}
