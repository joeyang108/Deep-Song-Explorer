/**
 * Deep Song Explorer — Mobile PWA Client Application Logic
 */

let currentDossier = null;
let chatHistory = [];

document.addEventListener('DOMContentLoaded', () => {
  // 1. Register Service Worker for PWA
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('SW registration failed:', err);
      });
    });
  }

  // 2. Initialize UI Event Handlers
  initTabNavigation();
  initSearchDrawer();
  initChatSystem();
  loadHistoryChips();
});

/* =====================================================================
   TAB NAVIGATION SYSTEM
   ===================================================================== */
function initTabNavigation() {
  const tabButtons = document.querySelectorAll('.tab-btn');
  const tabPanels = document.querySelectorAll('.tab-panel');

  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-tab');

      tabButtons.forEach((b) => b.classList.remove('active'));
      tabPanels.forEach((p) => p.classList.remove('active'));

      btn.classList.add('active');
      const targetPanel = document.getElementById(targetId);
      if (targetPanel) {
        targetPanel.classList.add('active');
      }

      // Scroll to top of panel smoothly
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
}

/* =====================================================================
   SEARCH & HISTORY DRAWER
   ===================================================================== */
let albumsLoadedForQuery = '';
let selectedAlbumConfirmed = false;
const clientAlbumsCache = new Map();

function initSearchDrawer() {
  const toggleBtn = document.getElementById('search-toggle-btn');
  const drawer = document.getElementById('search-drawer');
  const searchForm = document.getElementById('search-form');
  const refreshBtn = document.getElementById('refresh-dossier-btn');
  const findAlbumsBtn = document.getElementById('find-albums-btn');
  const songInput = document.getElementById('song-input');
  const artistInput = document.getElementById('artist-input');
  const albumRow = document.getElementById('album-select-row');
  const albumSelect = document.getElementById('album-select');
  const albumHint = document.getElementById('album-select-hint');

  const resetAlbumSelector = () => {
    albumsLoadedForQuery = '';
    selectedAlbumConfirmed = false;
    albumSelect.innerHTML = '';
    albumRow.classList.add('hidden');
    if (albumHint) albumHint.classList.add('hidden');
    albumSelect.classList.remove('album-highlight');
  };

  songInput.addEventListener('input', resetAlbumSelector);
  artistInput.addEventListener('input', resetAlbumSelector);
  albumSelect.addEventListener('change', () => {
    selectedAlbumConfirmed = true;
    albumSelect.classList.remove('album-highlight');
  });

  toggleBtn.addEventListener('click', () => {
    drawer.classList.toggle('collapsed');
  });

  refreshBtn.addEventListener('click', () => {
    if (!currentDossier || !currentDossier.song) {
      alert('Please select or search a song first.');
      return;
    }
    fetchDossier(
      currentDossier.song.artist,
      currentDossier.song.title,
      true,
      currentDossier.song.album || ''
    );
  });

  if (findAlbumsBtn) {
    findAlbumsBtn.addEventListener('click', async () => {
      const song = songInput.value.trim();
      const artist = artistInput.value.trim();
      if (!song || !artist) {
        alert('Please enter both Song Name and Artist Name first.');
        return;
      }
      const albums = await loadCandidateAlbums(song, artist);
      if (albums && albums.length > 0) {
        if (albumHint) albumHint.classList.remove('hidden');
        albumSelect.classList.add('album-highlight');
        albumSelect.focus();
        selectedAlbumConfirmed = true;
      }
    });
  }

  searchForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const song = songInput.value.trim();
    const artist = artistInput.value.trim();

    if (!song || !artist) return;

    const queryKey = `${song.toLowerCase()}::${artist.toLowerCase()}`;

    // Prompt user always to pick/confirm right album:
    // If albums haven't been loaded or confirmed yet for this song+artist, pause & prompt
    if (albumsLoadedForQuery !== queryKey || !selectedAlbumConfirmed) {
      const albums = await loadCandidateAlbums(song, artist);
      if (albums && albums.length > 0) {
        if (albumHint) albumHint.classList.remove('hidden');
        albumSelect.classList.add('album-highlight');
        albumSelect.focus();
        selectedAlbumConfirmed = true;
        return;
      }
    }

    const selectedAlbum = albumSelect.value || '';
    fetchDossier(artist, song, false, selectedAlbum);
    drawer.classList.add('collapsed');
  });
}

