const demoEpisodes = [
  { id: 'after-dark', title: 'После заката', collection: 'Сезон 01', asset: 'after', duration: 8, description: 'Вечерняя прогулка у реки. Демо из чёрно-белых кадров.' },
  { id: 'night-streets', title: 'Ночной маршрут', collection: 'Сезон 01', asset: 'night', duration: 7, description: 'Дождь, пустые улицы и свет в окнах. Демо из чёрно-белых кадров.' },
  { id: 'out-of-frame', title: 'Между кадрами', collection: 'За кадром', asset: 'behind', duration: 6, description: 'Короткая зарисовка из городских проходов. Демо из чёрно-белых кадров.' },
  { id: 'above-the-street', title: 'Выше улиц', collection: 'Короткие', asset: 'roof', duration: 7, description: 'Город с крыши в сумерках. Демо из чёрно-белых кадров.' },
].map((episode, index) => ({
  ...episode,
  poster: './assets/' + episode.asset + '.webp',
  media: './assets/' + episode.asset + '.mp4',
  feature: index === 0 ? './assets/hero.webp' : './assets/' + episode.asset + '.webp',
  demo: true,
}));

const $ = (id) => document.getElementById(id);
const playIcon = '<svg class="icon-fill" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.3v13.4l11-6.7z"/></svg>';
const stillFallback = './assets/hero.webp';
const dialog = $('theater');
const player = $('video');
const precisionPointer = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
const forward = $('next-episode');
const share = $('share-episode');
const hero = $('home');
const heroLayers = Array.from(hero.querySelectorAll('.hero-layer'));
const buttons = $('feature-selector');
const query = $('query');
const grid = $('episode-grid');
const embed = document.createElement('iframe');
embed.className = 'video-embed';
embed.hidden = true;
embed.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
embed.allowFullscreen = true;
embed.referrerPolicy = 'strict-origin-when-cross-origin';
player.after(embed);

const watchExternally = element('a', 'button button-glass');
watchExternally.hidden = true;
watchExternally.target = '_blank';
watchExternally.rel = 'noopener noreferrer';
share.before(watchExternally);

let episodes = demoEpisodes;
let featured = episodes[0];
let selection = null;
let playing = null;
let previousFocus = null;
let heroLoad = 0;
let shareReset = 0;

