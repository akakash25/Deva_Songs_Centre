/* Azure Tamil Pro — Audio Engine, Local MP3 IndexedDB Store,
 * Official Streaming Links, Tanglish Synced Lyrics, Visualizer, EQ & Studio State
 */

(() => {
  'use strict';

  const STORAGE_KEY = 'azure_tamil_pro_v1';
  const LYRICS_CACHE_KEY = 'azure_tamil_lyrics_cache_v1';
  const CUSTOM_LYRICS_KEY = 'azure_tamil_custom_lyrics_v1';
  const CUSTOM_URLS_KEY = 'azure_tamil_custom_urls_v1';

  const AUDIO_DB_NAME = 'azure_tamil_pro_audio_db';
  const AUDIO_STORE_NAME = 'tracks';

  const EQ_FREQS = [60, 230, 910, 3600, 14000];
  const EQ_PRESETS = {
    flat: [0, 0, 0, 0, 0],
    bass: [7, 5, 1, 0, -1],
    vocal: [-2, 1, 4, 5, 2],
    chill: [3, 2, -1, -2, -3],
    edm: [6, 3, -1, 4, 5],
    night: [4, 2, 0, -2, -4]
  };

  // Persistent State
  const defaultState = {
    favorites: [],
    playlists: [
      { id: 'pl_melody', name: 'Late Night Melodies', tracks: [0, 1, 3, 5, 6, 7, 10, 12, 13, 14, 15, 18] },
      { id: 'pl_vibe', name: 'Kuthu & Vibe', tracks: [2, 4, 9, 16, 17] }
    ],
    recent: [],
    playCounts: {},
    listenSeconds: 0,
    theme: 'blossom',
    themeVersion: 3,
    layout: 'grid',
    vizMode: 'bars',
    volume: 0.8,
    shuffle: false,
    repeat: 'off', // off | all | one
    eq: [0, 0, 0, 0, 0],
    speed: 1,
    lyricsSize: 1.08,
    tanglishMode: true,
    splashDismissed: false
  };

  const rawState = loadJSON(STORAGE_KEY, null);
  let state = { ...defaultState, ...(rawState || {}) };
  if (!rawState || (rawState.themeVersion || 0) < 3) {
    state.theme = 'blossom';
    state.themeVersion = 3;
    state.splashDismissed = false;
    saveState();
  }
  if (!Array.isArray(state.playlists)) state.playlists = defaultState.playlists;
  if (!Array.isArray(state.favorites)) state.favorites = [];
  if (!Array.isArray(state.recent)) state.recent = [];
  if (!state.playCounts || typeof state.playCounts !== 'object') state.playCounts = {};
  if (typeof state.tanglishMode !== 'boolean') state.tanglishMode = true;

  let lyricsCache = loadJSON(LYRICS_CACHE_KEY, {});
  let customLyrics = loadJSON(CUSTOM_LYRICS_KEY, {});
  let customUrls = loadJSON(CUSTOM_URLS_KEY, {});

  // Runtime State
  const songs = Array.isArray(window.AZURE_SONGS) ? window.AZURE_SONGS : [];
  let currentId = -1;
  let isPlaying = false;
  let currentView = 'library';
  let activePlaylistId = null;
  let activeGenre = 'All';
  let searchQuery = '';
  let sortMode = 'default';
  let queue = [];
  let shuffleDeck = [];
  let prevVolume = state.volume || 0.8;
  let pendingAttachSongId = null;

  // PWA & Offline Audio Vault State
  const OFFLINE_AUDIO_CACHE = 'deva-songs-offline-audio-v1';
  const offlineSavedMap = new Map(); // songId -> byteLength
  const offlineBusySet = new Set();  // songId currently downloading
  let manualOfflineMode = false;
  let deferredInstallPrompt = null;

  // Lyrics State
  let rawLyricsSynced = '';
  let rawLyricsPlain = '';
  let rawLyricsStatus = '';
  let parsedLyrics = [];
  let plainLyrics = '';
  let activeLyricIdx = -1;
  let lyricsOffset = 0;
  let lyricsReqToken = 0;

  // A-B Loop
  let loopA = null;
  let loopB = null;

  // Timers
  let sleepInterval = null;
  let sleepRemaining = 0;
  let pomoInterval = null;
  let pomoSeconds = 25 * 60;
  let pomoMode = 'focus';
  let pomoRunning = false;

  // Track Durations
  const durationMap = {};

  // Web Audio Nodes
  let audioCtx = null;
  let analyser = null;
  let mediaSource = null;
  let eqFilters = [];
  let webAudioConnected = false;
  let ambientNodes = {};
  let ambientLevels = { rain: 0, brown: 0, waves: 0, vinyl: 0 };

  // DOM References
  const audio = document.getElementById('audio-engine');
  const appShell = document.getElementById('app-shell');
  const sidebar = document.getElementById('sidebar');
  const srAnnouncer = document.getElementById('sr-announcer');
  const toastContainer = document.getElementById('toast-container');
  const searchInput = document.getElementById('search-input');
  const sortSelect = document.getElementById('sort-select');
  const songsContainer = document.getElementById('songs-container');
  const collectionContainer = document.getElementById('collection-container');
  const genreChipsEl = document.getElementById('genre-chips');
  const tracksSummary = document.getElementById('tracks-summary');

  const playBtn = document.getElementById('play-btn');
  const playIcon = document.getElementById('play-icon');
  const zenPlayIcon = document.getElementById('zen-play-icon');
  const seekSlider = document.getElementById('seek-slider');
  const timeCurrent = document.getElementById('time-current');
  const timeDuration = document.getElementById('time-duration');
  const volumeSlider = document.getElementById('volume-slider');
  const muteIcon = document.getElementById('mute-icon');
  const shuffleBtn = document.getElementById('shuffle-btn');
  const repeatBtn = document.getElementById('repeat-btn');
  const repeatIcon = document.getElementById('repeat-icon');

  const footerTitle = document.getElementById('footer-title');
  const footerArtist = document.getElementById('footer-artist');
  const footerArt = document.getElementById('footer-art');
  const footerFavIcon = document.getElementById('footer-fav-icon');
  const footerFavBtn = document.getElementById('footer-fav-btn');
  const miniTitle = document.getElementById('mini-title');
  const miniArtist = document.getElementById('mini-artist');
  const miniArt = document.getElementById('mini-art');

  const lyricsContent = document.getElementById('lyrics-content');
  const lyricsStatus = document.getElementById('lyrics-status');
  const lyricsOffsetLabel = document.getElementById('lyrics-offset-label');
  const zenLyrics = document.getElementById('zen-lyrics');
  const vizCanvas = document.getElementById('visualizer-canvas');
  const vizCtx = vizCanvas.getContext('2d');

  // Utilities
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  }
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
  }
  function saveLyricsCache() {
    try { localStorage.setItem(LYRICS_CACHE_KEY, JSON.stringify(lyricsCache)); } catch {}
  }
  function saveCustomLyrics() {
    try { localStorage.setItem(CUSTOM_LYRICS_KEY, JSON.stringify(customLyrics)); } catch {}
  }
  function saveCustomUrls() {
    try { localStorage.setItem(CUSTOM_URLS_KEY, JSON.stringify(customUrls)); } catch {}
  }
  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }
  function fmtTime(secs) {
    if (!Number.isFinite(secs) || secs < 0) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }
  function getInitials(title) {
    return (title || 'A').replace(/[^a-zA-Z0-9\s]/g, '').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || 'TM';
  }
  function getSong(id) {
    return songs.find(s => s.id === id) || null;
  }
  function syncSliderFill(el) {
    if (!el) return;
    el.style.setProperty('--attr-min', el.min || 0);
    el.style.setProperty('--attr-max', el.max || 100);
    el.style.setProperty('--control-value', el.value);
  }
  function announce(msg) {
    srAnnouncer.textContent = '';
    setTimeout(() => { srAnnouncer.textContent = msg; }, 30);
  }
  function toast(msg, icon = 'info') {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span class="material-icons-round" style="font-size:1.05rem;color:var(--accent);">${escapeHtml(icon)}</span><span>${escapeHtml(msg)}</span>`;
    toastContainer.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3200);
  }

  // Official Streaming Links (100% legal playback links)
  function getOfficialLinks(song) {
    const cleanTitle = song.title.replace(/\(.*?\)/g, '').trim();
    const q = encodeURIComponent(`${cleanTitle} ${song.album} Tamil song`);
    return {
      ytMusic: `https://music.youtube.com/search?q=${q}`,
      spotify: `https://open.spotify.com/search/${q}`,
      jiosaavn: `https://www.jiosaavn.com/search/song/${q}`,
      apple: `https://music.apple.com/in/search?term=${q}`
    };
  }

  // Audio Source Status
  function getTrackSourceType(id) {
    if (indexedBlobUrls.has(id)) return 'indexeddb';
    if (customUrls[id]) return 'url';
    if (folderReadySet.has(id)) return 'folder';
    return 'none';
  }
  function isTrackReady(id) {
    return getTrackSourceType(id) !== 'none';
  }
  function getPlayableSrc(song) {
    if (indexedBlobUrls.has(song.id)) return indexedBlobUrls.get(song.id);
    if (customUrls[song.id]) return customUrls[song.id];
    if (folderSrcMap.has(song.id)) return folderSrcMap.get(song.id);
    if (folderReadySet.has(song.id)) return song.src;
    return null;
  }
  function countReadyTracks() {
    return songs.filter(s => isTrackReady(s.id)).length;
  }

  // IndexedDB Store for Personal Local Audio Files
  function openAudioDB() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(AUDIO_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(AUDIO_STORE_NAME)) {
          db.createObjectStore(AUDIO_STORE_NAME, { keyPath: 'songId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function loadStoredAudioFiles() {
    try {
      const db = await openAudioDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(AUDIO_STORE_NAME, 'readonly');
        const req = tx.objectStore(AUDIO_STORE_NAME).getAll();
        req.onsuccess = () => {
          for (const rec of req.result || []) {
            if (rec.blob) {
              const old = indexedBlobUrls.get(rec.songId);
              if (old) URL.revokeObjectURL(old);
              indexedBlobUrls.set(rec.songId, URL.createObjectURL(rec.blob));
              indexedMeta.set(rec.songId, { name: rec.name || 'local-audio', size: rec.size || rec.blob.size });
            }
          }
          resolve();
        };
        req.onerror = () => reject(req.error);
      });
    } catch (err) {
      console.warn('Could not load IndexedDB audio store:', err);
    }
  }

  async function saveAudioFileForTrack(songId, file) {
    const db = await openAudioDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIO_STORE_NAME).put({
        songId,
        name: file.name,
        type: file.type || 'audio/mpeg',
        size: file.size,
        blob: file
      });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    const prev = indexedBlobUrls.get(songId);
    if (prev) URL.revokeObjectURL(prev);
    indexedBlobUrls.set(songId, URL.createObjectURL(file));
    indexedMeta.set(songId, { name: file.name, size: file.size });
  }

  async function removeAudioFileForTrack(songId) {
    const db = await openAudioDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIO_STORE_NAME).delete(songId);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    const prev = indexedBlobUrls.get(songId);
    if (prev) URL.revokeObjectURL(prev);
    indexedBlobUrls.delete(songId);
    indexedMeta.delete(songId);
  }

  async function clearAllStoredAudio() {
    const db = await openAudioDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIO_STORE_NAME).clear();
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    indexedBlobUrls.forEach(url => URL.revokeObjectURL(url));
    indexedBlobUrls.clear();
    indexedMeta.clear();
  }

  // Fuzzy Filename -> Track Matcher
  function normalizeStr(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/\.[a-z0-9]{2,5}$/i, '')
      .replace(/\b(mp3|m4a|wav|flac|ogg|aac|320kbps|128kbps|mass|tamil|masstamilan|friendstamilmp3|official|audio|video|lyric|lyrics|hq|hd)\b/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function matchFileToSong(filename) {
    const norm = normalizeStr(filename);
    if (!norm) return null;
    const compact = norm.replace(/\s+/g, '');

    let best = null;
    let bestScore = 0;

    for (const s of songs) {
      const cleanTitle = s.title.replace(/\(.*?\)/g, '').trim();
      const titleNorm = normalizeStr(cleanTitle);
      const titleCompact = titleNorm.replace(/\s+/g, '');
      const slugNorm = normalizeStr(s.slug || '');
      const slugCompact = slugNorm.replace(/\s+/g, '');
      const altFull = normalizeStr(s.title);

      let score = 0;
      if (norm === titleNorm || norm === slugNorm || compact === titleCompact || compact === slugCompact) {
        score = 100;
      } else if (norm.includes(titleNorm) || compact.includes(titleCompact)) {
        score = 85 + Math.min(10, titleCompact.length / 2);
      } else if (altFull && norm.includes(altFull)) {
        score = 90;
      } else {
        const titleWords = titleNorm.split(' ').filter(w => w.length >= 3);
        const fileWords = new Set(norm.split(' '));
        const hits = titleWords.filter(w => fileWords.has(w) || compact.includes(w));
        if (titleWords.length > 0 && hits.length === titleWords.length) {
          score = 80;
        } else if (hits.length >= 2) {
          score = 60 + hits.length * 8;
        } else if (hits.length === 1 && titleWords.length === 1 && titleWords[0].length >= 4) {
          score = 72;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return bestScore >= 60 ? best : null;
  }

  async function importAudioFiles(fileList) {
    const files = Array.from(fileList || []).filter(f => /\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(f.name) || (f.type && f.type.startsWith('audio/')));
    if (!files.length) {
      toast('No audio files found in selection', 'warning');
      return;
    }

    let matched = 0;
    const unmatched = [];
    for (const file of files) {
      const target = matchFileToSong(file.name);
      if (target) {
        await saveAudioFileForTrack(target.id, file);
        matched++;
      } else {
        unmatched.push(file.name);
      }
    }

    renderCounts();
    renderCurrentView();
    if (matched > 0) {
      toast(`Imported ${matched} song${matched === 1 ? '' : 's'} privately into your browser!`, 'check_circle');
    }
    if (unmatched.length) {
      toast(`${unmatched.length} file${unmatched.length === 1 ? '' : 's'} didn't auto-match — use Attach MP3 inside Track Info`, 'info');
    }
  }

  async function probeLocalMusicFolder() {
    if (location.protocol === 'file:') return;

    // 1. Direct slug probe (./music/<slug>.mp3)
    await Promise.all(songs.map(async s => {
      try {
        const res = await fetch(s.src, { method: 'HEAD' });
        if (res.ok) {
          folderReadySet.add(s.id);
          folderSrcMap.set(s.id, s.src);
        }
      } catch {}
    }));

    // 2. Auto-discover any audio files uploaded to music/ in the GitHub repo
    try {
      const ghMatch = location.hostname.match(/^([^.]+)\.github\.io$/);
      const owner = ghMatch ? ghMatch[1] : 'akakash25';
      const pathParts = location.pathname.split('/').filter(Boolean);
      const repo = (ghMatch && pathParts[0]) ? pathParts[0] : 'Deva_Songs_Centre';
      const apiRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/music`);
      if (apiRes.ok) {
        const items = await apiRes.json();
        if (Array.isArray(items)) {
          for (const item of items) {
            if (item.type !== 'file') continue;
            if (!/\.(mp3|m4a|wav|ogg|flac|aac)$/i.test(item.name)) continue;
            const target = matchFileToSong(item.name);
            if (target && !folderSrcMap.has(target.id)) {
              folderReadySet.add(target.id);
              folderSrcMap.set(target.id, `./music/${encodeURIComponent(item.name)}`);
            }
          }
        }
      }
    } catch {}

    renderCounts();
    renderCurrentView();
  }

  // Modern Web Guidance Fallback for dialog closedby="any"
  function installDialogLightDismissFallback() {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const outside = (e, d) => {
      const r = d.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    document.querySelectorAll('dialog[closedby="any"]').forEach(d => {
      let downOutside = false;
      d.addEventListener('pointerdown', e => { downOutside = outside(e, d); });
      d.addEventListener('pointerup', e => { if (downOutside && outside(e, d)) d.close(); });
    });
  }

  // Initialization
  async function init() {
    applyTheme(state.theme);
    document.documentElement.style.setProperty('--lyrics-size', `${state.lyricsSize}rem`);
    audio.volume = state.volume;
    volumeSlider.value = Math.round(state.volume * 100);
    syncSliderFill(volumeSlider);
    syncSliderFill(seekSlider);
    updateVolumeIcon();
    updateShuffleUI();
    updateRepeatUI();
    updateTanglishToggleUI();

    audio.playbackRate = state.speed || 1;
    const speedSlider = document.getElementById('speed-slider');
    speedSlider.value = state.speed || 1;
    syncSliderFill(speedSlider);
    document.getElementById('speed-label').textContent = `${Number(speedSlider.value).toFixed(2)}x`;

    state.eq.forEach((val, idx) => {
      const sl = document.querySelector(`[data-band="${idx}"]`);
      const lb = document.getElementById(`eq-val-${idx}`);
      if (sl) { sl.value = val; syncSliderFill(sl); }
      if (lb) lb.textContent = `${val > 0 ? '+' : ''}${val}dB`;
    });

    document.querySelectorAll('[data-viz]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.viz === state.vizMode));
    });

    document.getElementById('layout-toggle-icon').textContent = state.layout === 'grid' ? 'view_list' : 'grid_view';

    // Adaptive Device Layout: open right studio panel on laptop/desktop, keep closed on phone/tablet
    const syncResponsivePanel = () => {
      const isLaptop = window.innerWidth > 1120;
      appShell.classList.toggle('panel-open', isLaptop);
      const tbtn = document.getElementById('toggle-panel-btn');
      if (tbtn) {
        tbtn.classList.toggle('active', isLaptop);
        tbtn.setAttribute('aria-pressed', String(isLaptop));
      }
    };
    syncResponsivePanel();
    window.addEventListener('resize', () => {
      if (window.innerWidth <= 1120 && appShell.classList.contains('panel-open')) {
        // Keep user-opened drawer if they tapped it, or close only on orientation change to desktop/mobile
      }
    });

    // Dynamic Birthday Greeting
    const hr = new Date().getHours();
    const part = hr < 12 ? 'Good Morning' : (hr < 17 ? 'Good Afternoon' : 'Good Evening');
    const greetEl = document.getElementById('hero-greeting');
    if (greetEl) greetEl.textContent = `${part}, Deva 💖 • Happy Birthday!`;

    await loadStoredAudioFiles();
    await refreshOfflineCacheState();
    setupPWA();
    renderGenreChips();
    renderPlaylistsSidebar();
    renderCredits();
    renderCounts();
    syncOfflineModeUI(true);
    renderCurrentView();
    renderQueue();
    updatePomoUI();
    installDialogLightDismissFallback();
    bindEvents();
    startVisualizerLoop();

    // Warm up the first track metadata without flooding bandwidth (skip when offline)
    if (songs.length && location.protocol !== 'file:' && !isOfflineActive()) {
      preloadTrack(songs[0]);
    }

    setInterval(() => {
      if (isPlaying && !audio.paused) {
        state.listenSeconds = (state.listenSeconds || 0) + 1;
        if (state.listenSeconds % 10 === 0) saveState();
      }
    }, 1000);
  }

  // Web Audio API Setup (EQ + Visualizer + Ambient Mixer)
  function ensureAudioContext(srcUrl = '', connectMedia = true) {
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtx) audioCtx = new AudioCtx();

      if (!connectMedia || webAudioConnected) return;

      // Skip MediaElementAudioSourceNode for cross-origin URLs (e.g. APK WebView streaming from GitHub)
      // or file:// protocol, because Web Audio zeroes out cross-origin <audio> without CORS.
      const isCrossOrigin = /^https?:\/\//i.test(srcUrl) && !srcUrl.startsWith(location.origin);
      if (isCrossOrigin || location.protocol === 'file:') return;

      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;

      mediaSource = audioCtx.createMediaElementSource(audio);
      let prev = mediaSource;
      eqFilters = EQ_FREQS.map((freq, idx) => {
        const filter = audioCtx.createBiquadFilter();
        filter.type = idx === 0 ? 'lowshelf' : (idx === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking');
        filter.frequency.value = freq;
        filter.Q.value = 1.0;
        filter.gain.value = state.eq[idx] || 0;
        prev.connect(filter);
        prev = filter;
        return filter;
      });
      prev.connect(analyser);
      analyser.connect(audioCtx.destination);
      webAudioConnected = true;
    } catch (err) {
      console.warn('Web Audio unavailable:', err);
    }
  }

  // Procedural Ambient Sound Generators
  function createNoiseBuffer(type) {
    const length = audioCtx.sampleRate * 3;
    const buf = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    if (type === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 3.2;
      }
    } else if (type === 'rain') {
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * (Math.random() > 0.996 ? 1.5 : 0.45);
      }
    } else if (type === 'waves') {
      let last = 0;
      for (let i = 0; i < length; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.04 * w) / 1.04;
        const lfo = 0.45 + 0.55 * Math.sin((i / length) * Math.PI * 2);
        data[i] = last * 2.8 * lfo;
      }
    } else {
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() > 0.9985 ? (Math.random() * 2 - 1) * 0.9 : (Math.random() * 2 - 1) * 0.03;
      }
    }
    return buf;
  }

  function setAmbientVolume(name, pct) {
    ambientLevels[name] = pct;
    const valEl = document.getElementById(`amb-${name}-val`);
    if (valEl) valEl.textContent = `${pct}%`;

    if (pct === 0) {
      if (ambientNodes[name]) {
        ambientNodes[name].gain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.08);
      }
      return;
    }

    ensureAudioContext();
    if (!audioCtx) return;

    if (!ambientNodes[name]) {
      const src = audioCtx.createBufferSource();
      src.buffer = createNoiseBuffer(name);
      src.loop = true;

      const filter = audioCtx.createBiquadFilter();
      if (name === 'rain') { filter.type = 'bandpass'; filter.frequency.value = 1100; filter.Q.value = 0.7; }
      else if (name === 'brown') { filter.type = 'lowpass'; filter.frequency.value = 340; }
      else if (name === 'waves') { filter.type = 'lowpass'; filter.frequency.value = 520; }
      else { filter.type = 'highpass'; filter.frequency.value = 1800; }

      const gain = audioCtx.createGain();
      gain.gain.value = 0;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(audioCtx.destination);
      src.start();
      ambientNodes[name] = { src, filter, gain };
    }

    const level = (pct / 100) * (name === 'vinyl' ? 0.22 : 0.35);
    ambientNodes[name].gain.gain.setTargetAtTime(level, audioCtx.currentTime, 0.12);
  }

  // 3-Mode Visualizer
  function startVisualizerLoop() {
    const data = new Uint8Array(128);
    const wave = new Uint8Array(128);

    function draw() {
      requestAnimationFrame(draw);
      const w = vizCanvas.width;
      const h = vizCanvas.height;
      vizCtx.clearRect(0, 0, w, h);

      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#38bdf8';
      const accent2 = getComputedStyle(document.documentElement).getPropertyValue('--accent-secondary').trim() || '#818cf8';

      if (analyser && isPlaying && !audio.paused) {
        analyser.getByteFrequencyData(data);
        analyser.getByteTimeDomainData(wave);
      } else {
        const t = performance.now() / 1000;
        for (let i = 0; i < data.length; i++) {
          data[i] = 18 + Math.sin(t * 2 + i * 0.28) * 14 + Math.cos(t * 1.3 + i * 0.15) * 10;
          wave[i] = 128 + Math.sin(t * 3 + i * 0.22) * 10;
        }
      }

      const grad = vizCtx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, accent);
      grad.addColorStop(1, accent2);

      if (state.vizMode === 'bars') {
        const count = 36;
        const gap = 3;
        const barW = (w - gap * (count - 1)) / count;
        vizCtx.fillStyle = grad;
        for (let i = 0; i < count; i++) {
          const val = data[Math.floor(i * 1.6)] / 255;
          const bh = Math.max(4, val * (h - 14));
          const x = i * (barW + gap);
          const y = h - bh - 4;
          vizCtx.beginPath();
          if (vizCtx.roundRect) vizCtx.roundRect(x, y, barW, bh, 3);
          else vizCtx.rect(x, y, barW, bh);
          vizCtx.fill();
        }
      } else if (state.vizMode === 'wave') {
        vizCtx.strokeStyle = grad;
        vizCtx.lineWidth = 2.6;
        vizCtx.beginPath();
        const slice = w / (wave.length - 1);
        for (let i = 0; i < wave.length; i++) {
          const y = (wave[i] / 255) * h;
          if (i === 0) vizCtx.moveTo(0, y);
          else vizCtx.lineTo(i * slice, y);
        }
        vizCtx.stroke();
      } else {
        const avg = data.slice(0, 32).reduce((a, b) => a + b, 0) / 32 / 255;
        const cx = w / 2;
        const cy = h / 2;
        const r = 18 + avg * 28;
        const glow = vizCtx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r + 24);
        glow.addColorStop(0, accent);
        glow.addColorStop(0.55, accent2);
        glow.addColorStop(1, 'transparent');
        vizCtx.fillStyle = glow;
        vizCtx.beginPath();
        vizCtx.arc(cx, cy, r + 24, 0, Math.PI * 2);
        vizCtx.fill();
        vizCtx.strokeStyle = '#fff';
        vizCtx.globalAlpha = 0.65;
        vizCtx.lineWidth = 1.6;
        vizCtx.beginPath();
        vizCtx.arc(cx, cy, r, 0, Math.PI * 2);
        vizCtx.stroke();
        vizCtx.globalAlpha = 1;
      }
    }
    draw();
  }

  // Rendering
  function renderGenreChips() {
    const genres = ['All', ...new Set(songs.map(s => s.genre))];
    genreChipsEl.innerHTML = genres.map(g =>
      `<button type="button" class="chip-btn" data-genre="${escapeHtml(g)}" aria-pressed="${g === activeGenre}">${escapeHtml(g)}</button>`
    ).join('');
  }

  function getFilteredSongs() {
    let list = [...songs];
    if (activeGenre !== 'All') {
      list = list.filter(s => s.genre === activeGenre);
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      list = list.filter(s =>
        s.title.toLowerCase().includes(q) ||
        s.artist.toLowerCase().includes(q) ||
        s.album.toLowerCase().includes(q) ||
        (s.composer || '').toLowerCase().includes(q) ||
        String(s.year || '').includes(q) ||
        s.genre.toLowerCase().includes(q)
      );
    }
    switch (sortMode) {
      case 'title': list.sort((a, b) => a.title.localeCompare(b.title)); break;
      case 'artist': list.sort((a, b) => a.artist.localeCompare(b.artist)); break;
      case 'year': list.sort((a, b) => (b.year || 0) - (a.year || 0)); break;
      case 'plays': list.sort((a, b) => (state.playCounts[b.id] || 0) - (state.playCounts[a.id] || 0)); break;
      default: break;
    }
    return list;
  }

  function renderSongCollection(targetEl, list, opts = {}) {
    const layout = opts.forceList ? 'list' : state.layout;
    targetEl.className = layout === 'grid' ? 'songs-grid' : 'songs-list';

    if (!list.length) {
      targetEl.innerHTML = `<div class="empty-state">
        <span class="material-icons-round" style="font-size:2.4rem;color:var(--text-muted);">music_off</span>
        <p style="margin:0.5rem 0 0;font-weight:600;color:var(--text-primary);">${escapeHtml(opts.emptyTitle || 'No tracks found')}</p>
        <p style="margin:0.25rem 0 0;font-size:0.84rem;">${escapeHtml(opts.emptyDesc || 'Try clearing your search or selecting another mood filter.')}</p>
      </div>`;
      return;
    }

    if (layout === 'grid') {
      targetEl.innerHTML = list.map(s => {
        const active = s.id === currentId;
        const fav = state.favorites.includes(s.id);
        const plays = state.playCounts[s.id] || 0;
        const saved = offlineSavedMap.has(s.id);
        const busy = offlineBusySet.has(s.id);
        return `<article class="song-card ${active ? 'is-playing' : ''}" data-play-id="${s.id}" tabindex="0" aria-label="${escapeHtml(s.title)} by ${escapeHtml(s.artist)}">
          <div class="track-art" style="background:${s.accent};">
            <span>${escapeHtml(getInitials(s.title))}</span>
            <div class="play-overlay"><span class="material-icons-round">${active && isPlaying ? 'pause' : 'play_arrow'}</span></div>
          </div>
          <div class="track-meta">
            <p class="track-title">${escapeHtml(s.title)}</p>
            <p class="track-artist">${escapeHtml(s.artist)}</p>
            <div class="track-badges">
              <span class="badge-mini">${escapeHtml(s.album)} (${s.year})</span>
              <span class="badge-mini">${escapeHtml(s.genre)}</span>
              ${saved ? `<span class="badge-mini badge-ready">Offline</span>` : ''}
              ${plays > 0 ? `<span class="badge-mini">${plays}×</span>` : ''}
            </div>
          </div>
          <div class="track-actions">
            <button type="button" class="action-icon-btn ${saved ? 'offline-saved' : ''} ${busy ? 'offline-busy' : ''}" data-dl-id="${s.id}" aria-label="${saved ? 'Saved for offline (click to remove)' : 'Download for offline'}" title="${saved ? 'Saved offline (click to remove)' : 'Download for offline'}">
              <span class="material-icons-round" style="font-size:1.1rem;">${busy ? 'downloading' : (saved ? 'offline_pin' : 'download')}</span>
            </button>
            <button type="button" class="action-icon-btn ${fav ? 'fav-active' : ''}" data-fav-id="${s.id}" aria-label="${fav ? 'Remove from favorites' : 'Add to favorites'}" title="Favorite">
              <span class="material-icons-round" style="font-size:1.1rem;">${fav ? 'favorite' : 'favorite_border'}</span>
            </button>
            <button type="button" class="action-icon-btn" data-queue-id="${s.id}" aria-label="Add to queue" title="Add to Queue">
              <span class="material-icons-round" style="font-size:1.1rem;">playlist_add</span>
            </button>
            <button type="button" class="action-icon-btn" data-pl-id="${s.id}" aria-label="Add to playlist" title="Add to Playlist">
              <span class="material-icons-round" style="font-size:1.1rem;">library_add</span>
            </button>
          </div>
        </article>`;
      }).join('');
    } else {
      targetEl.innerHTML = list.map((s, idx) => {
        const active = s.id === currentId;
        const fav = state.favorites.includes(s.id);
        const saved = offlineSavedMap.has(s.id);
        const busy = offlineBusySet.has(s.id);
        const dur = durationMap[s.id] ? fmtTime(durationMap[s.id]) : (saved ? 'Offline' : 'Ready');
        return `<div class="song-row ${active ? 'is-playing' : ''}" data-play-id="${s.id}" tabindex="0">
          <div class="row-idx">${active && isPlaying ? '<span class="material-icons-round" style="font-size:1.1rem;color:var(--accent);">equalizer</span>' : idx + 1}</div>
          <div style="display:flex;align-items:center;gap:0.65rem;min-width:0;">
            <div class="track-art" style="width:2.1rem;height:2.1rem;border-radius:0.45rem;font-size:0.7rem;background:${s.accent};">${escapeHtml(getInitials(s.title))}</div>
            <div class="track-meta">
              <p class="track-title" style="font-size:0.84rem;">${escapeHtml(s.title)}</p>
              <p class="track-artist" style="font-size:0.72rem;">${escapeHtml(s.artist)} &bull; ${escapeHtml(s.album)} (${s.year})</p>
            </div>
          </div>
          <div class="row-genre-col"><span class="badge-mini">${escapeHtml(s.genre)}</span></div>
          <div class="row-dur">${dur}</div>
          <div class="track-actions">
            <button type="button" class="action-icon-btn ${saved ? 'offline-saved' : ''} ${busy ? 'offline-busy' : ''}" data-dl-id="${s.id}" title="${saved ? 'Saved offline' : 'Download offline'}"><span class="material-icons-round" style="font-size:1rem;">${busy ? 'downloading' : (saved ? 'offline_pin' : 'download')}</span></button>
            <button type="button" class="action-icon-btn ${fav ? 'fav-active' : ''}" data-fav-id="${s.id}" title="Favorite"><span class="material-icons-round" style="font-size:1rem;">${fav ? 'favorite' : 'favorite_border'}</span></button>
            <button type="button" class="action-icon-btn" data-queue-id="${s.id}" title="Queue"><span class="material-icons-round" style="font-size:1rem;">playlist_add</span></button>
            <button type="button" class="action-icon-btn" data-pl-id="${s.id}" title="Playlist"><span class="material-icons-round" style="font-size:1rem;">library_add</span></button>
          </div>
        </div>`;
      }).join('');
    }
  }

  function renderCurrentView() {
    document.getElementById('view-library').hidden = currentView !== 'library';
    document.getElementById('view-collection').hidden = !['favorites', 'recent', 'playlist'].includes(currentView);
    document.getElementById('view-offline').hidden = currentView !== 'offline';
    document.getElementById('view-stats').hidden = currentView !== 'stats';
    document.getElementById('view-about').hidden = currentView !== 'about';

    document.querySelectorAll('.sidebar .nav-btn').forEach(btn => {
      const isMatch = (btn.dataset.view && btn.dataset.view === currentView) ||
        (currentView === 'playlist' && btn.dataset.playlistId === activePlaylistId);
      if (isMatch) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    if (currentView === 'library') {
      const list = getFilteredSongs();
      tracksSummary.textContent = `Showing ${list.length} of ${songs.length} Tamil tracks • ${offlineSavedMap.size} saved offline`;
      renderSongCollection(songsContainer, list);
    } else if (currentView === 'offline') {
      renderOfflineView();
    } else if (currentView === 'favorites') {
      const list = state.favorites.map(getSong).filter(Boolean);
      setCollectionHeader('Favorites', 'Your Liked Tamil Songs', `${list.length} saved tracks`, false);
      renderSongCollection(collectionContainer, list, {
        emptyTitle: 'No favorites yet',
        emptyDesc: 'Click the heart icon on any Tamil song to keep it here.'
      });
    } else if (currentView === 'recent') {
      const list = state.recent.map(getSong).filter(Boolean);
      setCollectionHeader('History', 'Recently Played', `${list.length} recent tracks`, false);
      renderSongCollection(collectionContainer, list, {
        emptyTitle: 'Nothing played yet',
        emptyDesc: 'Select any track to build your listening history.'
      });
    } else if (currentView === 'playlist') {
      const pl = state.playlists.find(p => p.id === activePlaylistId);
      if (!pl) { switchView('library'); return; }
      const list = pl.tracks.map(getSong).filter(Boolean);
      setCollectionHeader('Playlist', pl.name, `${list.length} tracks`, true);
      renderSongCollection(collectionContainer, list, {
        emptyTitle: 'Empty playlist',
        emptyDesc: 'Click the playlist icon on any song to add it here.'
      });
    } else if (currentView === 'stats') {
      renderStats();
    }
  }

  function setCollectionHeader(eyebrow, title, desc, showManage) {
    document.getElementById('collection-eyebrow').textContent = eyebrow;
    document.getElementById('collection-title').textContent = title;
    document.getElementById('collection-desc').textContent = desc;
    document.getElementById('collection-rename-btn').hidden = !showManage;
    document.getElementById('collection-delete-btn').hidden = !showManage;
  }

  function renderPlaylistsSidebar() {
    const el = document.getElementById('sidebar-playlists');
    if (!state.playlists.length) {
      el.innerHTML = `<p style="font-size:0.75rem;color:var(--text-muted);padding:0.25rem 0.5rem;margin:0;">No playlists yet.</p>`;
      return;
    }
    el.innerHTML = state.playlists.map(pl =>
      `<button type="button" class="nav-btn" data-playlist-id="${escapeHtml(pl.id)}" ${currentView === 'playlist' && activePlaylistId === pl.id ? 'aria-current="page"' : ''}>
        <span class="material-icons-round" style="font-size:1.1rem;">queue_music</span>
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(pl.name)}</span>
        <span class="nav-count">${pl.tracks.length}</span>
      </button>`
    ).join('');
  }

  function renderCounts() {
    document.getElementById('count-library').textContent = songs.length;
    document.getElementById('count-favorites').textContent = state.favorites.length;
    document.getElementById('count-recent').textContent = state.recent.length;
    const offEl = document.getElementById('count-offline');
    if (offEl) offEl.textContent = offlineSavedMap.size;
  }

  // PWA Registration, Install Prompt, Offline Audio Cache & Smart Network Mode
  function setupPWA() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(err => console.warn('SW register failed:', err));
    }

    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const sideInstall = document.getElementById('install-pwa-btn');
    const topInstall = document.getElementById('topbar-install-btn');

    if (!isStandalone && isIOS && sideInstall) {
      sideInstall.hidden = false;
    }

    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (sideInstall) sideInstall.hidden = false;
      if (topInstall) topInstall.hidden = false;
    });

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (sideInstall) sideInstall.hidden = true;
      if (topInstall) topInstall.hidden = true;
      toast("App installed! You can now open Deva's Song Center from your home screen 💖", 'install_mobile');
    });

    const handleInstall = async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const { outcome } = await deferredInstallPrompt.userChoice;
        if (outcome === 'accepted') deferredInstallPrompt = null;
      } else if (isIOS) {
        toast('On iPhone/iPad: tap Share (⬆️) → "Add to Home Screen"', 'install_mobile');
      } else {
        toast('Use your browser menu → "Install App" / "Add to Home Screen"', 'install_mobile');
      }
    };

    if (sideInstall) sideInstall.addEventListener('click', handleInstall);
    if (topInstall) topInstall.addEventListener('click', handleInstall);

    window.addEventListener('online', () => {
      syncOfflineModeUI(true);
      toast('Back online!', 'wifi');
    });
    window.addEventListener('offline', () => {
      syncOfflineModeUI(true);
      toast('No internet — switched to Offline Vault', 'cloud_off');
    });
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conn && conn.addEventListener) {
      conn.addEventListener('change', () => syncOfflineModeUI(true));
    }
  }

  function isPoorNetwork() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!conn) return false;
    if (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g') return true;
    if (typeof conn.downlink === 'number' && conn.downlink > 0 && conn.downlink < 0.35) return true;
    return false;
  }

  function isOfflineActive() {
    return manualOfflineMode || !navigator.onLine || isPoorNetwork();
  }

  async function refreshOfflineCacheState() {
    offlineSavedMap.clear();
    if (!('caches' in window)) return;
    try {
      const cache = await caches.open(OFFLINE_AUDIO_CACHE);
      for (const s of songs) {
        const abs = new URL(s.src, location.href).href;
        const match = (await cache.match(abs)) || (await cache.match(s.src));
        if (match) {
          const len = Number(match.headers.get('Content-Length')) || (await match.clone().blob()).size;
          offlineSavedMap.set(s.id, len);
        }
      }
    } catch {}
  }

  async function downloadTrackForOffline(songId) {
    const song = getSong(songId);
    if (!song) return;
    if (!('caches' in window)) {
      toast('Offline storage requires HTTPS or localhost', 'warning');
      return;
    }
    if (offlineSavedMap.has(songId)) {
      const cache = await caches.open(OFFLINE_AUDIO_CACHE);
      const abs = new URL(song.src, location.href).href;
      await cache.delete(abs);
      await cache.delete(song.src);
      offlineSavedMap.delete(songId);
      renderCounts();
      renderCurrentView();
      toast(`Removed "${song.title}" from Offline Vault`, 'delete');
      return;
    }
    if (!navigator.onLine) {
      toast('Connect to the internet to download songs for offline mode', 'wifi_off');
      return;
    }
    if (offlineBusySet.has(songId)) return;

    offlineBusySet.add(songId);
    renderCurrentView();
    try {
      const res = await fetch(song.src);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const cache = await caches.open(OFFLINE_AUDIO_CACHE);
      const abs = new URL(song.src, location.href).href;
      const clone = res.clone();
      await cache.put(abs, res);
      const size = Number(clone.headers.get('Content-Length')) || (await clone.blob()).size;
      offlineSavedMap.set(songId, size);
      toast(`Saved "${song.title}" for offline playback!`, 'offline_pin');
    } catch {
      toast(`Failed to download "${song.title}" — check internet`, 'error');
    } finally {
      offlineBusySet.delete(songId);
      renderCounts();
      renderCurrentView();
    }
  }

  async function downloadAllMissingForOffline() {
    if (!navigator.onLine) {
      toast('Connect to the internet to download songs', 'wifi_off');
      return;
    }
    const missing = songs.filter(s => !offlineSavedMap.has(s.id));
    if (!missing.length) {
      toast('All 19 songs are already saved offline!', 'offline_pin');
      return;
    }
    toast(`Downloading ${missing.length} songs for offline playback...`, 'download_for_offline');
    for (const s of missing) {
      if (!navigator.onLine) break;
      await downloadTrackForOffline(s.id);
    }
  }

  async function clearAllOfflineDownloads() {
    if ('caches' in window) {
      await caches.delete(OFFLINE_AUDIO_CACHE);
    }
    offlineSavedMap.clear();
    renderCounts();
    renderCurrentView();
    toast('Cleared all offline downloaded songs', 'delete_sweep');
  }

  function syncOfflineModeUI(autoSwitchView = false) {
    const active = isOfflineActive();
    const btn = document.getElementById('offline-mode-btn');
    const lbl = document.getElementById('offline-mode-label');
    const ico = document.getElementById('offline-mode-icon');
    if (btn) {
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    if (lbl) lbl.textContent = manualOfflineMode ? 'Exit Offline' : (active ? 'Offline Active' : 'Offline Mode');
    if (ico) ico.textContent = active ? 'offline_pin' : 'cloud_off';

    if (active && autoSwitchView && currentView !== 'offline') {
      switchView('offline');
    } else if (!active && autoSwitchView && currentView === 'offline') {
      switchView('library');
    } else if (currentView === 'offline') {
      renderOfflineView();
    }
  }

  function renderOfflineView() {
    const savedList = songs.filter(s => offlineSavedMap.has(s.id));
    const missingList = songs.filter(s => !offlineSavedMap.has(s.id));
    const totalBytes = Array.from(offlineSavedMap.values()).reduce((a, b) => a + b, 0);
    const totalMb = (totalBytes / (1024 * 1024)).toFixed(1);

    const statusTextEl = document.getElementById('offline-status-text');
    const exitBtn = document.getElementById('exit-offline-btn');
    const dlAllBtn = document.getElementById('offline-download-all-btn');
    const availWrap = document.getElementById('offline-available-wrap');

    if (statusTextEl) {
      if (!navigator.onLine) statusTextEl.textContent = 'Auto Offline • No Internet';
      else if (isPoorNetwork()) statusTextEl.textContent = 'Auto Offline • Slow Network';
      else if (manualOfflineMode) statusTextEl.textContent = 'Manual Offline Mode';
      else statusTextEl.textContent = 'Offline Vault • Online';
    }
    if (exitBtn) exitBtn.hidden = !manualOfflineMode;
    if (dlAllBtn) dlAllBtn.disabled = !navigator.onLine || missingList.length === 0;

    document.getElementById('offline-meter-count').textContent = `${savedList.length} / ${songs.length} songs saved`;
    document.getElementById('offline-meter-size').textContent = `${totalMb} MB used`;
    document.getElementById('offline-meter-fill').style.width = `${Math.round((savedList.length / Math.max(1, songs.length)) * 100)}%`;
    document.getElementById('offline-saved-badge').textContent = `${savedList.length} ready`;

    renderSongCollection(document.getElementById('offline-saved-container'), savedList, {
      emptyTitle: 'No offline songs downloaded yet',
      emptyDesc: navigator.onLine
        ? 'Tap Download All above or the download icon on any song to save it for offline playback.'
        : 'Connect to the internet first to download songs into your Offline Vault.'
    });

    if (availWrap) {
      availWrap.hidden = !navigator.onLine || missingList.length === 0;
      if (!availWrap.hidden) {
        document.getElementById('offline-missing-badge').textContent = `${missingList.length} remaining`;
        renderSongCollection(document.getElementById('offline-available-container'), missingList);
      }
    }
  }

  function renderStats() {
    const totalPlays = Object.values(state.playCounts).reduce((a, b) => a + b, 0);
    const mins = Math.round((state.listenSeconds || 0) / 60);
    document.getElementById('stat-total-tracks').textContent = songs.length;
    document.getElementById('stat-total-plays').textContent = totalPlays;
    document.getElementById('stat-listen-time').textContent = mins >= 60 ? `${(mins / 60).toFixed(1)}h` : `${mins}m`;
    document.getElementById('stat-favorites').textContent = state.favorites.length;
    document.getElementById('stat-playlists').textContent = state.playlists.length;

    const top = [...songs]
      .filter(s => (state.playCounts[s.id] || 0) > 0)
      .sort((a, b) => (state.playCounts[b.id] || 0) - (state.playCounts[a.id] || 0))
      .slice(0, 10);
    renderSongCollection(document.getElementById('top-tracks-container'), top, {
      forceList: true,
      emptyTitle: 'No plays recorded yet',
      emptyDesc: 'Play songs to populate your most-played chart.'
    });
  }

  function renderCredits() {
    const el = document.getElementById('credits-list');
    el.innerHTML = songs.map(s => {
      const links = getOfficialLinks(s);
      return `<div class="credit-row">
        <div style="display:flex;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;">
          <strong>${s.id + 1}. ${escapeHtml(s.title)}</strong>
          <span style="font-family:var(--font-mono);font-size:0.74rem;color:var(--accent);">music/${escapeHtml(s.slug)}.mp3</span>
        </div>
        <div style="color:var(--text-secondary);margin-top:0.2rem;">
          ${escapeHtml(s.artist)} &bull; <em>${escapeHtml(s.album)}</em> (${s.year}) &bull; Music: ${escapeHtml(s.composer)}
        </div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-top:0.35rem;">
          <a href="${links.ytMusic}" target="_blank" rel="noopener noreferrer">YouTube Music</a>
          <a href="${links.spotify}" target="_blank" rel="noopener noreferrer">Spotify</a>
          <a href="${links.jiosaavn}" target="_blank" rel="noopener noreferrer">JioSaavn</a>
          <a href="${links.apple}" target="_blank" rel="noopener noreferrer">Apple Music</a>
        </div>
      </div>`;
    }).join('');
  }

  function renderQueue() {
    document.getElementById('queue-count').textContent = queue.length;
    const el = document.getElementById('queue-list');
    if (!queue.length) {
      el.innerHTML = `<div class="empty-state" style="padding:1.75rem 1rem;">
        <span class="material-icons-round" style="font-size:2rem;color:var(--text-muted);">queue_music</span>
        <p style="margin:0.4rem 0 0;font-size:0.84rem;">Queue is empty. Click + on any track to queue it next.</p>
      </div>`;
      return;
    }
    el.innerHTML = queue.map((id, i) => {
      const s = getSong(id);
      if (!s) return '';
      return `<div class="queue-item" data-q-play="${i}">
        <div class="track-art" style="width:2rem;height:2rem;border-radius:0.4rem;font-size:0.65rem;background:${s.accent};">${escapeHtml(getInitials(s.title))}</div>
        <div class="track-meta">
          <p class="track-title" style="font-size:0.8rem;">${escapeHtml(s.title)}</p>
          <p class="track-artist" style="font-size:0.7rem;">${escapeHtml(s.artist)}</p>
        </div>
        <button type="button" class="action-icon-btn" data-q-remove="${i}" aria-label="Remove from queue"><span class="material-icons-round" style="font-size:1rem;">close</span></button>
      </div>`;
    }).join('');
  }

  // Track Info Modal
  function openTrackInfoModal(song) {
    if (!song) return;
    const links = getOfficialLinks(song);
    document.getElementById('info-dialog-title').textContent = song.title;
    document.getElementById('info-dialog-body').innerHTML = `
      <div style="display:grid;gap:0.75rem;font-size:0.86rem;">
        <div><strong>Singers:</strong> ${escapeHtml(song.artist)}</div>
        <div><strong>Movie / Album:</strong> ${escapeHtml(song.album)} (${song.year})</div>
        <div><strong>Music Composer:</strong> ${escapeHtml(song.composer)}</div>
        <div><strong>Mood / Genre:</strong> ${escapeHtml(song.genre)}</div>
        <div><strong>Play Count:</strong> ${state.playCounts[song.id] || 0}</div>
        <div class="info-box">
          <div style="font-size:0.76rem;color:var(--text-secondary);margin-bottom:0.5rem;">Listen on Official Streaming Platforms</div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
            <a href="${links.ytMusic}" target="_blank" rel="noopener noreferrer" class="pill-btn">YouTube Music</a>
            <a href="${links.spotify}" target="_blank" rel="noopener noreferrer" class="pill-btn">Spotify</a>
            <a href="${links.jiosaavn}" target="_blank" rel="noopener noreferrer" class="pill-btn">JioSaavn</a>
            <a href="${links.apple}" target="_blank" rel="noopener noreferrer" class="pill-btn">Apple Music</a>
          </div>
        </div>
      </div>
    `;
    document.getElementById('info-copy-btn').onclick = () => {
      navigator.clipboard?.writeText(`${song.title} — ${song.artist} (${song.album}, ${song.year} • Music: ${song.composer})`)
        .then(() => toast('Track info copied!', 'content_copy'));
    };

    const dlg = document.getElementById('info-dialog');
    if (!dlg.open) dlg.showModal();
  }

  // Smart Background Preloader for instant next-song playback
  const preloader = new Audio();
  preloader.preload = 'auto';
  let retriedTrackId = -1;

  function preloadTrack(song) {
    if (!song || !song.src) return;
    if (preloader.dataset.src === song.src) return;
    preloader.dataset.src = song.src;
    preloader.src = song.src;
  }

  function preloadNextSong() {
    if (!songs.length) return;
    if (queue.length > 0) {
      const qSong = getSong(queue[0]);
      if (qSong) preloadTrack(qSong);
      return;
    }
    const idx = songs.findIndex(s => s.id === currentId);
    const next = songs[(idx + 1) % songs.length];
    if (next) preloadTrack(next);
  }

  // Playback Core
  function playTrack(id, addToQueueSkip = false) {
    const song = getSong(id);
    if (!song) return;

    if (currentId === id && !addToQueueSkip) {
      togglePlayback();
      return;
    }

    ensureAudioContext(song.src, true);
    currentId = id;
    retriedTrackId = -1;
    loopA = null;
    loopB = null;
    updateABUI();
    lyricsOffset = 0;
    lyricsOffsetLabel.hidden = true;

    audio.src = song.src;
    audio.playbackRate = state.speed || 1;
    audio.load();
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise.then(() => {
        if (currentId !== id) return;
        isPlaying = true;
        updateTransportUI();
        preloadNextSong();
      }).catch(err => {
        if (currentId !== id || (err && err.name === 'AbortError')) return;
        console.warn('Playback deferred:', err);
        isPlaying = false;
        updateTransportUI();
      });
    }

    isPlaying = true;
    state.playCounts[id] = (state.playCounts[id] || 0) + 1;
    state.recent = [id, ...state.recent.filter(x => x !== id)].slice(0, 30);
    saveState();

    footerTitle.textContent = song.title;
    footerArtist.textContent = `${song.artist} • ${song.album}`;
    miniTitle.textContent = song.title;
    miniArtist.textContent = song.artist;
    document.getElementById('zen-title').textContent = song.title;
    document.getElementById('zen-artist').textContent = `${song.artist} • ${song.album} (${song.year})`;
    document.title = `${song.title} — ${song.artist} | Deva's Favorite Song Center`;

    const grad = song.accent || 'linear-gradient(135deg, #f472b6, #e879f9)';
    footerArt.style.background = grad;
    miniArt.style.background = grad;
    document.getElementById('zen-art').style.background = grad;
    document.getElementById('ambient-bg').style.background = song.mood || '';

    updateFavFooterUI();
    updateTransportUI();
    renderCounts();
    renderCurrentView();
    updateMediaSession(song);
    fetchLyricsForTrack(song);
    announce(`Now playing ${song.title} by ${song.artist}`);
  }

  function togglePlayback() {
    if (currentId === -1) {
      if (songs.length) playTrack(songs[0].id);
      return;
    }
    const song = getSong(currentId);
    ensureAudioContext(song ? song.src : '', true);
    if (audio.paused) {
      audio.play().then(() => {
        isPlaying = true;
        updateTransportUI();
        renderCurrentView();
      }).catch(() => {});
    } else {
      audio.pause();
      isPlaying = false;
      updateTransportUI();
      renderCurrentView();
    }
  }

  function playNext() {
    if (queue.length > 0) {
      const nextId = queue.shift();
      renderQueue();
      playTrack(nextId, true);
      return;
    }
    if (!songs.length) return;
    if (state.shuffle) {
      if (!shuffleDeck.length) {
        shuffleDeck = songs.map(s => s.id).filter(id => id !== currentId);
        for (let i = shuffleDeck.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffleDeck[i], shuffleDeck[j]] = [shuffleDeck[j], shuffleDeck[i]];
        }
      }
      playTrack(shuffleDeck.pop(), true);
    } else {
      const idx = songs.findIndex(s => s.id === currentId);
      const next = songs[(idx + 1) % songs.length];
      playTrack(next.id, true);
    }
  }

  function playPrev() {
    if (audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    if (!songs.length) return;
    const idx = songs.findIndex(s => s.id === currentId);
    const prev = songs[(idx + songs.length - 1) % songs.length];
    playTrack(prev.id, true);
  }

  function updateTransportUI() {
    playIcon.textContent = isPlaying ? 'pause' : 'play_arrow';
    zenPlayIcon.textContent = isPlaying ? 'pause' : 'play_arrow';
    playBtn.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
    footerArt.classList.toggle('spinning', isPlaying);
    document.getElementById('footer-art-icon').textContent = isPlaying ? 'album' : 'music_note';
  }

  function updateFavFooterUI() {
    const fav = state.favorites.includes(currentId);
    footerFavIcon.textContent = fav ? 'favorite' : 'favorite_border';
    footerFavBtn.classList.toggle('fav-active', fav);
  }

  function updateShuffleUI() {
    shuffleBtn.setAttribute('aria-pressed', String(state.shuffle));
    shuffleBtn.classList.toggle('active', state.shuffle);
    const zs = document.getElementById('zen-shuffle-btn');
    if (zs) {
      zs.setAttribute('aria-pressed', String(state.shuffle));
      zs.classList.toggle('active', state.shuffle);
    }
  }

  function updateRepeatUI() {
    const icon = state.repeat === 'one' ? 'repeat_one' : 'repeat';
    repeatIcon.textContent = icon;
    repeatBtn.classList.toggle('active', state.repeat !== 'off');
    repeatBtn.setAttribute('aria-label', `Repeat mode: ${state.repeat}`);
    const zr = document.getElementById('zen-repeat-btn');
    const zri = document.getElementById('zen-repeat-icon');
    if (zri) zri.textContent = icon;
    if (zr) zr.classList.toggle('active', state.repeat !== 'off');
  }

  function updateVolumeIcon() {
    const v = audio.muted ? 0 : audio.volume;
    muteIcon.textContent = v === 0 ? 'volume_off' : (v < 0.5 ? 'volume_down' : 'volume_up');
  }

  function updateABUI() {
    const el = document.getElementById('ab-status');
    if (loopA !== null && loopB !== null) el.textContent = `${fmtTime(loopA)} → ${fmtTime(loopB)}`;
    else if (loopA !== null) el.textContent = `A: ${fmtTime(loopA)}`;
    else el.textContent = 'Off';
  }

  function updateTanglishToggleUI() {
    ['lyrics-tanglish-btn', 'zen-tanglish-btn'].forEach(id => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.setAttribute('aria-pressed', String(state.tanglishMode));
      btn.classList.toggle('active', state.tanglishMode);
    });
  }

  function formatDisplayLyrics(text) {
    if (!text) return '';
    if (state.tanglishMode && window.TamilTranslit) {
      return window.TamilTranslit.toTanglish(text);
    }
    return text;
  }

  function updateMediaSession(song) {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: song.title,
      artist: song.artist,
      album: song.album || 'Azure Tamil Pro'
    });
    navigator.mediaSession.setActionHandler('play', () => togglePlayback());
    navigator.mediaSession.setActionHandler('pause', () => togglePlayback());
    navigator.mediaSession.setActionHandler('previoustrack', () => playPrev());
    navigator.mediaSession.setActionHandler('nexttrack', () => playNext());
  }

  // Synced Karaoke Lyrics Engine (LRCLIB + Custom LRC + Live Tamil -> Tanglish)
  function parseLRC(lrcText) {
    const lines = [];
    const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)/;
    for (const raw of (lrcText || '').split(/\r?\n/)) {
      const m = raw.match(regex);
      if (m) {
        const min = parseInt(m[1], 10);
        const sec = parseInt(m[2], 10);
        const frac = m[3] ? parseInt(m[3].padEnd(3, '0'), 10) / 1000 : 0;
        const text = m[4].trim();
        if (text) lines.push({ time: min * 60 + sec + frac, text });
      }
    }
    return lines.sort((a, b) => a.time - b.time);
  }

  async function fetchLyricsForTrack(song) {
    const token = ++lyricsReqToken;
    rawLyricsSynced = '';
    rawLyricsPlain = '';
    parsedLyrics = [];
    plainLyrics = '';
    activeLyricIdx = -1;

    if (customLyrics[song.id]) {
      applyLyricsText(customLyrics[song.id], 'Custom Lyrics (Local)');
      return;
    }

    if (lyricsCache[song.id]) {
      const c = lyricsCache[song.id];
      if (c.synced) applyLyricsData(c.synced, c.plain || '', 'Cached Synced Lyrics');
      else if (c.plain) applyLyricsData('', c.plain, 'Cached Plain Lyrics');
      else showNoLyrics(song);
      return;
    }

    lyricsStatus.textContent = 'Searching lyrics...';
    const loadingHtml = `<div class="empty-state" style="padding:2rem 1rem;"><span class="material-icons-round" style="font-size:2rem;color:var(--accent);">hourglass_top</span><p style="margin:0.5rem 0 0;font-size:0.84rem;">Fetching lyrics for <strong>${escapeHtml(song.title)}</strong>...</p></div>`;
    lyricsContent.innerHTML = loadingHtml;
    zenLyrics.innerHTML = loadingHtml;

    const cleanArtist = song.artist.split(/[,&]/)[0].trim();
    const cleanTitle = song.title.replace(/\(.*?\)/g, '').trim();
    const headers = { 'Lrclib-Client': 'AzureTamilPro/1.0' };

    try {
      const queries = [
        `https://lrclib.net/api/get?${new URLSearchParams({ artist_name: cleanArtist, track_name: cleanTitle })}`,
        `https://lrclib.net/api/search?${new URLSearchParams({ q: `${cleanTitle} ${song.album}` })}`,
        `https://lrclib.net/api/search?${new URLSearchParams({ q: `${cleanTitle} ${cleanArtist}` })}`,
        `https://lrclib.net/api/search?${new URLSearchParams({ q: cleanTitle })}`
      ];

      let data = null;
      for (let i = 0; i < queries.length; i++) {
        const res = await fetch(queries[i], { headers });
        if (!res.ok) continue;
        const json = await res.json();
        if (i === 0 && json && (json.syncedLyrics || json.plainLyrics)) {
          data = json;
          break;
        }
        if (Array.isArray(json) && json.length) {
          data = json.find(x => x.syncedLyrics) || json.find(x => x.plainLyrics);
          if (data) break;
        }
      }

      if (token !== lyricsReqToken) return;
      if (data && (data.syncedLyrics || data.plainLyrics)) {
        lyricsCache[song.id] = { synced: data.syncedLyrics || '', plain: data.plainLyrics || '' };
        saveLyricsCache();
        applyLyricsData(
          data.syncedLyrics || '',
          data.plainLyrics || '',
          data.syncedLyrics ? 'Synced Karaoke • LRCLIB' : 'Plain Lyrics • LRCLIB'
        );
      } else {
        lyricsCache[song.id] = { synced: '', plain: '' };
        saveLyricsCache();
        showNoLyrics(song);
      }
    } catch {
      if (token !== lyricsReqToken) return;
      lyricsStatus.textContent = 'Offline / unavailable';
      showNoLyrics(song);
    }
  }

  function applyLyricsText(raw, status) {
    const lrc = parseLRC(raw);
    if (lrc.length) applyLyricsData(raw, '', status);
    else applyLyricsData('', raw, status);
  }

  function applyLyricsData(synced, plain, statusText) {
    rawLyricsSynced = synced || '';
    rawLyricsPlain = plain || '';
    rawLyricsStatus = statusText || '';

    const hasTa = window.TamilTranslit && window.TamilTranslit.hasTamil(rawLyricsSynced + rawLyricsPlain);
    const modeNote = hasTa ? (state.tanglishMode ? ' • Tanglish' : ' • Tamil') : '';
    lyricsStatus.textContent = `${rawLyricsStatus}${modeNote}`;

    const displaySynced = formatDisplayLyrics(rawLyricsSynced);
    const displayPlain = formatDisplayLyrics(rawLyricsPlain);

    parsedLyrics = parseLRC(displaySynced);
    plainLyrics = displayPlain;
    activeLyricIdx = -1;

    if (parsedLyrics.length) {
      const html = parsedLyrics.map((l, i) =>
        `<button type="button" class="lyric-line" data-lyric-time="${l.time}" data-lyric-idx="${i}">${escapeHtml(l.text)}</button>`
      ).join('');
      lyricsContent.innerHTML = html;
      zenLyrics.innerHTML = html;
    } else if (plainLyrics) {
      const html = `<div class="lyrics-plain">${escapeHtml(plainLyrics)}</div>`;
      lyricsContent.innerHTML = html;
      zenLyrics.innerHTML = html;
    }
  }

  function showNoLyrics(song) {
    lyricsStatus.textContent = 'No lyrics found';
    const html = `<div class="empty-state" style="padding:2rem 1rem;">
      <span class="material-icons-round" style="font-size:2.2rem;color:var(--text-muted);">lyrics</span>
      <p style="margin:0.5rem 0 0.25rem;font-weight:600;color:var(--text-primary);">No lyrics found on LRCLIB</p>
      <p style="margin:0 0 0.85rem;font-size:0.8rem;">Click the Edit Lyrics icon above to paste Tanglish/Tamil lyrics or import your own <code>.lrc</code> file for <strong>${escapeHtml(song.title)}</strong>.</p>
    </div>`;
    lyricsContent.innerHTML = html;
    zenLyrics.innerHTML = html;
  }

  function updateActiveLyricLine() {
    if (!parsedLyrics.length) return;
    const t = audio.currentTime + lyricsOffset;
    let idx = -1;
    for (let i = 0; i < parsedLyrics.length; i++) {
      if (t >= parsedLyrics[i].time) idx = i;
      else break;
    }
    if (idx === activeLyricIdx) return;
    activeLyricIdx = idx;

    [lyricsContent, zenLyrics].forEach(container => {
      const lines = container.querySelectorAll('.lyric-line');
      lines.forEach((el, i) => {
        el.classList.toggle('active', i === idx);
        el.classList.toggle('past', i < idx);
      });
      if (idx >= 0 && lines[idx]) {
        lines[idx].scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }

  // Favorite & Playlist Helpers
  function toggleFavorite(id) {
    const idx = state.favorites.indexOf(id);
    if (idx >= 0) {
      state.favorites.splice(idx, 1);
      toast('Removed from Favorites', 'favorite_border');
    } else {
      state.favorites.unshift(id);
      toast('Added to Favorites', 'favorite');
    }
    saveState();
    updateFavFooterUI();
    renderCounts();
    renderCurrentView();
  }

  function addToQueue(id) {
    const s = getSong(id);
    if (!s) return;
    queue.push(id);
    renderQueue();
    toast(`Queued "${s.title}"`, 'playlist_add_check');
  }

  function openAddToPlaylist(songId) {
    const dialog = document.getElementById('add-to-playlist-dialog');
    const list = document.getElementById('atp-list');
    const song = getSong(songId);
    document.getElementById('atp-title').textContent = `Add "${song ? song.title : 'Track'}"`;
    if (!state.playlists.length) {
      list.innerHTML = `<p style="font-size:0.85rem;color:var(--text-secondary);">No playlists yet. Create one below!</p>`;
    } else {
      list.innerHTML = state.playlists.map(pl => {
        const has = pl.tracks.includes(songId);
        return `<button type="button" class="popover-item" style="justify-content:space-between;margin-bottom:0.25rem;background:rgba(15,23,42,0.6);" data-toggle-pl="${escapeHtml(pl.id)}" data-song-id="${songId}">
          <span>${escapeHtml(pl.name)} (${pl.tracks.length})</span>
          <span class="material-icons-round" style="color:${has ? 'var(--accent)' : 'var(--text-muted)'};">${has ? 'check_circle' : 'add_circle_outline'}</span>
        </button>`;
      }).join('');
    }
    dialog.showModal();
  }

  function switchView(view, plId = null) {
    currentView = view;
    activePlaylistId = plId;
    renderCurrentView();
    sidebar.classList.remove('mobile-open');
  }

  function switchPanel(panelName) {
    appShell.classList.add('panel-open');
    document.getElementById('toggle-panel-btn').classList.add('active');
    document.getElementById('toggle-panel-btn').setAttribute('aria-pressed', 'true');
    document.querySelectorAll('.panel-tab').forEach(t => {
      t.setAttribute('aria-selected', String(t.dataset.panel === panelName));
    });
    ['lyrics', 'queue', 'eq', 'focus'].forEach(p => {
      document.getElementById(`panel-${p}`).hidden = p !== panelName;
    });
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    document.querySelectorAll('.theme-swatch').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.themePick === theme));
    });
    saveState();
  }

  // Sleep Timer
  function setSleepTimer(minutes) {
    clearInterval(sleepInterval);
    const label = document.getElementById('sleep-label');
    const icon = document.getElementById('sleep-icon');
    const pop = document.getElementById('sleep-popover');
    if (pop && pop.hidePopover) try { pop.hidePopover(); } catch {}

    if (minutes === 0) {
      sleepRemaining = 0;
      label.textContent = 'Off';
      icon.style.color = '';
      toast('Sleep timer turned off', 'bedtime_off');
      return;
    }
    sleepRemaining = minutes * 60;
    label.textContent = `${minutes}m`;
    icon.style.color = 'var(--accent)';
    toast(`Sleep timer set for ${minutes} minutes`, 'bedtime');

    sleepInterval = setInterval(() => {
      sleepRemaining--;
      if (sleepRemaining <= 0) {
        clearInterval(sleepInterval);
        if (isPlaying) {
          audio.pause();
          isPlaying = false;
          updateTransportUI();
          renderCurrentView();
        }
        label.textContent = 'Off';
        icon.style.color = '';
        toast('Sleep timer finished — playback paused', 'bedtime');
      } else {
        label.textContent = `${Math.ceil(sleepRemaining / 60)}m`;
      }
    }, 1000);
  }

  // Pomodoro Timer
  function updatePomoUI() {
    document.getElementById('pomo-time').textContent = fmtTime(pomoSeconds);
    document.getElementById('pomo-phase').textContent = pomoMode === 'focus' ? 'Deep Work Pomodoro' : 'Short Recharge Break';
    document.getElementById('pomo-start-btn').textContent = pomoRunning ? 'Pause' : 'Start';
    document.getElementById('pomo-mode-btn').textContent = pomoMode === 'focus' ? 'Break' : 'Focus';
  }

  // Playback Readiness Self-Check
  async function runPlaybackSelfCheck() {
    const report = document.getElementById('verify-report');
    report.hidden = false;
    report.innerHTML = `<div class="stat-card"><p class="stat-label">Checking all ${songs.length} Tamil tracks...</p></div>`;
    let ok = 0;
    const failed = [];
    for (const s of songs) {
      try {
        const res = await fetch(s.src, { method: 'HEAD' });
        if (res.ok) ok++;
        else failed.push(`${s.title} (HTTP ${res.status})`);
      } catch {
        failed.push(`${s.title} (fetch error)`);
      }
    }
    report.innerHTML = `<div class="stat-card" style="border-color:${failed.length ? 'var(--danger)' : 'var(--success)'};">
      <p style="margin:0 0 0.25rem;font-weight:700;color:${failed.length ? 'var(--danger)' : 'var(--success)'};">
        ${ok}/${songs.length} tracks reachable &amp; ready to stream
      </p>
      ${failed.length ? `<p style="margin:0;font-size:0.78rem;color:var(--text-secondary);">Issues: ${escapeHtml(failed.join(', '))}</p>` : '<p style="margin:0;font-size:0.78rem;color:var(--text-secondary);">Every single audio file returned HTTP 200 OK.</p>'}
    </div>`;
  }

  // Toggle Tanglish / Original Mode
  function toggleTanglishMode() {
    state.tanglishMode = !state.tanglishMode;
    saveState();
    updateTanglishToggleUI();
    if (rawLyricsSynced || rawLyricsPlain) {
      applyLyricsData(rawLyricsSynced, rawLyricsPlain, rawLyricsStatus);
    }
    toast(state.tanglishMode ? 'Lyrics mode: Tanglish' : 'Lyrics mode: Original Script', 'translate');
  }

  // Pink & Gold Birthday Confetti Burst
  function launchBirthdayConfetti() {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = document.getElementById('confetti-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ['#ec4899', '#f472b6', '#e879f9', '#fb7185', '#fbbf24', '#ffffff'];
    const pieces = Array.from({ length: 85 }, () => ({
      x: canvas.width * (0.2 + Math.random() * 0.6),
      y: canvas.height * 0.48,
      vx: (Math.random() - 0.5) * 14,
      vy: -6 - Math.random() * 11,
      size: 5 + Math.random() * 6,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.25,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 1
    }));
    let frame = 0;
    function tick() {
      frame++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const p of pieces) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.32;
        p.vx *= 0.99;
        p.rot += p.vrot;
        if (frame > 45) p.life -= 0.02;
        if (p.life > 0 && p.y < canvas.height + 20) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
          ctx.restore();
        }
      }
      if (alive && frame < 140) requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    requestAnimationFrame(tick);
  }

  // Event Binding
  function bindEvents() {
    // Birthday Intro Splash (stays on every visit; fades out when opened)
    const gate = document.getElementById('intro-gate');
    const enterBtn = document.getElementById('enter-app-btn');
    if (enterBtn && gate) {
      enterBtn.addEventListener('click', () => {
        ensureAudioContext('', false);
        launchBirthdayConfetti();
        gate.classList.add('hidden-gate');
        toast("Happy Birthday, Deva! Enjoy your songs 💖", 'cake');
      });
    }
    const replayIntroBtn = document.getElementById('replay-intro-btn');
    if (replayIntroBtn && gate) {
      replayIntroBtn.addEventListener('click', () => {
        sidebar.classList.remove('mobile-open');
        gate.classList.remove('hidden-gate');
      });
    }

    // Mobile drawer
    document.getElementById('open-sidebar-btn').addEventListener('click', () => {
      sidebar.classList.add('mobile-open');
      document.getElementById('close-sidebar-btn').style.display = 'grid';
    });
    document.getElementById('close-sidebar-btn').addEventListener('click', () => {
      sidebar.classList.remove('mobile-open');
    });

    // Sidebar navigation
    sidebar.addEventListener('click', e => {
      const nav = e.target.closest('.nav-btn');
      if (!nav) return;
      if (nav.dataset.view) switchView(nav.dataset.view);
      else if (nav.dataset.playlistId) switchView('playlist', nav.dataset.playlistId);
    });

    // Theme swatches
    document.querySelectorAll('.theme-swatch').forEach(b => {
      b.addEventListener('click', () => applyTheme(b.dataset.themePick));
    });

    // Search & Sort
    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value.trim();
      if (currentView !== 'library') switchView('library');
      else renderCurrentView();
    });
    sortSelect.addEventListener('change', () => {
      sortMode = sortSelect.value;
      renderCurrentView();
    });
    genreChipsEl.addEventListener('click', e => {
      const b = e.target.closest('[data-genre]');
      if (!b) return;
      activeGenre = b.dataset.genre;
      renderGenreChips();
      renderCurrentView();
    });

    // Layout toggle
    document.getElementById('layout-toggle-btn').addEventListener('click', () => {
      state.layout = state.layout === 'grid' ? 'list' : 'grid';
      document.getElementById('layout-toggle-icon').textContent = state.layout === 'grid' ? 'view_list' : 'grid_view';
      saveState();
      renderCurrentView();
    });

    // Hero buttons
    document.getElementById('hero-play-btn').addEventListener('click', () => {
      const list = getFilteredSongs();
      if (list.length) playTrack(list[0].id, true);
    });
    document.getElementById('hero-shuffle-btn').addEventListener('click', () => {
      state.shuffle = true;
      updateShuffleUI();
      saveState();
      playNext();
    });
    document.getElementById('hero-lyrics-btn').addEventListener('click', () => switchPanel('lyrics'));
    document.getElementById('hero-surprise-btn').addEventListener('click', () => {
      if (!songs.length) return;
      const pick = songs[Math.floor(Math.random() * songs.length)];
      playTrack(pick.id, true);
      toast(`Surprise pick for Deva: "${pick.title}" ✨`, 'celebration');
    });

    // Mobile Bottom Navigation & Mini-Player Tap-to-Expand
    const mNav = document.getElementById('mobile-bottom-nav');
    if (mNav) {
      mNav.addEventListener('click', e => {
        const btn = e.target.closest('[data-mnav]');
        if (!btn) return;
        const target = btn.dataset.mnav;
        mNav.querySelectorAll('.mobile-nav-item').forEach(b => b.classList.toggle('active', b === btn));
        if (target === 'library') {
          appShell.classList.remove('panel-open');
          switchView('library');
          document.getElementById('main-content').scrollTo({ top: 0, behavior: 'smooth' });
        } else if (target === 'search') {
          appShell.classList.remove('panel-open');
          switchView('library');
          searchInput.focus();
          searchInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (target === 'favorites') {
          appShell.classList.remove('panel-open');
          switchView('favorites');
        } else if (target === 'offline') {
          appShell.classList.remove('panel-open');
          manualOfflineMode = !manualOfflineMode;
          syncOfflineModeUI(true);
          if (manualOfflineMode) switchView('offline');
        } else if (target === 'studio') {
          if (appShell.classList.contains('panel-open')) {
            appShell.classList.remove('panel-open');
          } else {
            switchPanel('lyrics');
          }
        }
      });
    }
    const playerNowTap = document.getElementById('player-now-tap');
    if (playerNowTap) {
      playerNowTap.addEventListener('click', e => {
        if (window.innerWidth <= 820 && !e.target.closest('button')) {
          document.getElementById('zen-dialog').showModal();
        }
      });
    }
    const closePanelBtn = document.getElementById('close-panel-btn');
    if (closePanelBtn) {
      closePanelBtn.addEventListener('click', () => {
        appShell.classList.remove('panel-open');
        const tbtn = document.getElementById('toggle-panel-btn');
        if (tbtn) {
          tbtn.classList.remove('active');
          tbtn.setAttribute('aria-pressed', 'false');
        }
      });
    }

    // Visualizer chips
    document.querySelectorAll('[data-viz]').forEach(b => {
      b.addEventListener('click', () => {
        state.vizMode = b.dataset.viz;
        document.querySelectorAll('[data-viz]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        saveState();
      });
    });

    // Offline Mode Shortcut & Vault Controls
    const offlineBtn = document.getElementById('offline-mode-btn');
    if (offlineBtn) {
      offlineBtn.addEventListener('click', () => {
        manualOfflineMode = !manualOfflineMode;
        syncOfflineModeUI(true);
        if (manualOfflineMode) switchView('offline');
        toast(manualOfflineMode ? 'Entered Offline Mode' : 'Returned to Online Mode', manualOfflineMode ? 'offline_pin' : 'wifi');
      });
    }
    const exitOfflineBtn = document.getElementById('exit-offline-btn');
    if (exitOfflineBtn) {
      exitOfflineBtn.addEventListener('click', () => {
        manualOfflineMode = false;
        syncOfflineModeUI(true);
        switchView('library');
        toast('Exited Offline Mode', 'wifi');
      });
    }
    const dlAllBtn = document.getElementById('offline-download-all-btn');
    if (dlAllBtn) dlAllBtn.addEventListener('click', downloadAllMissingForOffline);
    const clearOffBtn = document.getElementById('offline-clear-all-btn');
    if (clearOffBtn) clearOffBtn.addEventListener('click', clearAllOfflineDownloads);

    // Tactile Click Ripple on Buttons & Cards
    document.addEventListener('pointerdown', e => {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const target = e.target.closest('.pill-btn, .nav-btn, .chip-btn, .play-master-btn, .mobile-nav-item, .song-card');
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 0.7;
      const ripple = document.createElement('span');
      ripple.className = 'click-ripple';
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
      target.appendChild(ripple);
      setTimeout(() => ripple.remove(), 550);
    }, { passive: true });

    // Delegated clicks
    document.body.addEventListener('click', e => {
      if (e.target.closest('[data-stop-prop]')) return;
      const dlBtn = e.target.closest('[data-dl-id]');
      if (dlBtn) { e.stopPropagation(); downloadTrackForOffline(Number(dlBtn.dataset.dlId)); return; }
      const favBtn = e.target.closest('[data-fav-id]');
      if (favBtn) { e.stopPropagation(); toggleFavorite(Number(favBtn.dataset.favId)); return; }
      const qBtn = e.target.closest('[data-queue-id]');
      if (qBtn) { e.stopPropagation(); addToQueue(Number(qBtn.dataset.queueId)); return; }
      const plBtn = e.target.closest('[data-pl-id]');
      if (plBtn) { e.stopPropagation(); openAddToPlaylist(Number(plBtn.dataset.plId)); return; }
      const card = e.target.closest('[data-play-id]');
      if (card) { playTrack(Number(card.dataset.playId)); return; }

      const qRem = e.target.closest('[data-q-remove]');
      if (qRem) { e.stopPropagation(); queue.splice(Number(qRem.dataset.qRemove), 1); renderQueue(); return; }
      const qPlay = e.target.closest('[data-q-play]');
      if (qPlay) {
        const idx = Number(qPlay.dataset.qPlay);
        const [id] = queue.splice(idx, 1);
        renderQueue();
        playTrack(id, true);
        return;
      }

      const lyricBtn = e.target.closest('[data-lyric-time]');
      if (lyricBtn) {
        audio.currentTime = Math.max(0, Number(lyricBtn.dataset.lyricTime) - lyricsOffset);
        return;
      }

      const togglePl = e.target.closest('[data-toggle-pl]');
      if (togglePl) {
        const pl = state.playlists.find(p => p.id === togglePl.dataset.togglePl);
        const sid = Number(togglePl.dataset.songId);
        if (pl) {
          const i = pl.tracks.indexOf(sid);
          if (i >= 0) pl.tracks.splice(i, 1);
          else pl.tracks.push(sid);
          saveState();
          renderPlaylistsSidebar();
          openAddToPlaylist(sid);
          if (currentView === 'playlist') renderCurrentView();
        }
      }
    });

    document.body.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-play-id]')) {
        e.preventDefault();
        playTrack(Number(e.target.dataset.playId));
      }
    });

    // Transport Controls
    playBtn.addEventListener('click', togglePlayback);
    document.getElementById('zen-play-btn').addEventListener('click', togglePlayback);
    document.getElementById('prev-btn').addEventListener('click', playPrev);
    document.getElementById('zen-prev-btn').addEventListener('click', playPrev);
    document.getElementById('next-btn').addEventListener('click', playNext);
    document.getElementById('zen-next-btn').addEventListener('click', playNext);

    shuffleBtn.addEventListener('click', () => {
      state.shuffle = !state.shuffle;
      shuffleDeck = [];
      updateShuffleUI();
      saveState();
      toast(state.shuffle ? 'Shuffle enabled' : 'Shuffle disabled', 'shuffle');
    });
    document.getElementById('zen-shuffle-btn').addEventListener('click', () => shuffleBtn.click());

    repeatBtn.addEventListener('click', () => {
      state.repeat = state.repeat === 'off' ? 'all' : (state.repeat === 'all' ? 'one' : 'off');
      updateRepeatUI();
      saveState();
      toast(`Repeat: ${state.repeat}`, 'repeat');
    });
    document.getElementById('zen-repeat-btn').addEventListener('click', () => repeatBtn.click());

    footerFavBtn.addEventListener('click', () => {
      if (currentId >= 0) toggleFavorite(currentId);
    });

    // Audio Events
    const zenSeek = document.getElementById('zen-seek-slider');
    const zenTimeCur = document.getElementById('zen-time-current');
    const zenTimeDur = document.getElementById('zen-time-duration');
    const miniProgFill = document.getElementById('mobile-mini-progress-fill');

    audio.addEventListener('loadedmetadata', () => {
      durationMap[currentId] = audio.duration;
      const durStr = fmtTime(audio.duration);
      timeDuration.textContent = durStr;
      if (zenTimeDur) zenTimeDur.textContent = durStr;
    });
    audio.addEventListener('timeupdate', () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        const pct = (audio.currentTime / audio.duration) * 100;
        const curStr = fmtTime(audio.currentTime);
        seekSlider.value = pct;
        syncSliderFill(seekSlider);
        timeCurrent.textContent = curStr;
        if (zenSeek) {
          zenSeek.value = pct;
          syncSliderFill(zenSeek);
        }
        if (zenTimeCur) zenTimeCur.textContent = curStr;
        if (miniProgFill) miniProgFill.style.width = `${pct}%`;
        if (loopA !== null && loopB !== null && audio.currentTime >= loopB) {
          audio.currentTime = loopA;
        }
      }
      updateActiveLyricLine();
    });
    if (zenSeek) {
      zenSeek.addEventListener('input', () => {
        syncSliderFill(zenSeek);
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          audio.currentTime = (zenSeek.value / 100) * audio.duration;
        }
      });
    }
    audio.addEventListener('ended', () => {
      if (state.repeat === 'one') {
        audio.currentTime = 0;
        audio.play().catch(() => {});
      } else {
        playNext();
      }
    });
    audio.addEventListener('waiting', () => {
      if (isPlaying) document.getElementById('footer-art-icon').textContent = 'hourglass_top';
    });
    audio.addEventListener('playing', () => {
      isPlaying = true;
      updateTransportUI();
      preloadNextSong();
    });
    audio.addEventListener('error', () => {
      const s = getSong(currentId);
      if (!s || !audio.getAttribute('src')) return;
      if (retriedTrackId !== s.id) {
        retriedTrackId = s.id;
        setTimeout(() => {
          if (currentId !== s.id) return;
          audio.src = `${s.src}?retry=${Date.now()}`;
          audio.load();
          audio.play().catch(() => {});
        }, 400);
        return;
      }
      isPlaying = false;
      updateTransportUI();
      toast(`Network slow for "${s.title}" — tap Play to retry`, 'error');
    });

    seekSlider.addEventListener('input', () => {
      syncSliderFill(seekSlider);
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        audio.currentTime = (seekSlider.value / 100) * audio.duration;
      }
    });

    volumeSlider.addEventListener('input', () => {
      syncSliderFill(volumeSlider);
      const v = volumeSlider.value / 100;
      audio.muted = false;
      audio.volume = v;
      state.volume = v;
      if (v > 0) prevVolume = v;
      updateVolumeIcon();
      saveState();
    });

    document.getElementById('mute-btn').addEventListener('click', () => {
      if (audio.volume > 0 && !audio.muted) {
        prevVolume = audio.volume;
        audio.muted = true;
        volumeSlider.value = 0;
      } else {
        audio.muted = false;
        audio.volume = prevVolume || 0.8;
        volumeSlider.value = Math.round(audio.volume * 100);
      }
      syncSliderFill(volumeSlider);
      updateVolumeIcon();
    });

    // Studio Panel Tabs & Toggle
    document.querySelectorAll('.panel-tab').forEach(t => {
      t.addEventListener('click', () => switchPanel(t.dataset.panel));
    });
    document.getElementById('toggle-panel-btn').addEventListener('click', () => {
      const open = appShell.classList.toggle('panel-open');
      const btn = document.getElementById('toggle-panel-btn');
      btn.classList.toggle('active', open);
      btn.setAttribute('aria-pressed', String(open));
    });
    document.getElementById('quick-lyrics-btn').addEventListener('click', () => switchPanel('lyrics'));
    document.getElementById('quick-queue-btn').addEventListener('click', () => switchPanel('queue'));
    document.getElementById('clear-queue-btn').addEventListener('click', () => { queue = []; renderQueue(); });

    // Lyrics Controls + Tanglish Toggle
    document.getElementById('lyrics-tanglish-btn').addEventListener('click', toggleTanglishMode);
    document.getElementById('zen-tanglish-btn').addEventListener('click', toggleTanglishMode);
    document.getElementById('lyrics-smaller-btn').addEventListener('click', () => {
      state.lyricsSize = Math.max(0.85, state.lyricsSize - 0.1);
      document.documentElement.style.setProperty('--lyrics-size', `${state.lyricsSize}rem`);
      saveState();
    });
    document.getElementById('lyrics-larger-btn').addEventListener('click', () => {
      state.lyricsSize = Math.min(1.85, state.lyricsSize + 0.1);
      document.documentElement.style.setProperty('--lyrics-size', `${state.lyricsSize}rem`);
      saveState();
    });
    document.getElementById('lyrics-offset-minus').addEventListener('click', () => {
      lyricsOffset -= 1;
      lyricsOffsetLabel.hidden = lyricsOffset === 0;
      lyricsOffsetLabel.textContent = `Lyrics sync offset: ${lyricsOffset > 0 ? '+' : ''}${lyricsOffset}s`;
    });
    document.getElementById('lyrics-offset-plus').addEventListener('click', () => {
      lyricsOffset += 1;
      lyricsOffsetLabel.hidden = lyricsOffset === 0;
      lyricsOffsetLabel.textContent = `Lyrics sync offset: ${lyricsOffset > 0 ? '+' : ''}${lyricsOffset}s`;
    });
    document.getElementById('lyrics-copy-btn').addEventListener('click', () => {
      const txt = parsedLyrics.length ? parsedLyrics.map(l => l.text).join('\n') : plainLyrics;
      if (!txt) { toast('No lyrics to copy yet', 'info'); return; }
      navigator.clipboard?.writeText(txt).then(() => toast('Lyrics copied!', 'content_copy'));
    });

    // Custom LRC Editor & Import
    const lyricsTextarea = document.getElementById('lyrics-textarea');
    document.getElementById('lyrics-edit-btn').addEventListener('click', () => {
      if (currentId < 0) { toast('Select a song first', 'info'); return; }
      lyricsTextarea.value = customLyrics[currentId] || rawLyricsSynced || rawLyricsPlain || '';
      document.getElementById('lyrics-dialog').showModal();
    });
    document.getElementById('lyrics-import-file-btn').addEventListener('click', () => {
      document.getElementById('lrc-file-input').click();
    });
    document.getElementById('lrc-file-input').addEventListener('change', e => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        lyricsTextarea.value = String(reader.result || '');
        toast(`Loaded "${file.name}"`, 'lyrics');
      };
      reader.readAsText(file, 'utf-8');
    });
    document.getElementById('lyrics-convert-btn').addEventListener('click', () => {
      if (!window.TamilTranslit) return;
      lyricsTextarea.value = window.TamilTranslit.toTanglish(lyricsTextarea.value);
      toast('Converted Tamil text to Tanglish', 'translate');
    });
    document.getElementById('lyrics-save-custom-btn').addEventListener('click', () => {
      if (currentId < 0) return;
      const val = lyricsTextarea.value.trim();
      if (val) {
        customLyrics[currentId] = val;
        saveCustomLyrics();
        applyLyricsText(val, 'Custom Lyrics (Local)');
        toast('Custom lyrics saved locally', 'check_circle');
      }
      document.getElementById('lyrics-dialog').close();
    });
    document.getElementById('lyrics-clear-custom-btn').addEventListener('click', () => {
      if (currentId < 0) return;
      delete customLyrics[currentId];
      saveCustomLyrics();
      const s = getSong(currentId);
      if (s) fetchLyricsForTrack(s);
      document.getElementById('lyrics-dialog').close();
    });

    // EQ Controls
    document.querySelectorAll('[data-band]').forEach(sl => {
      sl.addEventListener('input', () => {
        const i = Number(sl.dataset.band);
        const v = Number(sl.value);
        state.eq[i] = v;
        syncSliderFill(sl);
        document.getElementById(`eq-val-${i}`).textContent = `${v > 0 ? '+' : ''}${v}dB`;
        if (eqFilters[i]) eqFilters[i].gain.value = v;
        saveState();
      });
    });
    document.querySelectorAll('[data-eq-preset]').forEach(b => {
      b.addEventListener('click', () => {
        const vals = EQ_PRESETS[b.dataset.eqPreset] || EQ_PRESETS.flat;
        vals.forEach((v, i) => {
          state.eq[i] = v;
          const sl = document.querySelector(`[data-band="${i}"]`);
          if (sl) { sl.value = v; syncSliderFill(sl); }
          document.getElementById(`eq-val-${i}`).textContent = `${v > 0 ? '+' : ''}${v}dB`;
          if (eqFilters[i]) eqFilters[i].gain.value = v;
        });
        saveState();
        toast(`EQ preset: ${b.textContent}`, 'equalizer');
      });
    });
    document.getElementById('eq-reset-btn').addEventListener('click', () => {
      document.querySelector('[data-eq-preset="flat"]').click();
    });

    // Speed & A-B Loop
    const speedSlider = document.getElementById('speed-slider');
    speedSlider.addEventListener('input', () => {
      syncSliderFill(speedSlider);
      state.speed = Number(speedSlider.value);
      audio.playbackRate = state.speed;
      document.getElementById('speed-label').textContent = `${state.speed.toFixed(2)}x`;
      saveState();
    });
    document.querySelectorAll('[data-speed]').forEach(b => {
      b.addEventListener('click', () => {
        speedSlider.value = b.dataset.speed;
        speedSlider.dispatchEvent(new Event('input'));
      });
    });
    document.getElementById('ab-set-a').addEventListener('click', () => { loopA = audio.currentTime; updateABUI(); toast(`Loop A set at ${fmtTime(loopA)}`, 'repeat'); });
    document.getElementById('ab-set-b').addEventListener('click', () => {
      if (loopA === null) loopA = 0;
      loopB = Math.max(loopA + 1, audio.currentTime);
      updateABUI();
      toast(`Looping ${fmtTime(loopA)} → ${fmtTime(loopB)}`, 'repeat');
    });
    document.getElementById('ab-clear').addEventListener('click', () => { loopA = null; loopB = null; updateABUI(); });

    // Ambient Noise Sliders
    document.querySelectorAll('[data-ambient]').forEach(sl => {
      sl.addEventListener('input', () => {
        syncSliderFill(sl);
        setAmbientVolume(sl.dataset.ambient, Number(sl.value));
      });
    });

    // Sleep timer popover
    document.querySelectorAll('[data-sleep]').forEach(b => {
      b.addEventListener('click', () => setSleepTimer(Number(b.dataset.sleep)));
    });

    // Pomodoro timer
    document.getElementById('pomo-start-btn').addEventListener('click', () => {
      if (pomoRunning) {
        clearInterval(pomoInterval);
        pomoRunning = false;
      } else {
        pomoRunning = true;
        pomoInterval = setInterval(() => {
          pomoSeconds--;
          if (pomoSeconds <= 0) {
            clearInterval(pomoInterval);
            pomoRunning = false;
            toast(pomoMode === 'focus' ? 'Focus session complete! Time for a break.' : 'Break finished! Ready to focus.', 'spa');
            pomoMode = pomoMode === 'focus' ? 'break' : 'focus';
            pomoSeconds = pomoMode === 'focus' ? 25 * 60 : 5 * 60;
          }
          updatePomoUI();
        }, 1000);
      }
      updatePomoUI();
    });
    document.getElementById('pomo-reset-btn').addEventListener('click', () => {
      clearInterval(pomoInterval);
      pomoRunning = false;
      pomoSeconds = pomoMode === 'focus' ? 25 * 60 : 5 * 60;
      updatePomoUI();
    });
    document.getElementById('pomo-mode-btn').addEventListener('click', () => {
      clearInterval(pomoInterval);
      pomoRunning = false;
      pomoMode = pomoMode === 'focus' ? 'break' : 'focus';
      pomoSeconds = pomoMode === 'focus' ? 25 * 60 : 5 * 60;
      updatePomoUI();
    });

    // Playlist Create / Rename / Delete
    let editingPlaylistId = null;
    const plDialog = document.getElementById('playlist-dialog');
    const plInput = document.getElementById('playlist-name-input');
    document.getElementById('new-playlist-btn').addEventListener('click', () => {
      editingPlaylistId = null;
      document.getElementById('playlist-dialog-title').textContent = 'Create Playlist';
      plInput.value = '';
      plDialog.showModal();
    });
    document.getElementById('atp-create-new').addEventListener('click', () => {
      document.getElementById('add-to-playlist-dialog').close();
      editingPlaylistId = null;
      document.getElementById('playlist-dialog-title').textContent = 'Create Playlist';
      plInput.value = '';
      plDialog.showModal();
    });
    plDialog.addEventListener('close', () => {
      if (plDialog.returnValue === 'save' && plInput.value.trim()) {
        if (editingPlaylistId) {
          const pl = state.playlists.find(p => p.id === editingPlaylistId);
          if (pl) pl.name = plInput.value.trim();
        } else {
          const np = { id: 'pl_' + Date.now(), name: plInput.value.trim(), tracks: [] };
          state.playlists.push(np);
          toast(`Playlist "${np.name}" created`, 'queue_music');
        }
        saveState();
        renderPlaylistsSidebar();
        renderCurrentView();
      }
      plDialog.returnValue = '';
    });

    document.getElementById('collection-play-btn').addEventListener('click', () => {
      let ids = [];
      if (currentView === 'favorites') ids = [...state.favorites];
      else if (currentView === 'recent') ids = [...state.recent];
      else if (currentView === 'playlist') {
        const pl = state.playlists.find(p => p.id === activePlaylistId);
        if (pl) ids = [...pl.tracks];
      }
      if (ids.length) {
        queue = ids.slice(1);
        renderQueue();
        playTrack(ids[0], true);
      }
    });
    document.getElementById('collection-rename-btn').addEventListener('click', () => {
      const pl = state.playlists.find(p => p.id === activePlaylistId);
      if (!pl) return;
      editingPlaylistId = pl.id;
      document.getElementById('playlist-dialog-title').textContent = 'Rename Playlist';
      plInput.value = pl.name;
      plDialog.showModal();
    });
    document.getElementById('collection-delete-btn').addEventListener('click', () => {
      state.playlists = state.playlists.filter(p => p.id !== activePlaylistId);
      saveState();
      renderPlaylistsSidebar();
      switchView('library');
      toast('Playlist deleted', 'delete');
    });

    // Track Info Modal
    document.getElementById('footer-info-btn').addEventListener('click', () => {
      openTrackInfoModal(getSong(currentId) || songs[0]);
    });

    // Dialog Openers
    document.getElementById('open-shortcuts-btn').addEventListener('click', () => document.getElementById('shortcuts-dialog').showModal());
    document.getElementById('open-zen-btn').addEventListener('click', () => document.getElementById('zen-dialog').showModal());

    // Stats Export / Import / Self-Check / Clear Local Audio
    document.getElementById('export-data-btn').addEventListener('click', () => {
      const payload = { exportedAt: new Date().toISOString(), state, customLyrics, customUrls };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'azure-tamil-pro-backup.json';
      a.click();
      URL.revokeObjectURL(a.href);
      toast('Backup JSON exported', 'download');
    });
    document.getElementById('import-data-input').addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          if (parsed.state) state = { ...defaultState, ...parsed.state };
          if (parsed.customLyrics) customLyrics = parsed.customLyrics;
          if (parsed.customUrls) customUrls = parsed.customUrls;
          saveState();
          saveCustomLyrics();
          saveCustomUrls();
          applyTheme(state.theme);
          updateTanglishToggleUI();
          renderPlaylistsSidebar();
          renderCounts();
          renderCurrentView();
          toast('Backup restored successfully!', 'check_circle');
        } catch {
          toast('Invalid backup JSON file', 'error');
        }
      };
      reader.readAsText(file);
    });
    document.getElementById('verify-all-btn').addEventListener('click', runPlaybackSelfCheck);

    // Global Keyboard Shortcuts
    window.addEventListener('keydown', e => {
      if (e.target.matches('input, textarea, select')) return;
      const key = e.key.toLowerCase();
      if (e.key === ' ') { e.preventDefault(); togglePlayback(); }
      else if (e.key === 'ArrowRight' && e.shiftKey) { playNext(); }
      else if (e.key === 'ArrowLeft' && e.shiftKey) { playPrev(); }
      else if (e.key === 'ArrowRight') { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 5); }
      else if (e.key === 'ArrowLeft') { audio.currentTime = Math.max(0, audio.currentTime - 5); }
      else if (e.key === 'ArrowUp') {
        e.preventDefault();
        volumeSlider.value = Math.min(100, Number(volumeSlider.value) + 5);
        volumeSlider.dispatchEvent(new Event('input'));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        volumeSlider.value = Math.max(0, Number(volumeSlider.value) - 5);
        volumeSlider.dispatchEvent(new Event('input'));
      } else if (key === 'm') { document.getElementById('mute-btn').click(); }
      else if (key === 's') { shuffleBtn.click(); }
      else if (key === 'r') { repeatBtn.click(); }
      else if (key === 'h') { if (currentId >= 0) toggleFavorite(currentId); }
      else if (key === 'l') { switchPanel('lyrics'); }
      else if (key === 'q') { switchPanel('queue'); }
      else if (key === 't') { toggleTanglishMode(); }
      else if (key === 'f') {
        const z = document.getElementById('zen-dialog');
        if (z.open) z.close(); else z.showModal();
      } else if (e.key === '/') {
        e.preventDefault();
        searchInput.focus();
      } else if (e.key === '?') {
        document.getElementById('shortcuts-dialog').showModal();
      }
    });
  }

  init();
})();
