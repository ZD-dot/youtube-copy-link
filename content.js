(function() {
  'use strict';

  // Create and append a toast container to show "Copied!" messages
  function ensureToast() {
    if (document.getElementById('ycl-toast')) return;
    const t = document.createElement('div');
    t.id = 'ycl-toast';
    document.documentElement.appendChild(t);
  }

  function showToast(message = 'Copied to clipboard', duration = 1500) {
    ensureToast();
    const t = document.getElementById('ycl-toast');
    t.textContent = message;
    t.classList.add('show');
    clearTimeout(t._ycl_to);
    t._ycl_to = setTimeout(() => {
      t.classList.remove('show');
    }, duration);
  }

  // Convert possibly relative href to absolute URL
  function toAbsolute(href) {
    try {
      return new URL(href, location.href).toString();
    } catch (err) {
      return null;
    }
  }

  // Main add function
  function addCopyButtons(root = document) {
    // selectors for various video thumbnail/player types
    const nodes = [];

    // Normal thumbnails (grid/search/watch-side)
    root.querySelectorAll('ytd-thumbnail:not([data-copy-btn])').forEach(n => nodes.push(n));
    // Shorts preview tiles
    root.querySelectorAll('ytd-reel-video-renderer:not([data-copy-btn])').forEach(n => nodes.push(n));
    // Shorts inside shelf or other containers that use a different structure
    root.querySelectorAll('a[href*="/shorts/"]:not([data-copy-btn-anchor])').forEach(a => {
      // mark anchor to avoid duplicate processing
      a.setAttribute('data-copy-btn-anchor', 'true');
      const parent = a.closest('ytd-reel-video-renderer') || a.closest('ytd-grid-video-renderer') || a.parentElement;
      if (parent && !parent.hasAttribute('data-copy-btn')) nodes.push(parent);
    });

    // Currently playing video: html5 player
    document.querySelectorAll('.html5-video-player:not([data-copy-btn])').forEach(n => nodes.push(n));

    nodes.forEach(container => {
      try {
        if (!container) return;
        // Avoid injecting into extension UI or our own toast
        if (container.closest && container.closest('#ycl-toast')) return;

        // Try to find best link source
        let anchor = container.querySelector('a#thumbnail') ||
                     container.querySelector('a[href*="/watch"]') ||
                     container.querySelector('a[href*="/shorts/"]');

        // If this is the video player (no anchor inside), use canonical link
        if (!anchor && container.classList && container.classList.contains('html5-video-player')) {
          anchor = document.querySelector('link[rel="canonical"]');
        }

        if (!anchor) return;
        const rawHref = anchor.getAttribute('href') || anchor.href;
        const videoUrl = toAbsolute(rawHref);
        if (!videoUrl) return;

        // Create button
        const button = document.createElement('button');
        button.className = 'copy-btn';
        button.type = 'button';
        button.textContent = 'Copy Link';
        button.setAttribute('aria-label', 'Copy video link');

        // Prevent YouTube's hover preview from triggering when pointer is over the button
        const stopHover = (e) => { e.stopPropagation(); };
        button.addEventListener('mouseenter', stopHover, {capture: true});
        button.addEventListener('mouseover', stopHover, {capture: true});
        // Also prevent pointerdown/up/click from bubbling to underlying thumbnails/links
        ['pointerdown','pointerup','click'].forEach(evt => {
          button.addEventListener(evt, (e) => {
            e.stopPropagation();
            // prevent default so anchor doesn't receive it
            e.preventDefault();
          }, {capture: true});
        });

        // Click handler copies the link and shows toast
        button.addEventListener('click', (e) => {
          e.stopPropagation();
          e.preventDefault();
          navigator.clipboard.writeText(videoUrl).then(() => {
            showToast('Link copied to clipboard');
          }).catch(() => {
            showToast('Failed to copy');
          });
        });

        // Ensure container can position the button
        // Don't override existing important positioning unless necessary
        if (!container.classList.contains('ycl-relative')) {
          container.classList.add('ycl-relative');
        }

        // append if not already present
        container.appendChild(button);
        container.setAttribute('data-copy-btn', 'true');
      } catch (err) {
        // swallow per-item errors to avoid breaking observer
        // console.error('ycl inject error', err);
      }
    });
  }

  // Initial pass
  addCopyButtons(document);

  // Observe dynamic content
  const mo = new MutationObserver((mutations) => {
    // Only run add function when nodes are added
    let touched = false;
    for (const m of mutations) {
      if (m.addedNodes && m.addedNodes.length) {
        touched = true;
        break;
      }
    }
    if (touched) addCopyButtons(document);
  });

  mo.observe(document.documentElement || document.body, { childList: true, subtree: true });

  // Also re-run on navigation within SPA
  window.addEventListener('yt-navigate-finish', () => addCopyButtons(document));
  // fallback for other navigation events
  window.addEventListener('popstate', () => setTimeout(() => addCopyButtons(document), 300));
})();