function element(tag, className, content) {
  const node = document.createElement(tag);
  node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function plural(count, words) {
  const units = count % 10;
  const tens = count % 100;
  const word = tens >= 11 && tens <= 19 ? words[2] : units === 1 ? words[0] : units >= 2 && units <= 4 ? words[1] : words[2];
  return count + ' ' + word;
}

function timecode(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return 'MP4';
  const rounded = Math.round(seconds);
  const twoDigits = (n) => String(n).padStart(2, '0');
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const tail = twoDigits(rounded % 60);
  return hours ? hours + ':' + twoDigits(minutes) + ':' + tail : twoDigits(minutes) + ':' + tail;
}

function collectionNames() {
  return [...new Set(episodes.map((episode) => episode.collection))];
}

function coverImage(episode) {
  const img = document.createElement('img');
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.src = episode.poster || stillFallback;
  img.addEventListener('error', () => { img.src = stillFallback; }, { once: true });
  return img;
}

function normalize(text) {
  return text.toLocaleLowerCase('ru').replaceAll('ё', 'е').trim();
}

function displayedEpisodes() {
  const needle = normalize(query.value);
  return episodes.filter((episode) => {
    const matchesFolder = selection === null || episode.collection === selection;
    const matchesText = normalize([episode.title, episode.collection, episode.description].join(' ')).includes(needle);
    return matchesFolder && matchesText;
  });
}

function episodeButton(episode, index) {
  const card = element('button', 'episode-card');
  card.type = 'button';
  card.style.setProperty('--order', Math.min(index, 6));
  card.setAttribute('aria-label', 'Смотреть «' + episode.title + '»');
  card.addEventListener('click', () => openEpisode(episode));
  const still = element('span', 'card-still');
  const play = element('span', 'still-play');
  play.setAttribute('aria-hidden', 'true');
  play.innerHTML = playIcon;
  const length = element('span', 'card-time', episode.provider || timecode(episode.duration));
  still.append(coverImage(episode), play, length);
  const caption = element('span', 'card-copy');
  caption.append(
    element('span', 'card-category', episode.collection),
    element('span', 'card-title', episode.title),
  );
  card.append(still, caption);
  function resetTilt() {
    card.style.removeProperty('--tilt-x');
    card.style.removeProperty('--tilt-y');
  }
  card.addEventListener('pointermove', (event) => {
    if (!precisionPointer.matches) return;
    const box = card.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - .5;
    const y = (event.clientY - box.top) / box.height - .5;
    card.style.setProperty('--tilt-x', (x * 8).toFixed(2) + 'deg');
    card.style.setProperty('--tilt-y', (-y * 8).toFixed(2) + 'deg');
  });
  card.addEventListener('pointerleave', resetTilt);
  card.addEventListener('pointercancel', resetTilt);
  return card;
}

function refreshGrid() {
  const filtered = displayedEpisodes();
  grid.replaceChildren(...filtered.map(episodeButton));
  $('empty').hidden = filtered.length !== 0;
  $('episode-count').textContent = plural(filtered.length, ['выпуск', 'выпуска', 'выпусков']).toUpperCase();
  $('results').textContent = 'Найдено ' + plural(filtered.length, ['выпуск', 'выпуска', 'выпусков']);
}

function selectCollection(name) {
  selection = name;
  const tabs = Array.from($('filters').children);
  const selectedIndex = name === null ? 0 : collectionNames().indexOf(name) + 1;
  for (const [index, tab] of tabs.entries()) {
    tab.setAttribute('aria-pressed', String(index === selectedIndex));
  }
  refreshGrid();
}

function renderFilters() {
  $('filters').replaceChildren(...[null, ...collectionNames()].map((name) => {
    const tab = element('button', 'filter', name ?? 'Все');
    tab.type = 'button';
    tab.setAttribute('aria-pressed', String(selection === name));
    tab.addEventListener('click', () => selectCollection(name));
    return tab;
  }));
}

function switchHero(index) {
  const choices = episodes.slice(0, 4);
  featured = choices[index];
  if (!featured) return;
  const ordinal = String(index + 1).padStart(2, '0');
  $('feature-label').textContent = (featured.demo ? 'ДЕМО · ВЫПУСК ' : 'ВЫПУСК ') + ordinal;
  $('feature-title').textContent = featured.title;
  $('feature-position').textContent = ordinal + ' / ' + String(choices.length).padStart(2, '0');
  $('hero-play').setAttribute('aria-label', 'Смотреть «' + featured.title + '»');
  for (const [i, button] of Array.from(buttons.children).entries()) {
    button.setAttribute('aria-pressed', String(index === i));
  }
  const cover = featured.feature || featured.poster || stillFallback;
  const active = heroLayers.find((layer) => layer.classList.contains('is-visible'));
  const next = heroLayers.find((layer) => layer !== active);
  const request = ++heroLoad;
  if (active.getAttribute('src') === cover) return;
  next.src = cover;
  next.decode().then(() => {
    if (request !== heroLoad) return;
    next.classList.add('is-visible');
    active.classList.remove('is-visible');
  }).catch(() => {
    if (request !== heroLoad || cover === stillFallback) return;
    next.src = stillFallback;
    return next.decode().then(() => {
      if (request !== heroLoad) return;
      next.classList.add('is-visible');
      active.classList.remove('is-visible');
    }).catch(() => {});
  });
}

function renderHero() {
  buttons.replaceChildren(...episodes.slice(0, 4).map((episode, index) => {
    const button = element('button', 'feature-dot');
    button.type = 'button';
    button.setAttribute('aria-label', episode.title);
    button.addEventListener('click', () => switchHero(index));
    return button;
  }));
  switchHero(0);
}

function showToast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  window.clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => { $('toast').hidden = true; }, 3300);
}

function episodeUrl(episode) {
  const url = new URL(window.location.pathname, window.location.origin);
  url.searchParams.set('v', episode.id);
  return url;
}

function nextInPlaylist() {
  const visible = displayedEpisodes();
  const playlist = visible.includes(playing) ? visible : episodes;
  return playlist[playlist.indexOf(playing) + 1] ?? null;
}

function clearPlayback() {
  if (embed.hasAttribute('src')) embed.removeAttribute('src');
  if (player.hasAttribute('src')) {
    player.pause();
    player.removeAttribute('src');
    player.load();
  }
}

