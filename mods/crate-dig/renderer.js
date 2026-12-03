'use strict';

// Qobuz Mods — Crate Dig (renderer mod).
//
// Adds a "Crate dig" button to the Albums toolbar. It opens a shuffled,
// one-album-at-a-time browser backed by Qobuz's own local library database.
// Clicking the cover dispatches the same Redux action Qobuz's native play
// button uses.

(() => {
  if (window.__qobuzModsCrateDigInstalled) return;
  const api = window.__qobuzModsRenderer;
  if (!api) {
    // eslint-disable-next-line no-console
    console.error('[qobuz-mods] crate-dig: renderer bridge missing');
    return;
  }
  window.__qobuzModsCrateDigInstalled = true;

  const { ipcRenderer } = api;
  const PREFIX = 'qobuz-mods-crate-dig';
  const ROUTE = '/user-library/releases';
  const PENDING_PLAY_KEY = 'qobuz-mods:crate-dig:pending-play';
  const DB = {
    collections: 'synchronizedCollection-getCollections',
    items: 'synchronizedCollection-getCollectionsItems',
  };

  const state = {
    open: false,
    openSeq: 0,
    loading: false,
    error: '',
    albums: [],
    loadedAt: 0,
    deck: [],
    index: 0,
    animTimer: 0,
    store: null,
    history: null,
    historyListening: false,
  };

  const ui = {
    button: null,
    overlay: null,
    modal: null,
    count: null,
    loading: null,
    error: null,
    errorText: null,
    retry: null,
    empty: null,
    album: null,
    stack: null,
    coverButton: null,
    cover: null,
    back1Card: null,
    back1Cover: null,
    back2Card: null,
    back2Cover: null,
    info: null,
    title: null,
    artist: null,
    meta: null,
    metaText: null,
    hiRes: null,
    prev: null,
    next: null,
    nextIcon: null,
  };

  const ICONS = {
    crate: `
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="2.4" y="2.4" width="11.2" height="11.2" rx="2.2" stroke="currentColor" stroke-width="1.2"/>
        <path d="M5.2 5.6h5.6M5.2 8h5.6M5.2 10.4h3.6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>
      </svg>`,
    arrowLeft: `
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M12.2 4.8 7 10l5.2 5.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`,
    arrowRight: `
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M7.8 4.8 13 10l-5.2 5.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`,
    shuffle: `
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M4 5.5h2.2c2.5 0 3.1 9 5.6 9H16" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <path d="m13.6 12 2.4 2.5-2.4 2.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M4 14.5h2.2c1 0 1.5-2 2.1-4.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <path d="m13.6 3 2.4 2.5-2.4 2.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`,
    play: `
      <svg width="28" height="28" viewBox="0 0 28 28" fill="currentColor" aria-hidden="true">
        <path d="M10.5 7.8a1 1 0 0 1 1.5-.87l8 5.2a1 1 0 0 1 0 1.74l-8 5.2a1 1 0 0 1-1.5-.87V7.8Z"/>
      </svg>`,
  };

  const css = `
    .${PREFIX}-toolbar-button {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      height: 32px;
      padding: 0 12px;
      border: 1px solid var(--token-color-separator-secondary, #424242);
      border-radius: 999px;
      background: transparent;
      color: var(--token-text-secondary, #bdbdbd);
      font: 600 12px/1 "QobuzSans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      cursor: pointer;
      white-space: nowrap;
      -webkit-app-region: no-drag;
      transition: background .15s, color .15s, border-color .15s;
    }
    .${PREFIX}-toolbar-button:hover {
      background: var(--token-color-surface-layer-secondary, #323232);
      border-color: var(--token-color-separator-primary, #323232);
      color: var(--token-text-primary, #fff);
    }
    .${PREFIX}-toolbar-button:focus-visible {
      outline: 2px solid var(--token-color-accessibility-focus, #6cb8ff);
      outline-offset: 2px;
    }

    .${PREFIX}-overlay {
      position: fixed;
      inset: 0;
      z-index: 2147483000;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: rgba(0, 0, 0, .72);
      backdrop-filter: blur(9px);
      -webkit-app-region: no-drag;
      font-family: "QobuzSans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .${PREFIX}-overlay[hidden] { display: none; }

    .${PREFIX}-modal {
      width: min(470px, calc(100vw - 48px));
      max-height: calc(100vh - 48px);
      overflow: auto;
      padding: 22px;
      border: 1px solid var(--token-color-separator-secondary, #424242);
      border-radius: 18px;
      background: var(--token-color-surface-layer-primary, #242424);
      color: var(--token-text-primary, #fff);
      box-shadow: 0 30px 90px rgba(0, 0, 0, .65), 0 2px 10px rgba(0, 0, 0, .35);
      user-select: none;
    }
    .${PREFIX}-modal:focus { outline: none; }

    .${PREFIX}-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 18px;
    }
    .${PREFIX}-heading { min-width: 0; }
    .${PREFIX}-eyebrow {
      color: var(--token-text-accent, #ffcb74);
      font-size: 10px;
      font-weight: 700;
      letter-spacing: .14em;
      text-transform: uppercase;
    }
    .${PREFIX}-close {
      flex: 0 0 auto;
      width: 30px;
      height: 30px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--token-text-secondary, #bdbdbd);
      font-size: 22px;
      line-height: 1;
      cursor: pointer;
    }
    .${PREFIX}-close:hover {
      background: var(--token-color-surface-layer-secondary, #323232);
      color: var(--token-text-primary, #fff);
    }

    .${PREFIX}-body { min-height: min(290px, 36vh); }
    .${PREFIX}-loading,
    .${PREFIX}-empty,
    .${PREFIX}-error {
      display: flex;
      min-height: min(290px, 36vh);
      align-items: center;
      justify-content: center;
      flex-direction: column;
      gap: 14px;
      text-align: center;
      color: var(--token-text-secondary, #bdbdbd);
      font-size: 13px;
    }
    .${PREFIX}-loading[hidden],
    .${PREFIX}-empty[hidden],
    .${PREFIX}-error[hidden],
    .${PREFIX}-album[hidden] { display: none; }

    .${PREFIX}-spinner {
      width: 26px;
      height: 26px;
      border: 2px solid var(--token-color-surface-layer-tertiary, #424242);
      border-top-color: var(--token-text-accent, #ffcb74);
      border-radius: 50%;
      animation: ${PREFIX}-spin .8s linear infinite;
    }
    @keyframes ${PREFIX}-spin { to { transform: rotate(360deg); } }

    .${PREFIX}-error-text {
      max-width: 320px;
      color: var(--token-text-secondary, #bdbdbd);
      line-height: 1.4;
    }
    .${PREFIX}-retry {
      height: 32px;
      padding: 0 14px;
      border: 1px solid var(--token-color-separator-secondary, #424242);
      border-radius: 8px;
      background: transparent;
      color: var(--token-text-primary, #fff);
      font: 600 12px/1 "QobuzSans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      cursor: pointer;
    }
    .${PREFIX}-retry:hover { background: var(--token-color-surface-layer-secondary, #323232); }

    .${PREFIX}-album {
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .${PREFIX}-stack {
      --stack-offset-x: 10px;
      --stack-offset-y: 5px;
      position: relative;
      width: min(232px, 56vw, 32vh);
      aspect-ratio: 1;
      margin: 0;
      transform-origin: 50% 80%;
    }
    .${PREFIX}-card {
      position: absolute;
      inset: 0;
      border-radius: 10px;
      background: var(--token-color-surface-layer-secondary, #323232);
      transform-origin: 50% 80%;
      will-change: transform, opacity;
    }
    .${PREFIX}-card[hidden] { display: none; }
    .${PREFIX}-card-back2 {
      z-index: 1;
      opacity: .58;
      transform: translate(calc(var(--stack-offset-x) * -2), calc(var(--stack-offset-y) * 2)) rotate(var(--album-tilt, 0deg)) scale(.92);
      filter: brightness(.52) saturate(.85);
      box-shadow: 0 14px 30px rgba(0, 0, 0, .45);
      pointer-events: none;
    }
    .${PREFIX}-card-back1 {
      z-index: 2;
      opacity: .82;
      transform: translate(calc(var(--stack-offset-x) * -1), var(--stack-offset-y)) rotate(var(--album-tilt, 0deg)) scale(.96);
      filter: brightness(.7) saturate(.92);
      box-shadow: 0 18px 38px rgba(0, 0, 0, .5);
      pointer-events: none;
    }
    .${PREFIX}-cover-button {
      z-index: 3;
      display: block;
      width: 100%;
      height: 100%;
      padding: 0;
      overflow: hidden;
      border: 0;
      background: var(--token-color-surface-layer-secondary, #323232);
      transform: translateX(0) rotate(var(--album-tilt, 0deg)) scale(1);
      cursor: pointer;
      box-shadow: 0 24px 55px rgba(0, 0, 0, .55), 0 2px 8px rgba(0, 0, 0, .45);
      -webkit-app-region: no-drag;
    }
    .${PREFIX}-cover-button:focus-visible {
      outline: 2px solid var(--token-color-accessibility-focus, #6cb8ff);
      outline-offset: 4px;
    }
    .${PREFIX}-cover {
      display: block;
      width: 100%;
      height: 100%;
      border-radius: inherit;
      object-fit: cover;
    }
    .${PREFIX}-cover-play {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: inherit;
      background: rgba(0, 0, 0, .35);
      color: #fff;
      opacity: 0;
      transition: opacity .16s;
    }
    .${PREFIX}-cover-button:hover .${PREFIX}-cover-play,
    .${PREFIX}-cover-button:focus-visible .${PREFIX}-cover-play { opacity: 1; }

    .${PREFIX}-stack.${PREFIX}-advance .${PREFIX}-cover-button {
      animation: ${PREFIX}-current-advance 220ms cubic-bezier(.2, .8, .25, 1) both;
    }
    .${PREFIX}-stack.${PREFIX}-advance .${PREFIX}-card-back1 {
      animation: ${PREFIX}-back1-advance 220ms cubic-bezier(.2, .8, .25, 1) both;
    }
    .${PREFIX}-stack.${PREFIX}-advance .${PREFIX}-card-back2 {
      animation: ${PREFIX}-back2-advance 220ms cubic-bezier(.2, .8, .25, 1) both;
    }
    .${PREFIX}-stack.${PREFIX}-retreat .${PREFIX}-cover-button {
      animation: ${PREFIX}-current-retreat 220ms cubic-bezier(.2, .8, .25, 1) both;
    }
    .${PREFIX}-stack.${PREFIX}-retreat .${PREFIX}-card-back1 {
      animation: ${PREFIX}-back1-retreat 220ms cubic-bezier(.2, .8, .25, 1) both;
    }
    .${PREFIX}-stack.${PREFIX}-retreat .${PREFIX}-card-back2 {
      animation: ${PREFIX}-back2-retreat 220ms cubic-bezier(.2, .8, .25, 1) both;
    }
    .${PREFIX}-stack.${PREFIX}-appear .${PREFIX}-cover-button {
      animation: ${PREFIX}-current-appear 240ms cubic-bezier(.2, .8, .25, 1) both;
    }
    .${PREFIX}-stack.${PREFIX}-appear .${PREFIX}-card-back1 {
      animation: ${PREFIX}-back-appear 240ms ease-out both;
    }
    .${PREFIX}-stack.${PREFIX}-appear .${PREFIX}-card-back2 {
      animation: ${PREFIX}-back-appear 240ms ease-out 60ms both;
    }

    @keyframes ${PREFIX}-current-advance {
      from { opacity: .82; transform: translate(calc(var(--stack-offset-x) * -1), var(--stack-offset-y)) rotate(var(--album-tilt, 0deg)) scale(.96); }
      to { opacity: 1; transform: translateX(0) rotate(var(--album-tilt, 0deg)) scale(1); }
    }
    @keyframes ${PREFIX}-back1-advance {
      from { opacity: .58; transform: translate(calc(var(--stack-offset-x) * -2), calc(var(--stack-offset-y) * 2)) rotate(var(--album-tilt, 0deg)) scale(.92); filter: brightness(.52) saturate(.85); }
      to { opacity: .82; transform: translate(calc(var(--stack-offset-x) * -1), var(--stack-offset-y)) rotate(var(--album-tilt, 0deg)) scale(.96); filter: brightness(.7) saturate(.92); }
    }
    @keyframes ${PREFIX}-back2-advance {
      from { opacity: .2; transform: translate(calc(var(--stack-offset-x) * -3), calc(var(--stack-offset-y) * 3)) rotate(var(--album-tilt, 0deg)) scale(.88); }
      to { opacity: .58; transform: translate(calc(var(--stack-offset-x) * -2), calc(var(--stack-offset-y) * 2)) rotate(var(--album-tilt, 0deg)) scale(.92); }
    }
    @keyframes ${PREFIX}-current-retreat {
      from { opacity: .35; transform: translateX(8px) rotate(var(--album-tilt, 0deg)) scale(.97); }
      to { opacity: 1; transform: translateX(0) rotate(var(--album-tilt, 0deg)) scale(1); }
    }
    @keyframes ${PREFIX}-back1-retreat {
      from { opacity: 1; transform: translate(0, 0) rotate(var(--album-tilt, 0deg)) scale(1); filter: brightness(1); }
      to { opacity: .82; transform: translate(calc(var(--stack-offset-x) * -1), var(--stack-offset-y)) rotate(var(--album-tilt, 0deg)) scale(.96); filter: brightness(.7) saturate(.92); }
    }
    @keyframes ${PREFIX}-back2-retreat {
      from { opacity: .82; transform: translate(calc(var(--stack-offset-x) * -1), var(--stack-offset-y)) rotate(var(--album-tilt, 0deg)) scale(.96); filter: brightness(.7) saturate(.92); }
      to { opacity: .58; transform: translate(calc(var(--stack-offset-x) * -2), calc(var(--stack-offset-y) * 2)) rotate(var(--album-tilt, 0deg)) scale(.92); filter: brightness(.52) saturate(.85); }
    }
    @keyframes ${PREFIX}-current-appear {
      from { opacity: 0; transform: translateY(10px) rotate(var(--album-tilt, 0deg)) scale(.97); }
      to { opacity: 1; transform: translateX(0) rotate(var(--album-tilt, 0deg)) scale(1); }
    }
    @keyframes ${PREFIX}-back-appear {
      from { opacity: 0; }
    }

    @media (prefers-reduced-motion: reduce) {
      .${PREFIX}-stack.${PREFIX}-advance .${PREFIX}-cover-button,
      .${PREFIX}-stack.${PREFIX}-advance .${PREFIX}-card-back1,
      .${PREFIX}-stack.${PREFIX}-advance .${PREFIX}-card-back2,
      .${PREFIX}-stack.${PREFIX}-retreat .${PREFIX}-cover-button,
      .${PREFIX}-stack.${PREFIX}-retreat .${PREFIX}-card-back1,
      .${PREFIX}-stack.${PREFIX}-retreat .${PREFIX}-card-back2,
      .${PREFIX}-stack.${PREFIX}-appear .${PREFIX}-cover-button,
      .${PREFIX}-stack.${PREFIX}-appear .${PREFIX}-card-back1,
      .${PREFIX}-stack.${PREFIX}-appear .${PREFIX}-card-back2 { animation: none; }
    }

    .${PREFIX}-info {
      width: min(232px, 56vw, 32vh);
      margin-top: 14px;
      text-align: center;
    }
    .${PREFIX}-info.${PREFIX}-info-in {
      animation: ${PREFIX}-info-in 180ms ease-out both;
    }
    @keyframes ${PREFIX}-info-in {
      from { opacity: 0; transform: translateY(-4px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .${PREFIX}-album-title {
      overflow: hidden;
      color: var(--token-text-primary, #fff);
      font-size: 16px;
      font-weight: 650;
      line-height: 1.25;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .${PREFIX}-artist {
      overflow: hidden;
      margin-top: 3px;
      color: var(--token-text-secondary, #bdbdbd);
      font-size: 13px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .${PREFIX}-meta {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 18px;
      gap: 7px;
      margin-top: 7px;
      color: var(--token-text-tertiary, #bdbdbd);
      font-size: 11px;
    }
    .${PREFIX}-meta[hidden],
    .${PREFIX}-hires[hidden] { display: none; }
    .${PREFIX}-hires {
      padding: 1px 6px;
      border: 1px solid var(--token-color-separator-secondary, #424242);
      border-radius: 999px;
      color: var(--token-text-accent, #ffcb74);
      font-size: 9px;
      font-weight: 700;
      letter-spacing: .05em;
      text-transform: uppercase;
    }

    .${PREFIX}-stage {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 18px;
    }
    .${PREFIX}-nav {
      display: flex;
      flex: 0 0 auto;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      border: 1px solid var(--token-color-separator-secondary, #424242);
      border-radius: 50%;
      background: var(--token-color-surface-layer-secondary, #323232);
      color: var(--token-text-primary, #fff);
      cursor: pointer;
      transition: background .15s, border-color .15s, opacity .15s;
    }
    .${PREFIX}-nav:hover:not(:disabled) {
      border-color: var(--token-color-separator-primary, #424242);
      background: var(--token-color-surface-layer-tertiary, #424242);
    }
    .${PREFIX}-nav:disabled {
      cursor: default;
      opacity: .35;
    }
    .${PREFIX}-nav:focus-visible {
      outline: 2px solid var(--token-color-accessibility-focus, #6cb8ff);
      outline-offset: 2px;
    }
    .${PREFIX}-nav.${PREFIX}-shuffle {
      border-color: var(--token-text-accent, #ffcb74);
      color: var(--token-text-accent, #ffcb74);
    }
  `;

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function log(level, message) {
    try {
      ipcRenderer.send('qobuzmods:renderer-log', level, String(message));
    } catch {
      // Never break the renderer because logging failed.
    }
  }

  function injectStyle() {
    if (document.getElementById(`${PREFIX}-style`)) return;
    const style = document.createElement('style');
    style.id = `${PREFIX}-style`;
    style.textContent = css;
    document.head.appendChild(style);
  }

  function randomId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function dbRequest(channel, payload) {
    return new Promise((resolve, reject) => {
      const id = randomId();
      const responseChannel = `response-${channel}-${id}`;
      const timer = setTimeout(() => {
        ipcRenderer.removeAllListeners(responseChannel);
        reject(new Error(`Qobuz DB request timed out: ${channel}`));
      }, 10000);

      ipcRenderer.once(responseChannel, (event, response) => {
        clearTimeout(timer);
        if (!response || response.code !== 200) {
          const detail =
            response && response.error
              ? response.error.message || response.error
              : 'unknown database error';
          reject(new Error(String(detail)));
          return;
        }
        resolve(response.data);
      });

      ipcRenderer.send(`request-${channel}`, id, payload);
    });
  }

  function qobuzDataDir() {
    const os = require('node:os');
    const path = require('node:path');
    const platform = String(
      (navigator.userAgentData && navigator.userAgentData.platform) ||
        navigator.platform ||
        '',
    ).toLowerCase();
    const userAgent = String(navigator.userAgent || '');
    if (platform.includes('mac') || /mac os x/i.test(userAgent)) {
      return path.join(os.homedir(), 'Library', 'Application Support', 'Qobuz');
    }
    if (platform.includes('win') || /windows/i.test(userAgent)) {
      return path.join(os.homedir(), 'AppData', 'Roaming', 'Qobuz');
    }
    return path.join(os.homedir(), '.config', 'Qobuz');
  }

  function readUserIdFromFile() {
    const fs = require('node:fs');
    const path = require('node:path');
    const file = path.join(qobuzDataDir(), 'localuser.json');
    const localUser = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!localUser || !localUser.id) throw new Error('Qobuz user id is unavailable');
    return Number(localUser.id);
  }

  function currentUserId() {
    const store = getStore();
    if (store) {
      try {
        const user = store.getState().user;
        const infos = user && (user.infos || user.user || user);
        const id = infos && (infos.id || infos.userId);
        if (id) return Number(id);
      } catch {
        // Fall through to the local user file.
      }
    }
    return readUserIdFromFile();
  }

  function coverUrl(id) {
    const value = String(id || '');
    if (value.length < 4) return '';
    const last = value.slice(-2);
    const beforeLast = value.slice(-4, -2);
    return `https://static.qobuz.com/images/covers/${last}/${beforeLast}/${encodeURIComponent(value)}_600.jpg`;
  }

  function normalizeAlbum(item) {
    if (!item) return null;
    const itemType = item.itemType || item.type;
    if (itemType && itemType !== 'release') return null;
    const id = String(item.id || item.item_id || '');
    if (!id || id === '-1') return null;
    const title = item.name || item.title || '';
    const artists = Array.isArray(item.artists)
      ? item.artists.map((artist) => (typeof artist === 'string' ? artist : artist && artist.name))
      : [];
    const artistText = artists.filter(Boolean).join(', ');
    return {
      id,
      title: String(title || ''),
      version: item.version ? String(item.version) : '',
      artistText,
      label: item.label && item.label.name ? String(item.label.name) : '',
      hires: Boolean(item.hires),
      cover: coverUrl(id),
      tilt: Math.round((Math.random() * 4.8 - 2.4) * 10) / 10,
    };
  }

  function shuffle(source) {
    const result = source.slice();
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = result[i];
      result[i] = result[j];
      result[j] = tmp;
    }
    return result;
  }

  async function loadAlbums() {
    if (state.albums.length > 0 && Date.now() - state.loadedAt < 30000) {
      return state.albums;
    }

    const userId = currentUserId();
    const collections = await dbRequest(DB.collections, {
      filter: { perField: [['userId', userId]] },
    });
    const synchronizationIds = (Array.isArray(collections) ? collections : [])
      .filter(
        (collection) =>
          collection &&
          collection.synchronizationId &&
          collection.synchronizationStatus === 'finished',
      )
      .map((collection) => String(collection.synchronizationId));

    if (synchronizationIds.length === 0) {
      throw new Error('Your library has not finished syncing yet.');
    }

    const scope = { all: synchronizationIds, intersect: [] };
    const pageSize = 500;
    const rawItems = [];

    for (let offset = 0; offset < 20000; offset += pageSize) {
      const page = await dbRequest(DB.items, {
        scope,
        type: 'release',
        pagination: { offset, limit: pageSize },
        filter: {},
        orderBy: [['addedDate', 'DESC']],
      });
      if (!Array.isArray(page) || page.length === 0) break;
      rawItems.push(...page);
      if (page.length < pageSize) break;
    }

    const seen = new Set();
    const albums = [];
    for (const item of rawItems) {
      const album = normalizeAlbum(item);
      if (!album || seen.has(album.id)) continue;
      seen.add(album.id);
      albums.push(album);
    }

    state.albums = albums;
    state.loadedAt = Date.now();
    return albums;
  }

  function findAppContexts() {
    const root = document.getElementById('root') || document.body;
    if (!root) return { store: null, history: null };
    const key = Object.keys(root).find(
      (name) => name.startsWith('__reactContainer$') || name.startsWith('__reactFiber$'),
    );
    let start = key ? root[key] : null;
    if (!start && root._reactRootContainer && root._reactRootContainer._internalRoot) {
      start = root._reactRootContainer._internalRoot.current;
    }
    if (!start) return { store: null, history: null };

    const seen = new Set();
    const stack = [start];
    let visited = 0;
    let store = null;
    let history = null;

    while (stack.length > 0 && visited < 20000 && !(store && history)) {
      const fiber = stack.pop();
      if (!fiber || seen.has(fiber)) continue;
      seen.add(fiber);
      visited += 1;

      const props = fiber.memoizedProps;
      if (props) {
        if (!store) {
          const candidates = [
            props.store,
            props.value,
            props.children && props.children.props && props.children.props.store,
          ];
          for (const candidate of candidates) {
            if (
              candidate &&
              typeof candidate.dispatch === 'function' &&
              typeof candidate.getState === 'function' &&
              typeof candidate.subscribe === 'function'
            ) {
              store = candidate;
              break;
            }
          }
        }

        if (!history) {
          const value = props.value;
          if (
            value &&
            value.navigator &&
            typeof value.navigator.push === 'function' &&
            typeof value.navigator.listen === 'function'
          ) {
            history = value.navigator;
          } else if (
            value &&
            typeof value.push === 'function' &&
            typeof value.listen === 'function' &&
            value.location
          ) {
            history = value;
          }
        }
      }

      if (fiber.child) stack.push(fiber.child);
      if (fiber.sibling) stack.push(fiber.sibling);
    }

    return { store, history };
  }

  function attachHistory(history) {
    state.history = history;
    if (state.historyListening) return;
    state.historyListening = true;
    try {
      history.listen(() => scheduleSync());
    } catch {
      state.historyListening = false;
    }
  }

  function getStore() {
    if (state.store) return state.store;
    const contexts = findAppContexts();
    state.store = contexts.store;
    if (contexts.history) attachHistory(contexts.history);
    return state.store;
  }

  function getHistory() {
    if (state.history) return state.history;
    const contexts = findAppContexts();
    if (contexts.store) state.store = contexts.store;
    if (contexts.history) attachHistory(contexts.history);
    return state.history;
  }

  function currentRoutePath() {
    const history = getHistory();
    if (history && history.location) return history.location.pathname || '';
    const store = getStore();
    if (!store) return '';
    try {
      const navigation = store.getState().navigation;
      const entry =
        navigation && navigation.breadcrumb
          ? navigation.breadcrumb[navigation.breadcrumbCursor]
          : null;
      const page = entry && entry.page ? entry.page : entry;
      return page && page.pathname ? page.pathname : '';
    } catch {
      return '';
    }
  }

  function normalizeRoute(pathname) {
    const normalized = String(pathname || '').replace(/\/+$/, '');
    return normalized || '/';
  }

  // Qobuz's library page lives at `/user-library/:entryId?`. Without an entry
  // in the URL it renders the first *enabled* library entry, which can be
  // Albums. That happens on startup when "remember my selected filters"
  // restores the library with the albums entry already selected, so pathname
  // alone is not enough to know whether the albums view is on screen.
  function resolveLibraryEntryId(pathname) {
    const path = normalizeRoute(pathname);
    if (path !== '/user-library' && !path.startsWith('/user-library/')) return null;

    const store = getStore();
    if (!store) return null;

    try {
      const library = store.getState().userLibrary;
      const entries = library && library.entries;
      const list = entries && Array.isArray(entries.list) ? entries.list : null;
      const infos = entries && entries.infos ? entries.infos : null;
      if (!list || !infos) return null;

      const enabled = list.filter((id) => infos[id] && infos[id].enabled);
      const fromPath = path === '/user-library' ? '' : path.slice('/user-library/'.length);
      return fromPath && enabled.includes(fromPath) ? fromPath : enabled[0] || null;
    } catch {
      return null;
    }
  }

  function showsAlbumsView(pathname) {
    return resolveLibraryEntryId(pathname) === 'releases';
  }

  function playRelease(album) {
    try {
      const store = getStore();
      if (!store) {
        log('warn', 'crate-dig: Redux store not found');
        return false;
      }
      store.dispatch({
        type: 'REPLACE_PLAYQUEUE_FROM_RELEASE_EPIC',
        releaseId: String(album.id),
        origin: {
          id: String(album.id),
          type: 'album',
          from: 'MyQobuz/Favorites',
        },
        index: undefined,
      });
      log('info', `crate-dig: playing album ${album.id}`);
      return true;
    } catch (error) {
      log('error', `crate-dig: play failed: ${error && error.stack ? error.stack : error}`);
      return false;
    }
  }

  function findNativePlayButton() {
    const selectors = [
      '.ActionsBar__item.pct-play',
      '[class*="ActionsBar"] [class*="pct-play"]',
      '[class*="album"] [class*="pct-play"]',
      '[class*="release"] [class*="pct-play"]',
      'button[aria-label*="Play" i]',
      '[role="button"][aria-label*="Play" i]',
    ];
    for (const selector of selectors) {
      try {
        const node = document.querySelector(selector);
        if (node) return node;
      } catch {
        // Ignore an invalid selector.
      }
    }
    return null;
  }

  function pendingPlay() {
    let id = '';
    try {
      id = sessionStorage.getItem(PENDING_PLAY_KEY) || '';
    } catch {
      return;
    }
    if (!id) return;

    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (tries > 60) {
        clearInterval(timer);
        try {
          sessionStorage.removeItem(PENDING_PLAY_KEY);
        } catch {
          // Ignore.
        }
        return;
      }
      if (!currentRoutePath().startsWith('/album/')) return;

      const store = getStore();
      if (store) {
        clearInterval(timer);
        try {
          sessionStorage.removeItem(PENDING_PLAY_KEY);
        } catch {
          // Ignore.
        }
        store.dispatch({
          type: 'REPLACE_PLAYQUEUE_FROM_RELEASE_EPIC',
          releaseId: id,
          origin: { id, type: 'album', from: 'MyQobuz/Favorites' },
          index: undefined,
        });
        log('info', `crate-dig: resumed play for album ${id}`);
        return;
      }

      const button = findNativePlayButton();
      if (button) {
        clearInterval(timer);
        try {
          sessionStorage.removeItem(PENDING_PLAY_KEY);
        } catch {
          // Ignore.
        }
        button.click();
        log('info', `crate-dig: clicked native play for album ${id}`);
      }
    }, 250);
  }

  function currentAlbum() {
    return state.deck[state.index] || null;
  }

  function isAtDeckEnd() {
    return state.deck.length > 0 && state.index >= state.deck.length - 1;
  }

  function setCover(image, album, alt) {
    if (!album || !album.cover) {
      image.removeAttribute('src');
      image.alt = '';
      return;
    }
    if (image.getAttribute('src') !== album.cover) image.src = album.cover;
    image.alt = alt || '';
  }

  function setCardTilt(card, album) {
    if (!card) return;
    const tilt = album && Number.isFinite(album.tilt) ? album.tilt : 0;
    card.style.setProperty('--album-tilt', `${tilt}deg`);
  }

  function preloadCover(album) {
    if (!album || !album.cover) return;
    const image = new Image();
    image.src = album.cover;
  }

  function preloadNextCovers() {
    preloadCover(state.deck[state.index + 1]);
    preloadCover(state.deck[state.index + 2]);
  }

  function animateStack(direction) {
    if (!ui.stack) return;
    clearTimeout(state.animTimer);
    ui.stack.classList.remove(`${PREFIX}-advance`, `${PREFIX}-retreat`, `${PREFIX}-appear`);
    if (ui.info) ui.info.classList.remove(`${PREFIX}-info-in`);
    void ui.stack.offsetWidth;

    const className =
      direction > 0
        ? `${PREFIX}-advance`
        : direction < 0
          ? `${PREFIX}-retreat`
          : `${PREFIX}-appear`;
    ui.stack.classList.add(className);
    if (ui.info) ui.info.classList.add(`${PREFIX}-info-in`);

    state.animTimer = setTimeout(() => {
      ui.stack.classList.remove(className);
      if (ui.info) ui.info.classList.remove(`${PREFIX}-info-in`);
    }, 280);
  }

  function renderAlbum(direction) {
    const album = currentAlbum();
    if (!album) {
      if (ui.count) ui.count.textContent = '0 albums to browse';
      ui.loading.hidden = true;
      ui.error.hidden = true;
      ui.album.hidden = true;
      ui.empty.hidden = false;
      return;
    }

    ui.loading.hidden = true;
    ui.error.hidden = true;
    ui.empty.hidden = true;
    ui.album.hidden = false;

    const next1 = state.deck[state.index + 1] || null;
    const next2 = state.deck[state.index + 2] || null;
    ui.back1Card.hidden = !next1;
    ui.back2Card.hidden = !next2;
    setCover(ui.back1Cover, next1, '');
    setCover(ui.back2Cover, next2, '');
    setCardTilt(ui.back1Card, next1);
    setCardTilt(ui.back2Card, next2);

    const title = album.version ? `${album.title} (${album.version})` : album.title;
    ui.title.textContent = title || 'Unknown album';
    ui.artist.textContent = album.artistText || 'Unknown artist';
    setCover(ui.cover, album, title ? `${title} cover` : 'Album cover');
    setCardTilt(ui.coverButton, album);
    ui.coverButton.setAttribute('aria-label', `Play ${title || 'album'}`);

    const meta = [album.label].filter(Boolean).join(' · ');
    ui.metaText.textContent = meta;
    ui.hiRes.hidden = !album.hires;

    ui.prev.disabled = state.index <= 0;
    const atEnd = isAtDeckEnd();
    ui.next.classList.toggle(`${PREFIX}-shuffle`, atEnd);
    ui.next.title = atEnd ? 'Shuffle again' : 'Next album';
    ui.next.setAttribute('aria-label', atEnd ? 'Shuffle again' : 'Next album');
    ui.nextIcon.innerHTML = atEnd ? ICONS.shuffle : ICONS.arrowRight;
    ui.count.textContent = `${state.albums.length} album${state.albums.length === 1 ? '' : 's'} to browse`;

    animateStack(direction || 0);
    preloadNextCovers();
  }

  function showLoading() {
    if (ui.count) ui.count.textContent = 'Loading albums…';
    ui.loading.hidden = false;
    ui.error.hidden = true;
    ui.empty.hidden = true;
    ui.album.hidden = true;
  }

  function showError(message) {
    if (ui.count) ui.count.textContent = 'Albums to browse';
    ui.loading.hidden = true;
    ui.empty.hidden = true;
    ui.album.hidden = true;
    ui.error.hidden = false;
    ui.errorText.textContent = message;
  }

  function nextAlbum() {
    if (state.deck.length === 0) return;
    if (state.index < state.deck.length - 1) {
      state.index += 1;
      renderAlbum(1);
      return;
    }

    const current = currentAlbum();
    const remaining = state.albums.filter((album) => !current || album.id !== current.id);
    const extension = shuffle(remaining);
    if (extension.length === 0) {
      state.index = 0;
    } else {
      state.deck = state.deck.concat(extension);
      state.index += 1;
    }
    renderAlbum(1);
  }

  function previousAlbum() {
    if (state.index <= 0) return;
    state.index -= 1;
    renderAlbum(-1);
  }

  function closeModal() {
    if (!state.open) return;
    state.open = false;
    state.openSeq += 1;
    if (ui.overlay) ui.overlay.hidden = true;
  }

  async function openModal() {
    ensureUi();
    state.open = true;
    const seq = ++state.openSeq;
    showLoading();
    ui.overlay.hidden = false;
    ui.modal.focus();

    try {
      const albums = await loadAlbums();
      if (seq !== state.openSeq || !state.open) return;
      if (!Array.isArray(albums) || albums.length === 0) {
        throw new Error('No albums found in your library yet.');
      }
      state.deck = shuffle(albums);
      state.index = 0;
      renderAlbum(0);
    } catch (error) {
      if (seq !== state.openSeq || !state.open) return;
      log('error', `crate-dig: load failed: ${error && error.stack ? error.stack : error}`);
      showError(error && error.message ? error.message : String(error));
    }
  }

  function playCurrent() {
    const album = currentAlbum();
    if (!album) return;

    if (playRelease(album)) {
      closeModal();
      return;
    }

    try {
      sessionStorage.setItem(PENDING_PLAY_KEY, album.id);
    } catch {
      // The fallback still navigates; it just will not auto-play.
    }
    closeModal();
    const history = getHistory();
    if (history) {
      history.push(`/album/${encodeURIComponent(album.id)}`);
      pendingPlay();
    } else {
      log('error', 'crate-dig: cannot navigate to album page');
    }
  }

  function onKeyDown(event) {
    if (!state.open) return;
    const tag = event.target && event.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      previousAlbum();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      nextAlbum();
    } else if (event.key === 'Enter' && tag !== 'BUTTON') {
      event.preventDefault();
      playCurrent();
    }
  }

  function createToolbarButton() {
    const button = make('button', `${PREFIX}-toolbar-button`);
    button.type = 'button';
    button.title = 'Browse your albums like a record crate';
    button.innerHTML = `${ICONS.crate}<span>Crate dig</span>`;
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      openModal();
    });
    return button;
  }

  function findToolbar() {
    const candidates = Array.from(
      document.querySelectorAll('[class*="ui-section-toolbar"]'),
    ).filter((node) => {
      const rect = node.getBoundingClientRect();
      return rect.width > 300 && rect.height > 0;
    });
    return candidates[0] || null;
  }

  function findToolbarSlot(toolbar) {
    const flexCandidates = Array.from(
      toolbar.querySelectorAll('[class*="gap-24"]'),
    ).filter((node) => node.children.length >= 2);
    if (flexCandidates.length > 0) {
      flexCandidates.sort((a, b) => b.children.length - a.children.length);
      return flexCandidates[0].lastElementChild;
    }
    return toolbar;
  }

  function findViewControl(toolbar) {
    const icons = Array.from(
      toolbar.querySelectorAll(
        '[class*="viewGrid"], [class*="viewList"], [class*="viewCarousel"]',
      ),
    );
    const icon = icons.find((node) => node.getClientRects().length > 0) || icons[0];
    if (icon) {
      const radio = icon.closest('[class*="ui-base-radio"]');
      if (radio) return radio;
      const label = icon.closest('label');
      if (label && label.parentElement) return label.parentElement;
    }

    const radioInput = toolbar.querySelector('input[type="radio"]');
    if (radioInput) {
      return (
        radioInput.closest('[class*="ui-base-radio"]') ||
        (radioInput.parentElement && radioInput.parentElement.parentElement)
      );
    }
    return toolbar.querySelector('[class*="ui-base-radio"]');
  }

  function removeToolbarButton() {
    if (ui.button && ui.button.parentElement) ui.button.remove();
    ui.button = null;
  }

  function syncToolbarButton() {
    const route = currentRoutePath();
    const normalized = normalizeRoute(route);
    const onAlbums = normalized === ROUTE || showsAlbumsView(normalized);
    if (!onAlbums) {
      removeToolbarButton();
      closeModal();
      return;
    }

    const toolbar = findToolbar();
    if (!toolbar) {
      removeToolbarButton();
      return;
    }

    const slot = findToolbarSlot(toolbar);
    if (!ui.button) ui.button = createToolbarButton();
    const viewControl = findViewControl(toolbar);
    if (viewControl) {
      if (ui.button.nextElementSibling !== viewControl) viewControl.before(ui.button);
    } else if (ui.button.parentElement !== slot) {
      slot.appendChild(ui.button);
    }
  }

  function ensureUi() {
    injectStyle();
    if (ui.overlay) return;

    const overlay = make('div', `${PREFIX}-overlay`);
    overlay.hidden = true;
    overlay.setAttribute('role', 'presentation');
    overlay.addEventListener('mousedown', (event) => {
      if (event.target === overlay) closeModal();
    });

    const modal = make('div', `${PREFIX}-modal`);
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Crate dig');
    modal.tabIndex = -1;

    const header = make('div', `${PREFIX}-header`);
    const heading = make('div', `${PREFIX}-heading`);
    const count = make('div', `${PREFIX}-eyebrow`, 'Loading albums…');
    heading.appendChild(count);
    ui.count = count;

    const close = make('button', `${PREFIX}-close`, '×');
    close.type = 'button';
    close.title = 'Close';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', closeModal);
    header.appendChild(heading);
    header.appendChild(close);

    const body = make('div', `${PREFIX}-body`);

    const loading = make('div', `${PREFIX}-loading`);
    const spinner = make('div', `${PREFIX}-spinner`);
    loading.appendChild(spinner);
    loading.appendChild(make('div', '', 'Digging through your albums…'));
    ui.loading = loading;

    const error = make('div', `${PREFIX}-error`);
    error.hidden = true;
    const errorText = make('div', `${PREFIX}-error-text`, '');
    ui.errorText = errorText;
    const retry = make('button', `${PREFIX}-retry`, 'Try again');
    retry.type = 'button';
    retry.addEventListener('click', openModal);
    ui.retry = retry;
    error.appendChild(errorText);
    error.appendChild(retry);
    ui.error = error;

    const empty = make('div', `${PREFIX}-empty`, 'No albums found in your library yet.');
    empty.hidden = true;
    ui.empty = empty;

    const album = make('div', `${PREFIX}-album`);
    album.hidden = true;

    const stack = make('div', `${PREFIX}-stack`);

    const back2Card = make('div', `${PREFIX}-card ${PREFIX}-card-back2`);
    back2Card.hidden = true;
    back2Card.setAttribute('aria-hidden', 'true');
    const back2Cover = make('img', `${PREFIX}-cover`);
    back2Cover.alt = '';
    back2Cover.draggable = false;
    back2Cover.addEventListener('error', () => back2Cover.removeAttribute('src'));
    back2Card.appendChild(back2Cover);

    const back1Card = make('div', `${PREFIX}-card ${PREFIX}-card-back1`);
    back1Card.hidden = true;
    back1Card.setAttribute('aria-hidden', 'true');
    const back1Cover = make('img', `${PREFIX}-cover`);
    back1Cover.alt = '';
    back1Cover.draggable = false;
    back1Cover.addEventListener('error', () => back1Cover.removeAttribute('src'));
    back1Card.appendChild(back1Cover);

    const coverButton = make('button', `${PREFIX}-card ${PREFIX}-cover-button`);
    coverButton.type = 'button';
    coverButton.addEventListener('click', playCurrent);
    const cover = make('img', `${PREFIX}-cover`);
    cover.alt = '';
    cover.draggable = false;
    cover.addEventListener('error', () => cover.removeAttribute('src'));
    const coverPlay = make('div', `${PREFIX}-cover-play`);
    coverPlay.innerHTML = ICONS.play;
    coverButton.appendChild(cover);
    coverButton.appendChild(coverPlay);

    stack.appendChild(back2Card);
    stack.appendChild(back1Card);
    stack.appendChild(coverButton);
    ui.stack = stack;
    ui.back2Card = back2Card;
    ui.back2Cover = back2Cover;
    ui.back1Card = back1Card;
    ui.back1Cover = back1Cover;
    ui.coverButton = coverButton;
    ui.cover = cover;

    const info = make('div', `${PREFIX}-info`);
    const title = make('div', `${PREFIX}-album-title`, '');
    const artist = make('div', `${PREFIX}-artist`, '');
    const meta = make('div', `${PREFIX}-meta`, '');
    const metaText = make('span', '', '');
    meta.appendChild(metaText);
    const hiRes = make('span', `${PREFIX}-hires`, 'Hi-Res');
    hiRes.hidden = true;
    meta.appendChild(hiRes);
    info.appendChild(title);
    info.appendChild(artist);
    info.appendChild(meta);
    ui.info = info;
    ui.title = title;
    ui.artist = artist;
    ui.meta = meta;
    ui.metaText = metaText;
    ui.hiRes = hiRes;

    const prev = make('button', `${PREFIX}-nav`, '');
    prev.type = 'button';
    prev.title = 'Previous album';
    prev.setAttribute('aria-label', 'Previous album');
    prev.innerHTML = ICONS.arrowLeft;
    prev.addEventListener('click', previousAlbum);
    ui.prev = prev;

    const next = make('button', `${PREFIX}-nav`, '');
    next.type = 'button';
    next.title = 'Next album';
    next.setAttribute('aria-label', 'Next album');
    next.innerHTML = ICONS.arrowRight;
    next.addEventListener('click', nextAlbum);
    ui.next = next;
    ui.nextIcon = next;

    const stage = make('div', `${PREFIX}-stage`);
    stage.appendChild(prev);
    stage.appendChild(stack);
    stage.appendChild(next);

    album.appendChild(stage);
    album.appendChild(info);
    ui.album = album;

    body.appendChild(loading);
    body.appendChild(error);
    body.appendChild(empty);
    body.appendChild(album);

    modal.appendChild(header);
    modal.appendChild(body);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    ui.overlay = overlay;
    ui.modal = modal;

    document.addEventListener('keydown', onKeyDown);
  }

  let syncScheduled = false;
  function scheduleSync() {
    if (syncScheduled) return;
    syncScheduled = true;
    requestAnimationFrame(() => {
      syncScheduled = false;
      syncToolbarButton();
    });
  }

  function watch() {
    const observer = new MutationObserver(scheduleSync);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('popstate', scheduleSync);
    window.addEventListener('resize', scheduleSync);
    setInterval(scheduleSync, 1000);
  }

  function mount() {
    injectStyle();
    ensureUi();
    watch();
    syncToolbarButton();
    pendingPlay();
    log('info', 'crate-dig installed');
  }

  if (document.body) {
    mount();
  } else {
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (document.body) {
        clearInterval(timer);
        mount();
      } else if (tries > 40) {
        clearInterval(timer);
        // eslint-disable-next-line no-console
        console.error('[qobuz-mods] crate-dig: document.body never appeared');
      }
    }, 250);
  }
})();