function cleanAlbumTitle(title) {
  return title
    .replace(/\s*\((?:deluxe|anniversary|expanded|remastered|bonus|special|collector'?s?|edition|version|\d+th)[^)]*\)/gi, '')
    .replace(/\s*-\s*(?:deluxe|anniversary|expanded|remastered|bonus|edition|version|\d+th).*/gi, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .trim();
}

async function fetchCandidateAlbumsDirect(song, artist) {
  const cleanSong = song.trim();
  const cleanArtist = artist.trim();
  const albumsByNorm = {};

  // 1. Query iTunes Official Store Catalog (free, high quality, official albums prioritized)
  try {
    const term = `${cleanSong} ${cleanArtist}`;
    const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=50`;
    const res = await fetch(itunesUrl);
    if (res.ok) {
      const data = await res.json();
      for (const item of (data.results || [])) {
        const itemArtist = (item.artistName || '').trim();
        const itemTrack = (item.trackName || '').trim();
        const itemCollection = (item.collectionName || '').trim();

        // Exact or strong artist match, skip tributes/karaoke/various artists
        if (
          !itemArtist.toLowerCase().includes(cleanArtist.toLowerCase()) &&
          !cleanArtist.toLowerCase().includes(itemArtist.toLowerCase())
        ) {
          continue;
        }

        const normSong = cleanSong.toLowerCase().replace(/[^a-z0-9]+/g, '');
        const normTrack = itemTrack.toLowerCase().replace(/[^a-z0-9]+/g, '');
        if (!normTrack.includes(normSong) && !normSong.includes(normTrack)) {
          continue;
        }

        if (/tribute|karaoke|originally performed|instrumental|cover/i.test(itemTrack) ||
          /tribute|karaoke|various artists/i.test(itemCollection)) {
          continue;
        }

        // Clean album name & determine type
        const displayAlbum = cleanAlbumTitle(itemCollection);
        if (!displayAlbum) continue;
        const normKey = displayAlbum.toLowerCase().replace(/[^a-z0-9]+/g, '');
        if (!normKey) continue;

        let typeLabel = 'Studio Album';
        let priority = 1;
        if (/live/i.test(itemCollection) || /live/i.test(itemTrack)) {
          typeLabel = 'Live Album';
          priority = 3;
        } else if (/greatest hits|best of|anthology|collection/i.test(itemCollection)) {
          typeLabel = 'Compilation';
          priority = 4;
        } else if (/- EP|\bEP\b/i.test(itemCollection)) {
          typeLabel = 'EP';
          priority = 5;
        } else if (/- Single|\bSingle\b/i.test(itemCollection)) {
          // Skip singles if looking for album versions
          continue;
        }

        const dateStr = item.releaseDate || '';
        const m = dateStr.match(/\b(\d{4})\b/);
        const year = m ? parseInt(m[1], 10) : null;

        const candidate = {
          album: displayAlbum,
          year,
          type: typeLabel,
          priority,
          artist: itemArtist,
          song: itemTrack,
        };

        const existing = albumsByNorm[normKey];
        if (!existing) {
          albumsByNorm[normKey] = candidate;
        } else {
          // Keep the earliest release year and higher priority
          if (candidate.priority < existing.priority) {
            albumsByNorm[normKey] = candidate;
          } else if (candidate.priority === existing.priority && candidate.year && existing.year && candidate.year < existing.year) {
            existing.year = candidate.year;
          }
        }
      }
    }
  } catch (err) {
    console.warn('iTunes album search fallback error:', err);
  }

  // 2. Query MusicBrainz with strict status:official and primarytype:album
  try {
    const mbQuery = `recording:"${cleanSong}" AND artist:"${cleanArtist}" AND status:official AND primarytype:album`;
    const mbUrl = `https://musicbrainz.org/ws/2/recording/?query=${encodeURIComponent(mbQuery)}&fmt=json&limit=25`;
    const mbRes = await fetch(mbUrl, { headers: { Accept: 'application/json' } });
    if (mbRes.ok) {
      const mbData = await mbRes.json();
      for (const rec of (mbData.recordings || [])) {
        const credits = rec['artist-credit'] || [];
        const artistName = credits[0]?.name || cleanArtist;
        if (
          !artistName.toLowerCase().includes(cleanArtist.toLowerCase()) &&
          !cleanArtist.toLowerCase().includes(artistName.toLowerCase())
        ) {
          continue;
        }
        for (const rel of (rec.releases || [])) {
          if (rel.status !== 'Official') continue;
          const rg = rel['release-group'] || {};
          if (rg['primary-type'] !== 'Album') continue;
          const sTypes = rg['secondary-types'] || [];
          if (sTypes.includes('Live')) continue; // Skip live bootlegs/recordings

          const albTitle = cleanAlbumTitle(rel.title || '');
          if (!albTitle) continue;
          const normKey = albTitle.toLowerCase().replace(/[^a-z0-9]+/g, '');
          if (!normKey) continue;

          const dateStr = rel.date || '';
          const m = dateStr.match(/\b(\d{4})\b/);
          const year = m ? parseInt(m[1], 10) : null;

          if (!albumsByNorm[normKey]) {
            albumsByNorm[normKey] = {
              album: albTitle,
              year,
              type: 'Studio Album',
              priority: 1,
              artist: artistName,
              song: rec.title || cleanSong,
            };
          } else if (year && (!albumsByNorm[normKey].year || year < albumsByNorm[normKey].year)) {
            albumsByNorm[normKey].year = year;
          }
        }
      }
    }
  } catch (err) {
    console.warn('MusicBrainz official album lookup error:', err);
  }

  const results = Object.values(albumsByNorm);
  results.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const ya = a.year || 9999;
    const yb = b.year || 9999;
    if (ya !== yb) return ya - yb;
    return a.album.localeCompare(b.album);
  });

  return results;
}

async function loadCandidateAlbums(song, artist) {
  const findAlbumsBtn = document.getElementById('find-albums-btn');
  const albumRow = document.getElementById('album-select-row');
  const albumSelect = document.getElementById('album-select');
  const queryKey = `${song.toLowerCase()}::${artist.toLowerCase()}`;

  if (clientAlbumsCache.has(queryKey)) {
    const cachedAlbums = clientAlbumsCache.get(queryKey);
    renderAlbumOptions(cachedAlbums, song, artist);
    albumsLoadedForQuery = queryKey;
    albumRow.classList.remove('hidden');
    return cachedAlbums;
  }

  const originalBtnText = findAlbumsBtn ? findAlbumsBtn.innerHTML : '';
  if (findAlbumsBtn) {
    findAlbumsBtn.disabled = true;
    findAlbumsBtn.innerHTML = '<span>Scanning Albums...</span>';
  }

  try {
    let albums = [];
    if (window.location.protocol === 'file:') {
      albums = await fetchCandidateAlbumsDirect(song, artist);
    } else {
      try {
        const url = `/api/albums?song=${encodeURIComponent(song)}&artist=${encodeURIComponent(artist)}`;
        const res = await fetch(url);
        const data = await res.json();
        albums = data.albums || [];
      } catch (_apiErr) {
        albums = await fetchCandidateAlbumsDirect(song, artist);
      }
    }

    clientAlbumsCache.set(queryKey, albums);
    renderAlbumOptions(albums, song, artist);
    albumsLoadedForQuery = queryKey;
    albumRow.classList.remove('hidden');
    return albums;
  } catch (err) {
    console.error('Error fetching candidate albums:', err);
    return [];
  } finally {
    if (findAlbumsBtn) {
      findAlbumsBtn.disabled = false;
      findAlbumsBtn.innerHTML = originalBtnText;
    }
  }
}

function renderAlbumOptions(albums, song, artist) {
  const albumSelect = document.getElementById('album-select');
  albumSelect.innerHTML = '';

  if (!albums || albums.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Auto-detect Album (No exact MusicBrainz releases found)';
    albumSelect.appendChild(opt);
  } else {
    albums.forEach((item) => {
      const opt = document.createElement('option');
      opt.value = item.album;
      opt.dataset.year = item.year || '';
      opt.dataset.artist = item.artist || artist;
      opt.dataset.song = item.song || song;
      const yearStr = item.year ? ` (${item.year})` : '';
      const typeStr = item.type ? ` • ${item.type}` : '';
      opt.textContent = `${item.album}${yearStr}${typeStr}`;
      albumSelect.appendChild(opt);
    });
  }
}

/* =====================================================================
   LOAD HISTORY CHIPS
   ===================================================================== */
async function loadHistoryChips() {
  const container = document.getElementById('history-chips-container');
  const countBadge = document.getElementById('history-count');

  try {
    const res = await fetch('/api/history');
    const data = await res.json();
    const items = data.items || [];

    countBadge.textContent = items.length;
    container.innerHTML = '';

    if (items.length === 0) {
      container.innerHTML = '<span class="chip-skeleton">No cached songs yet. Search above!</span>';
      return;
    }

    items.forEach((item) => {
      const chip = document.createElement('button');
      chip.className = 'chip-btn';
      chip.type = 'button';
      const albumBadge = item.album ? ` <span style="opacity:0.65;font-size:0.72rem;">(${escapeHtml(item.album)})</span>` : '';
      chip.innerHTML = `
        <span>${escapeHtml(item.title)}</span>
        <span class="chip-artist">${escapeHtml(item.artist)}</span>${albumBadge}
      `;
      chip.addEventListener('click', () => {
        fetchDossier(item.artist, item.title, false, item.album || '');
        document.getElementById('search-drawer').classList.add('collapsed');
      });
      container.appendChild(chip);
    });

    // Auto-load the first/most recent item if no song is loaded yet
    if (!currentDossier && items.length > 0) {
      fetchDossier(items[0].artist, items[0].title, false, items[0].album || '');
    }
  } catch (err) {
    console.error('Error loading history:', err);
    container.innerHTML = '<span class="chip-skeleton">Failed to load cached items</span>';
  }
}

/* =====================================================================
   FETCH & RENDER DOSSIER
   ===================================================================== */
async function fetchDossier(artist, song, refresh = false, album = '') {
  const albumNote = album ? ` on "${album}"` : '';
  showLoading(true, `Digging into "${song}" by ${artist}${albumNote}...`);

  if (window.location.protocol === 'file:') {
    const albumSelect = document.getElementById('album-select');
    const selectedOpt = albumSelect && albumSelect.selectedOptions ? albumSelect.selectedOptions[0] : null;
    const resolvedSong = (selectedOpt && selectedOpt.dataset.song) || song;
    const resolvedArtist = (selectedOpt && selectedOpt.dataset.artist) || artist;
    const resolvedAlbum = album || (selectedOpt && selectedOpt.value) || 'Selected Album';
    const resolvedYear = (selectedOpt && selectedOpt.dataset.year) || '—';

    const previewDossier = {
      song: {
        title: resolvedSong,
        artist: resolvedArtist,
        album: resolvedAlbum,
        year: resolvedYear,
      },
      creative_spark: `Local UI Preview Mode: Ready to synthesize "${resolvedSong}" by ${resolvedArtist} specifically from the album "${resolvedAlbum}" (${resolvedYear}) once deployed to Render.`,
      trivia: [
        `Target Album Locked: "${resolvedAlbum}" (${resolvedYear})`,
      ],
      articles: [],
      discography_summary: `Selected Album: ${resolvedAlbum} (${resolvedYear})`,
      discography_context: [
        {
          title: resolvedAlbum,
          release_date: String(resolvedYear),
          allmusic_rating: '★★★★★',
          relationship: '▶ CURRENT',
          is_current: true,
        },
      ],
    };
    currentDossier = previewDossier;
    renderDossier(previewDossier, 'preview');
    showLoading(false);
    return;
  }

  try {
    let url = `/api/dossier?artist=${encodeURIComponent(artist)}&song=${encodeURIComponent(song)}&refresh=${refresh}`;
    if (album) {
      url += `&album=${encodeURIComponent(album)}`;
    }
    const res = await fetch(url);

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || `Server error (${res.status})`);
    }

    const json = await res.json();
    currentDossier = json.dossier;
    renderDossier(json.dossier, json.source);
    loadHistoryChips();
  } catch (err) {
    alert(`Could not load dossier: ${err.message}`);
  } finally {
    showLoading(false);
  }
}