function openEpisode(episode, fromUrl = false) {
  const wasOpen = dialog.open;
  if (!wasOpen) previousFocus = document.activeElement;
  if (!fromUrl) {
    const url = episodeUrl(episode);
    if (wasOpen) history.replaceState(history.state, '', url);
    else history.pushState({ tihanPlayback: true }, '', url);
  }
  playing = episode;
  $('player-label').textContent = (episode.demo ? 'ДЕМО · ' : '') + episode.collection;
  $('player-title').textContent = episode.title;
  $('player-description').textContent = episode.description || '';
  $('video-error').hidden = true;
  forward.hidden = nextInPlaylist() === null;
  clearTimeout(shareReset);
  share.textContent = 'Ссылка на выпуск';
  clearPlayback();
  const external = Boolean(episode.embed);
  player.hidden = external;
  embed.hidden = !external;
  watchExternally.hidden = !external;

  if (external) {
    embed.title = episode.title + ' · ' + episode.provider;
    embed.src = episode.embed;
    watchExternally.href = episode.watch;
    watchExternally.textContent = 'Открыть на ' + episode.provider;
  } else {
    player.poster = episode.poster || stillFallback;
    player.src = episode.media;
  }
  if (!wasOpen) dialog.showModal();
  if (!external && !fromUrl) player.play().catch(() => {});
}

function readLocation() {
  const id = new URL(window.location.href).searchParams.get('v');
  if (!id) {
    if (dialog.open) dialog.close();
    return false;
  }
  const episode = [...episodes, ...demoEpisodes].find((item) => item.id === id);
  if (episode && episode !== playing) openEpisode(episode, true);
  return Boolean(episode);
}

async function start() {
  renderHero();
  renderFilters();
  refreshGrid();
  readLocation();
  try {
    const response = await fetch('./episodes.json', { cache: 'no-store' });
    if (response.ok) {
      const payload = await response.json();
      if (payload.episodes.length) {
        episodes = payload.episodes;
        selection = null;
        $('catalog-type').hidden = true;
        renderHero();
        renderFilters();
        refreshGrid();
      }
    }
  } catch {
    // The sample archive remains playable while the catalog is unavailable.
  }
  if (!readLocation() && new URL(window.location.href).searchParams.has('v')) {
    showToast('Этот выпуск недоступен.');
  }
}

$('hero-play').addEventListener('click', () => { if (featured) openEpisode(featured); });
$('search-jump').addEventListener('click', () => {
  $('episodes').scrollIntoView();
  query.focus({ preventScroll: true });
});
query.addEventListener('input', refreshGrid);
$('clear').addEventListener('click', () => {
  query.value = '';
  selectCollection(null);
  query.focus();
});
$('close-player').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (event) => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
});
dialog.addEventListener('close', () => {
  clearPlayback();
  playing = null;
  previousFocus?.focus({ preventScroll: true });
  const url = new URL(window.location.href);
  if (!url.searchParams.has('v')) return;
  if (history.state?.tihanPlayback) history.back();
  else {
    url.searchParams.delete('v');
    history.replaceState(history.state, '', url);
  }
});
player.addEventListener('error', () => {
  if (!dialog.open || !player.hasAttribute('src')) return;
  $('video-error').textContent = 'Видео не воспроизводится. Попробуй обновить страницу или открыть её в другом браузере.';
  $('video-error').hidden = false;
});
forward.addEventListener('click', () => {
  const following = nextInPlaylist();
  if (following) {
    openEpisode(following);
    $('close-player').focus();
  }
});
share.addEventListener('click', async () => {
  if (!playing) return;
  try {
    await navigator.clipboard.writeText(episodeUrl(playing).href);
    share.textContent = 'Ссылка скопирована';
  } catch {
    share.textContent = 'Скопируй адрес страницы';
  }
  clearTimeout(shareReset);
  shareReset = window.setTimeout(() => { share.textContent = 'Ссылка на выпуск'; }, 2600);
});
window.addEventListener('popstate', readLocation);

hero.addEventListener('pointermove', (event) => {
  if (!precisionPointer.matches) return;
  const bounds = hero.getBoundingClientRect();
  const x = event.clientX / bounds.width - .5;
  const y = (event.clientY - bounds.top) / bounds.height - .5;
  hero.style.setProperty('--shift-x', (-x * 13).toFixed(1) + 'px');
  hero.style.setProperty('--shift-y', (-y * 8).toFixed(1) + 'px');
});
hero.addEventListener('pointerleave', () => {
  hero.style.removeProperty('--shift-x');
  hero.style.removeProperty('--shift-y');
});

const nav = Array.from(document.querySelectorAll('.site-nav a'));
let scrollUpdate = null;
function followScroll() {
  if (scrollUpdate) return;
  scrollUpdate = requestAnimationFrame(() => {
    const edge = window.innerHeight * .42;
    const nearFooter = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 3;
    const active = nearFooter || $('episodes').getBoundingClientRect().top <= edge ? 1 : 0;
    for (const [index, link] of nav.entries()) {
      if (index === active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    scrollUpdate = null;
  });
}
window.addEventListener('scroll', followScroll, { passive: true });
followScroll();
start();
