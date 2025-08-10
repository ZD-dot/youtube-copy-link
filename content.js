// content.js — improved YouTube copy-link button
(function () {
  'use strict';

  // ---- Config ----
  const BUTTON_CLASS = 'ycl-copy-btn';
  const PROCESSED_ATTR = 'data-ycl-processed';
  const DEBOUNCE_MS = 250;

  // ---- Toast ----
  function ensureToast() {
    if (document.getElementById('ycl-toast')) return;
    const t = document.createElement('div');
    t.id = 'ycl-toast';
    document.documentElement.appendChild(t);
  }
  function showToast(message = 'Link copied to clipboard', duration = 1400) {
    ensureToast();
    const t = document.getElementById('ycl-toast');
    t.textContent = message;
    t.classList.add('show');
    clearTimeout(t._ycl_to);
    t._ycl_to = setTimeout(() => t.classList.remove('show'), duration);
  }

  // ---- Helpers: extract video id and build short url ----
  function normalizeUrl(href) {
    try { return new URL(href, location.href).toString(); }
    catch (e) { return null; }
  }

  function getVideoIdFromHref(href) {
    if (!href) return null;
    // turn relative into absolute for parsing
    const abs = normalizeUrl(href);
    if (!abs) return null;
    try {
      const u = new URL(abs);
      // watch?v=
      if (u.searchParams.has('v')) return u.searchParams.get('v');
      // youtu.be/ID
      const host = u.hostname.toLowerCase();
      if (host === 'youtu.be') {
        const p = u.pathname.split('/').filter(Boolean);
        if (p.length) return p[0];
      }
      // /shorts/ID or /shorts/ID/...
      const m = u.pathname.match(/\/shorts\/([^\/\?\&]+)/);
      if (m) return m[1];
      return null;
    } catch (err) {
      return null;
    }
  }

  function buildShareUrlFromId(id) {
    return id ? `https://youtu.be/${id}` : null;
  }

  // ---- Copy helper (clipboard API with fallback) ----
  async function copyText(text) {
    if (!text) return Promise.reject('no text');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    // fallback
    return new Promise((resolve, reject) => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try {
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject('execCommand failed');
      } catch (e) {
        document.body.removeChild(ta);
        reject(e);
      }
    });
  }

  // ---- Main injection logic ----
  const processedIds = new Set();

  function createButtonForVideo(videoId, container) {
    if (!videoId || !container) return null;
    // avoid duplicates
    if (container.querySelector(`.${BUTTON_CLASS}`)) return null;

    const btn = document.createElement('button');
    btn.className = BUTTON_CLASS;
    btn.type = 'button';
    btn.title = 'Copy video link';
    btn.setAttribute('aria-label', 'Copy video link');
    btn.textContent = 'Copy';

    // Click behavior: stop propagation so thumbnail preview/click doesn't trigger,
    // but don't call preventDefault so other page behaviour isn't broken.
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const url = buildShareUrlFromId(videoId);
      copyText(url).then(() => showToast('Link copied')).catch(() => showToast('Copy failed'));
    });

    // Add the button into a sensible overlay spot.
    // Prefer thumbnail overlay renderer if present (keeps layout consistent)
    const overlay = container.querySelector('ytd-thumbnail-overlay-toggle-button-renderer, ytd-thumbnail-overlay-time-status-renderer') || container;
    if (!overlay.classList.contains('ycl-relative')) {
      overlay.classList.add('ycl-relative');
    }
    overlay.appendChild(btn);
    return btn;
  }

  function addCopyButtons(root = document) {
    // Look for anchors that point to videos (watch / shorts / youtu.be)
    // We avoid scanning extremely broad subtrees; scanning the whole document is acceptable here but debounced.
    const anchors = (root.querySelectorAll && root.querySelectorAll('a#thumbnail[href], a[href*="/watch"], a[href*="/shorts/"], a[href*="youtu.be/"]')) || [];
    anchors.forEach(a => {
      try {
        // some anchors may be inside our own toast or extension UI — skip those
        if (a.closest && a.closest('#ycl-toast')) return;
        const href = a.getAttribute('href') || a.href;
        const id = getVideoIdFromHref(href);
        if (!id) return;

        // If we've already processed this video id globally, still allow separate button if container is new.
        // But don't create more than one button per container.
        const container = a.closest('ytd-thumbnail') || a.closest('ytd-grid-video-renderer') || a.closest('ytd-video-renderer') || a.closest('ytd-rich-item-renderer') || a.closest('ytd-reel-video-renderer') || a.parentElement;
        if (!container) return;

        // mark container so we don't re-scan it heavily
        if (container.hasAttribute(PROCESSED_ATTR)) {
          // already processed that container
          return;
        }

        createButtonForVideo(id, container);
        container.setAttribute(PROCESSED_ATTR, 'true');
        processedIds.add(id);
      } catch (err) {
        // swallow errors per-item to keep observer alive
      }
    });

    // Also handle current watch page (video player) — canonical or meta url
    try {
      const canonical = document.querySelector('link[rel="canonical"]');
      if (canonical) {
        const id = getVideoIdFromHref(canonical.href);
        if (id && !document.body.hasAttribute('data-ycl-player')) {
          // try to place button near player controls (watch page)
          const player = document.querySelector('.html5-video-player, ytd-player') || document.querySelector('#movie_player');
          if (player && !player.querySelector(`.${BUTTON_CLASS}`)) {
            const btn = document.createElement('button');
            btn.className = BUTTON_CLASS;
            btn.type = 'button';
            btn.title = 'Copy video link';
            btn.setAttribute('aria-label', 'Copy video link');
            btn.textContent = 'Copy';
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              const url = buildShareUrlFromId(id);
              copyText(url).then(() => showToast('Link copied')).catch(() => showToast('Copy failed'));
            });
            if (!player.classList.contains('ycl-relative')) player.classList.add('ycl-relative');
            player.appendChild(btn);
            document.body.setAttribute('data-ycl-player', 'true');
          }
        }
      }
    } catch (err) {}
  }

  // ---- Debounced observer runner ----
  let debounceTo = null;
  function scheduleScan() {
    if (debounceTo) clearTimeout(debounceTo);
    debounceTo = setTimeout(() => {
      addCopyButtons(document);
      debounceTo = null;
    }, DEBOUNCE_MS);
  }

  // initial pass
  addCopyButtons(document);

  // MutationObserver for dynamic content
  const mo = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.addedNodes && m.addedNodes.length) {
        scheduleScan();
        break;
      }
    }
  });
  mo.observe(document.documentElement || document.body, { childList: true, subtree: true });

  // SPA navigation: dispatchable locationchange event
  (function () {
    const _push = history.pushState;
    history.pushState = function () {
      _push.apply(this, arguments);
      window.dispatchEvent(new Event('locationchange'));
    };
    const _replace = history.replaceState;
    history.replaceState = function () {
      _replace.apply(this, arguments);
      window.dispatchEvent(new Event('locationchange'));
    };
    window.addEventListener('popstate', () => window.dispatchEvent(new Event('locationchange')));
  })();

  window.addEventListener('locationchange', () => {
    // small delay because YT often changes content after history update
    setTimeout(() => addCopyButtons(document), 350);
  });

  // YouTube custom navigation event fallback
  window.addEventListener('yt-navigate-finish', () => setTimeout(() => addCopyButtons(document), 250));

})();
