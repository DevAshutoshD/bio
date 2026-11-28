export default function decorate(block) {
  const rows = [...block.children];
  const picture = block.querySelector('picture');
  const contentWrapper = document.createElement('div');
  if (!rows.length) return; if (picture) {
    const img = picture.querySelector('img');
    // Strip WebP <source> overrides if the authored asset is a GIF
    if (img && img.src.includes('.gif')) {
      picture.querySelectorAll('source').forEach((src) => src.remove());
    }

    const bgWrapper = document.createElement('div');
    bgWrapper.className = 'hero-bg';
    bgWrapper.append(picture);
    block.append(bgWrapper);
  }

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
    const bgWrapper = document.createElement('div');
    bgWrapper.className = 'hero-bg';
    bgWrapper.append(picture);
    block.append(bgWrapper);
  }

  block.append(contentWrapper);
}
