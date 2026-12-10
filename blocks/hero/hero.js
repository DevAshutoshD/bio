function isGifUrl(src) {
  if (!src) return false;
  try {
    return new URL(src, window.location.href).pathname.toLowerCase().endsWith('.gif');
  } catch {
    return src.toLowerCase().includes('.gif');
  }
}

function withFormat(urlStr, format) {
  const parsed = new URL(urlStr, window.location.href);
  parsed.searchParams.set('format', format);
  return parsed.href;
}

function getAnimatedGifUrl(picture, img) {
  const gifSources = [...picture.querySelectorAll('source[type="image/gif"]')];
  const matchingSource = gifSources.find((s) => !s.media || window.matchMedia(s.media).matches);
  const rawUrl = matchingSource
    ? matchingSource.srcset.split(',')[0].trim().split(/\s+/)[0]
    : img.src;
  return withFormat(rawUrl, 'gif');
}

function scheduleAnimatedGifSwap(picture, img, gifUrl) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const startSwap = () => {
    window.setTimeout(() => {
      const preloader = new Image();
      preloader.decoding = 'async';
      preloader.addEventListener('load', () => {
        picture.querySelectorAll('source').forEach((src) => src.remove());
        img.src = gifUrl;
      }, { once: true });
      preloader.src = gifUrl;
    }, 3000);
  };

  if (document.readyState === 'complete') {
    startSwap();
  } else {
    window.addEventListener('load', startSwap, { once: true });
  }
}

function optimizeHeroPicture(picture) {
  const img = picture.querySelector('img');
  if (!img) return;

  img.loading = 'eager';
  img.setAttribute('fetchpriority', 'high');

  if (!isGifUrl(img.src)) return;

  const gifUrl = getAnimatedGifUrl(picture, img);

  picture.querySelectorAll('source[type="image/webp"]').forEach((src) => src.remove());
  picture.querySelectorAll('source').forEach((src) => {
    src.type = 'image/jpeg';
    if (src.srcset) {
      src.srcset = src.srcset
        .split(',')
        .map((entry) => {
          const [url, descriptor] = entry.trim().split(/\s+/);
          const updated = withFormat(url, 'pjpg');
          return descriptor ? `${updated} ${descriptor}` : updated;
        })
        .join(', ');
    }
  });
  img.src = withFormat(img.src, 'pjpg');

  scheduleAnimatedGifSwap(picture, img, gifUrl);
}

export default function decorate(block) {
  const rows = [...block.children];
  if (!rows.length) return;

  const picture = block.querySelector('picture');
  const contentWrapper = document.createElement('div');
  contentWrapper.className = 'hero-content';

  // Move all non-picture content into the centered content wrapper
  rows.forEach((row) => {
    [...row.children].forEach((col) => {
      [...col.children].forEach((el) => {
        if (!el.querySelector('picture') && el.tagName !== 'PICTURE') {
          contentWrapper.append(el);
        }
      });
    });
  });

  // Group all CTA links into a dedicated action container
  const links = [...contentWrapper.querySelectorAll('a')];
  if (links.length) {
    const actionsWrapper = document.createElement('div');
    actionsWrapper.className = 'hero-actions';

    links.forEach((link, index) => {
      const parentP = link.closest('p');
      link.classList.add('hero-btn');
      link.classList.add(index === 0 ? 'hero-btn-primary' : 'hero-btn-secondary');
      actionsWrapper.append(link);

      // Clean up empty <p> tags left behind after moving links
      if (parentP && !parentP.textContent.trim()) {
        parentP.remove();
      }
    });

    contentWrapper.append(actionsWrapper);
  }

  // Rebuild block DOM cleanly
  block.textContent = '';

  if (picture) {
    optimizeHeroPicture(picture);
    const bgWrapper = document.createElement('div');
    bgWrapper.className = 'hero-bg';
    bgWrapper.append(picture);
    block.append(bgWrapper);
  }

  block.append(contentWrapper);
}