function renderDossier(dossier, source = 'cache') {
  if (!dossier || !dossier.song) return;

  const song = dossier.song;

  // 1. Hero Card
  document.getElementById('hero-song-title').textContent = song.title;
  document.getElementById('hero-artist-name').textContent = song.artist;
  document.getElementById('hero-album-name').textContent = song.album || 'Unknown Album';
  document.getElementById('hero-release-year').textContent = song.year || '—';

  const sourceBadge = document.getElementById('badge-source');
  sourceBadge.textContent = source === 'cache' ? '⚡ Instant Cache' : '🌐 Fresh Scraped';

  const resolvedBadge = document.getElementById('badge-resolved');
  if (song.original_query && song.original_query.toLowerCase() !== song.title.toLowerCase()) {
    resolvedBadge.classList.remove('hidden');
    resolvedBadge.textContent = `Auto-Resolved from "${song.original_query}"`;
  } else {
    resolvedBadge.classList.add('hidden');
  }

  // 2. Tab 1: Spark & Lore
  const sparkEl = document.getElementById('spark-body-content');
  if (dossier.creative_spark) {
    sparkEl.innerHTML = dossier.creative_spark
      .split('\n\n')
      .map((p) => `<p>${escapeHtml(p)}</p>`)
      .join('');
  } else {
    sparkEl.innerHTML = '<p>No creative spark accounts found for this track.</p>';
  }

  // Trivia
  const triviaContainer = document.getElementById('trivia-container');
  triviaContainer.innerHTML = '';
  if (dossier.trivia && dossier.trivia.length > 0) {
    dossier.trivia.forEach((t) => {
      const div = document.createElement('div');
      div.className = 'trivia-item';
      div.textContent = t;
      triviaContainer.appendChild(div);
    });
  } else {
    triviaContainer.innerHTML = '<div class="trivia-item">No specific happy accidents or trivia archived.</div>';
  }

  // Articles Archive
  const articlesContainer = document.getElementById('articles-container');
  articlesContainer.innerHTML = '';
  if (dossier.articles && dossier.articles.length > 0) {
    dossier.articles.forEach((a) => {
      const link = document.createElement('a');
      link.className = 'article-row-link';
      link.href = a.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.innerHTML = `
        <span class="art-title">${escapeHtml(a.title)}</span>
        <span class="art-pub">${escapeHtml(a.source_name || 'Link ↗')}</span>
      `;
      articlesContainer.appendChild(link);
    });
  } else {
    articlesContainer.innerHTML = '<p class="timeline-hint">No external article links archived.</p>';
  }

  // 3. Tab 2: Studio Sanctuary
  const sanctuary = dossier.studio_sanctuary;
  if (sanctuary) {
    document.getElementById('facility-name-text').textContent = sanctuary.facility_name || 'Sanctuary Facility';
    document.getElementById('facility-location-text').textContent = sanctuary.location || 'Undisclosed Location';
    document.getElementById('why-chosen-text').textContent = sanctuary.why_chosen || 'Chosen for private artistic isolation.';

    // Prior landmarks
    const landmarksList = document.getElementById('prior-landmarks-list');
    landmarksList.innerHTML = '';
    (sanctuary.prior_landmarks || []).forEach((lm) => {
      const li = document.createElement('li');
      li.textContent = lm;
      landmarksList.appendChild(li);
    });

    // Peers
    const peersList = document.getElementById('contemporary-peers-list');
    peersList.innerHTML = '';
    (sanctuary.contemporary_peers || []).forEach((cp) => {
      const li = document.createElement('li');
      li.textContent = cp;
      peersList.appendChild(li);
    });

    // Producers & Collaborators
    const producersContainer = document.getElementById('producers-container');
    producersContainer.innerHTML = '';
    (sanctuary.producers || []).forEach((prod) => {
      const item = document.createElement('div');
      item.className = 'producer-item';
      const relatedWorks = prod.with_queried_artist.length > 0
        ? prod.with_queried_artist.join(', ')
        : (prod.with_related_artists || []).join(', ');

      item.innerHTML = `
        <div class="producer-header">
          <span class="producer-name">${escapeHtml(prod.name)}</span>
          <span class="producer-role">${escapeHtml(prod.role)}</span>
        </div>
        <p class="producer-works">Landmark Projects: ${escapeHtml(relatedWorks || 'Key studio collaborator')}</p>
      `;
      producersContainer.appendChild(item);
    });
  }

  // 4. Tab 3: Discography Timeline
  const timelineContainer = document.getElementById('discography-timeline-container');
  timelineContainer.innerHTML = '';
  document.getElementById('discography-summary-text').textContent = dossier.discography_summary || 'Studio Album Chronology';

  if (dossier.discography_context && dossier.discography_context.length > 0) {
    dossier.discography_context.forEach((entry) => {
      const card = document.createElement('div');
      card.className = `timeline-card-item ${entry.is_current ? 'current-album' : ''}`;
      const relLabel = entry.is_current ? '▶ CURRENT' : entry.relationship;
      const releaseYear = entry.release_date ? entry.release_date.substring(0, 4) : '—';

      card.innerHTML = `
        <div class="timeline-album-info">
          <span class="timeline-rel-badge">${escapeHtml(relLabel)}</span>
          <span class="timeline-album-title">${escapeHtml(entry.title)}</span>
          <span class="timeline-album-year">Released: ${escapeHtml(releaseYear)}</span>
        </div>
        <div class="timeline-rating-badge">
          ${escapeHtml(entry.allmusic_rating || '★★★★☆')}
        </div>
      `;
      timelineContainer.appendChild(card);
    });
  } else {
    timelineContainer.innerHTML = '<p class="timeline-hint">No discography chronology available.</p>';
  }

  // 5. Reset Chat for new song
  resetChatForSong(song);
}

/* =====================================================================
   AI CHAT SYSTEM
   ===================================================================== */
function initChatSystem() {
  const form = document.getElementById('chat-form');
  const input = document.getElementById('chat-input');
  const quickPromptBtns = document.querySelectorAll('.quick-prompt-btn');

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const prompt = input.value.trim();
    if (!prompt) return;

    sendChatMessage(prompt);
    input.value = '';
  });

  quickPromptBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const prompt = btn.getAttribute('data-prompt');
      if (prompt) {
        sendChatMessage(prompt);
      }
    });
  });
}

function resetChatForSong(song) {
  chatHistory = [];
  const messagesScroll = document.getElementById('chat-messages-scroll');
  messagesScroll.innerHTML = `
    <div class="message assistant-message">
      <div class="msg-bubble">
        👋 Primed on <strong>"${escapeHtml(song.title)}"</strong> by <strong>${escapeHtml(song.artist)}</strong> from the album <em>"${escapeHtml(song.album || 'this album')}"</em>. What would you like to know about the creative spark, studio sanctuary, or session lore?
      </div>
    </div>
  `;
}

async function sendChatMessage(prompt) {
  if (!currentDossier || !currentDossier.song) {
    alert('Please select or search a song first.');
    return;
  }

  const messagesScroll = document.getElementById('chat-messages-scroll');

  // Append user bubble
  appendChatBubble('user', prompt);

  // Append temporary typing indicator
  const typingIndicator = document.createElement('div');
  typingIndicator.className = 'message assistant-message';
  typingIndicator.id = 'typing-indicator';
  typingIndicator.innerHTML = '<div class="msg-bubble"><em>Consulting studio archives &amp; dossier...</em></div>';
  messagesScroll.appendChild(typingIndicator);
  messagesScroll.scrollTop = messagesScroll.scrollHeight;

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        artist: currentDossier.song.artist,
        song: currentDossier.song.title,
        album: currentDossier.song.album || null,
        prompt: prompt,
        history: chatHistory,
      }),
    });

    const data = await res.json();
    typingIndicator.remove();

    if (res.ok && data.reply) {
      appendChatBubble('assistant', data.reply);
      chatHistory.push({ role: 'user', content: prompt });
      chatHistory.push({ role: 'assistant', content: data.reply });
    } else {
      appendChatBubble('assistant', `⚠️ ${data.detail || 'Could not query AI musicologist.'}`);
    }
  } catch (err) {
    typingIndicator.remove();
    appendChatBubble('assistant', `⚠️ Network error: ${err.message}`);
  }
}

function appendChatBubble(role, text) {
  const messagesScroll = document.getElementById('chat-messages-scroll');
  const bubbleWrap = document.createElement('div');
  bubbleWrap.className = `message ${role}-message`;

  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.textContent = text;

  bubbleWrap.appendChild(bubble);
  messagesScroll.appendChild(bubbleWrap);
  messagesScroll.scrollTop = messagesScroll.scrollHeight;
}

/* =====================================================================
   HELPERS & UTILITIES
   ===================================================================== */
function showLoading(show, message = 'Synthesizing Dossier...') {
  const overlay = document.getElementById('loading-overlay');
  const msgEl = document.getElementById('loading-headline');

  if (show) {
    msgEl.textContent = message;
    overlay.classList.remove('hidden');
  } else {
    overlay.classList.add('hidden');
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
