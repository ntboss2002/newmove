'use strict';

// ── State ──────────────────────────────────────────────────────────────────
let currentPath = '';
let currentImages = [];  // images in current directory for lightbox
let lightboxIdx = 0;
let viewMode = 'grid';   // 'grid' | 'list'

// ── DOM refs ───────────────────────────────────────────────────────────────
const breadcrumb   = document.getElementById('breadcrumb');
const content      = document.getElementById('content');
const spinner      = document.getElementById('spinner');
const viewToggle   = document.getElementById('viewToggle');

// Lightbox
const lightbox  = document.getElementById('lightbox');
const lbImg     = document.getElementById('lbImg');
const lbCaption = document.getElementById('lbCaption');
const lbCounter = document.getElementById('lbCounter');

// Video modal
const videoModal  = document.getElementById('videoModal');
const vmOverlay   = document.getElementById('vmOverlay');
const vmPlayer    = document.getElementById('vmPlayer');
const vmTitle     = document.getElementById('vmTitle');
const vmUnsupported = document.getElementById('vmUnsupported');
const vmDownload  = document.getElementById('vmDownload');

// ── File-type detection ────────────────────────────────────────────────────
const IMAGE_EXTS = new Set([
  'jpg','jpeg','png','gif','webp','bmp','svg',
  'tiff','tif','heic','heif','avif',
]);
const VIDEO_EXTS = new Set([
  'mp4','webm','ogg','ogv','mkv','avi','mov',
  'wmv','flv','m4v','ts','mts','m2ts','3gp','rmvb',
]);

function extOf(name) {
  return name.split('.').pop().toLowerCase();
}
function isImage(name) { return IMAGE_EXTS.has(extOf(name)); }
function isVideo(name) { return VIDEO_EXTS.has(extOf(name)); }

// ── API ────────────────────────────────────────────────────────────────────
async function fetchFiles(dirPath) {
  const res = await fetch(`/api/files?path=${encodeURIComponent(dirPath)}`);
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

function streamUrl(filePath) {
  return `/api/stream?path=${encodeURIComponent(filePath)}`;
}

// ── Routing (hash-based) ───────────────────────────────────────────────────
function navigate(dirPath) {
  window.location.hash = '#' + encodeURIComponent(dirPath);
}

window.addEventListener('hashchange', () => {
  const raw = decodeURIComponent(window.location.hash.slice(1));
  loadDirectory(raw);
});

// ── Directory loader ───────────────────────────────────────────────────────
async function loadDirectory(dirPath) {
  currentPath = dirPath;
  showSpinner(true);
  content.innerHTML = '';

  try {
    const data = await fetchFiles(dirPath);
    renderBreadcrumb(dirPath);
    renderContent(data);
  } catch (e) {
    content.innerHTML = `<div class="empty"><div class="empty-icon">⚠️</div><p>無法載入目錄：${e.message}</p></div>`;
  } finally {
    showSpinner(false);
  }
}

function showSpinner(show) {
  spinner.style.display = show ? 'flex' : 'none';
}

// ── Breadcrumb ─────────────────────────────────────────────────────────────
function renderBreadcrumb(dirPath) {
  breadcrumb.innerHTML = '';

  const root = el('span', { class: 'crumb crumb-root', 'data-path': '' }, '🏠 首頁');
  root.addEventListener('click', () => navigate(''));
  breadcrumb.appendChild(root);

  if (!dirPath) return;

  const parts = dirPath.split('/').filter(Boolean);
  parts.forEach((part, i) => {
    const sep = el('span', { class: 'crumb-sep' }, ' / ');
    breadcrumb.appendChild(sep);

    const partPath = parts.slice(0, i + 1).join('/');
    const isLast = i === parts.length - 1;
    const crumb = el('span', {
      class: 'crumb' + (isLast ? ' crumb-current' : ''),
      'data-path': partPath,
    }, part);
    if (!isLast) crumb.addEventListener('click', () => navigate(partPath));
    breadcrumb.appendChild(crumb);
  });
}

// ── Content renderer ───────────────────────────────────────────────────────
function renderContent(data) {
  const { items } = data;

  const dirs    = items.filter(i => i.type === 'directory');
  const images  = items.filter(i => i.type === 'image');
  const videos  = items.filter(i => i.type === 'video');
  const others  = items.filter(i => i.type === 'other');

  // Show view-toggle only when there are media files
  const hasMedia = images.length > 0 || videos.length > 0;
  viewToggle.style.display = hasMedia ? 'flex' : 'none';

  currentImages = images; // for lightbox navigation

  if (items.length === 0) {
    content.innerHTML = `<div class="empty"><div class="empty-icon">📂</div><p>此目錄為空</p></div>`;
    return;
  }

  const frag = document.createDocumentFragment();

  // Directories
  if (dirs.length > 0) {
    frag.appendChild(sectionHeader('📁 資料夾', dirs.length));
    const grid = el('div', { class: `file-grid ${viewMode === 'list' ? 'list-view' : ''}` });
    dirs.forEach(d => grid.appendChild(makeDirCard(d)));
    frag.appendChild(grid);
  }

  // Images
  if (images.length > 0) {
    frag.appendChild(sectionHeader('🖼️ 圖片', images.length));
    const grid = el('div', { class: `image-grid ${viewMode === 'list' ? 'list-view' : ''}` });
    images.forEach((img, idx) => grid.appendChild(makeImageCard(img, idx)));
    frag.appendChild(grid);
  }

  // Videos
  if (videos.length > 0) {
    frag.appendChild(sectionHeader('🎬 影片', videos.length));
    const grid = el('div', { class: `video-grid ${viewMode === 'list' ? 'list-view' : ''}` });
    videos.forEach(v => grid.appendChild(makeVideoCard(v)));
    frag.appendChild(grid);
  }

  // Other files
  if (others.length > 0) {
    frag.appendChild(sectionHeader('📄 其他檔案', others.length));
    const grid = el('div', { class: `file-grid list-view` });
    others.forEach(f => grid.appendChild(makeOtherCard(f)));
    frag.appendChild(grid);
  }

  content.appendChild(frag);
}

// ── Section header ─────────────────────────────────────────────────────────
function sectionHeader(label, count) {
  return el('div', { class: 'section-header' }, `${label} (${count})`);
}

// ── Card builders ──────────────────────────────────────────────────────────
function makeDirCard(item) {
  const card = el('div', { class: 'card', role: 'button', tabindex: '0', 'aria-label': item.name });
  const thumb = el('div', { class: 'card-thumb placeholder' }, '📁');
  const info  = el('div', { class: 'card-info' });
  const name  = el('div', { class: 'card-name' }, item.name);
  const type  = el('div', { class: 'card-type' }, '資料夾');

  info.append(name, type);
  card.append(thumb, info);
  card.addEventListener('click', () => navigate(item.path));
  card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') navigate(item.path); });
  return card;
}

function makeImageCard(item, idx) {
  const card = el('div', { class: 'img-card', role: 'button', tabindex: '0', 'aria-label': item.name });
  const img  = el('img', { alt: item.name, loading: 'lazy', class: 'loading' });
  const nameEl = el('span', { class: 'img-name' }, item.name);

  img.addEventListener('load', () => img.classList.remove('loading'));
  img.src = streamUrl(item.path);

  card.append(img, nameEl);
  card.addEventListener('click', () => openLightbox(idx));
  card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') openLightbox(idx); });
  return card;
}

function makeVideoCard(item) {
  const card = el('div', { class: 'vid-card', role: 'button', tabindex: '0', 'aria-label': item.name });
  const thumb = el('div', { class: 'vid-thumb' }, getVideoEmoji(item.name));
  const info  = el('div', { class: 'vid-info' });
  const name  = el('div', { class: 'vid-name' }, item.name);
  const ext   = el('div', { class: 'vid-ext' }, extOf(item.name));

  info.append(name, ext);
  card.append(thumb, info);
  card.addEventListener('click', () => openVideo(item));
  card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') openVideo(item); });
  return card;
}

function makeOtherCard(item) {
  const card = el('div', { class: 'card', role: 'button', tabindex: '0', 'aria-label': item.name });
  const thumb = el('div', { class: 'card-thumb placeholder' }, getFileEmoji(item.name));
  const info  = el('div', { class: 'card-info' });
  const name  = el('div', { class: 'card-name' }, item.name);
  const type  = el('div', { class: 'card-type' }, extOf(item.name).toUpperCase() || '檔案');

  info.append(name, type);
  card.append(thumb, info);
  // other files: open in new tab via download API
  // Construct a same-origin URL explicitly to prevent unvalidated redirects
  const openUrl = new URL(streamUrl(item.path), window.location.origin).href;
  card.addEventListener('click', () => window.open(openUrl, '_blank'));
  card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') window.open(openUrl, '_blank'); });
  return card;
}

// ── Video emoji helper ─────────────────────────────────────────────────────
function getVideoEmoji(name) {
  const ext = extOf(name);
  const map = { mp4:'🎬', mkv:'🎬', avi:'📽️', mov:'🎥', webm:'🎬', flv:'📹', wmv:'📺', m4v:'🎬' };
  return map[ext] || '🎞️';
}

function getFileEmoji(name) {
  const ext = extOf(name);
  const map = {
    pdf:'📑', doc:'📝', docx:'📝', xls:'📊', xlsx:'📊',
    ppt:'📊', pptx:'📊', txt:'📄', zip:'🗜️', rar:'🗜️',
    '7z':'🗜️', tar:'🗜️', gz:'🗜️', json:'⚙️', xml:'⚙️',
    html:'🌐', css:'🎨', js:'⚡', ts:'⚡', py:'🐍', sh:'🖥️',
  };
  return map[ext] || '📄';
}

// ── Lightbox ───────────────────────────────────────────────────────────────
function openLightbox(idx) {
  lightboxIdx = idx;
  showLightboxImage();
  lightbox.classList.add('open');
  document.body.style.overflow = 'hidden';
}

function closeLightbox() {
  lightbox.classList.remove('open');
  document.body.style.overflow = '';
  lbImg.src = '';
}

function showLightboxImage() {
  const item = currentImages[lightboxIdx];
  if (!item) return;
  lbImg.src = streamUrl(item.path);
  lbCaption.textContent = item.name;
  lbCounter.textContent = `${lightboxIdx + 1} / ${currentImages.length}`;
}

function lightboxPrev() {
  lightboxIdx = (lightboxIdx - 1 + currentImages.length) % currentImages.length;
  showLightboxImage();
}

function lightboxNext() {
  lightboxIdx = (lightboxIdx + 1) % currentImages.length;
  showLightboxImage();
}

document.getElementById('lbClose').addEventListener('click', closeLightbox);
document.getElementById('lbPrev').addEventListener('click', lightboxPrev);
document.getElementById('lbNext').addEventListener('click', lightboxNext);

lightbox.addEventListener('click', e => {
  if (e.target === lightbox) closeLightbox();
});

document.addEventListener('keydown', e => {
  if (!lightbox.classList.contains('open')) return;
  if (e.key === 'Escape') closeLightbox();
  if (e.key === 'ArrowLeft')  lightboxPrev();
  if (e.key === 'ArrowRight') lightboxNext();
});

// ── Video modal ────────────────────────────────────────────────────────────
function openVideo(item) {
  vmTitle.textContent = item.name;
  vmUnsupported.style.display = 'none';
  vmPlayer.style.display = 'block';

  const url = streamUrl(item.path);
  vmPlayer.src = url;
  vmDownload.href = url;
  vmDownload.setAttribute('download', item.name);

  videoModal.classList.add('open');
  document.body.style.overflow = 'hidden';

  vmPlayer.play().catch(() => {
    // Browser couldn't play — show fallback
    vmPlayer.style.display = 'none';
    vmUnsupported.style.display = 'block';
  });
}

function closeVideo() {
  videoModal.classList.remove('open');
  document.body.style.overflow = '';
  vmPlayer.pause();
  vmPlayer.src = '';
}

document.getElementById('vmClose').addEventListener('click', closeVideo);
vmOverlay.addEventListener('click', closeVideo);

document.addEventListener('keydown', e => {
  if (videoModal.classList.contains('open') && e.key === 'Escape') closeVideo();
});

// ── View toggle ────────────────────────────────────────────────────────────
viewToggle.querySelectorAll('.toggle-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    viewMode = btn.dataset.view;
    viewToggle.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    loadDirectory(currentPath);
  });
});

// ── Utility ────────────────────────────────────────────────────────────────
function el(tag, attrs = {}, textContent = '') {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  if (textContent) e.textContent = textContent;
  return e;
}

// ── Init ───────────────────────────────────────────────────────────────────
(function init() {
  const hashPath = decodeURIComponent(window.location.hash.slice(1));
  loadDirectory(hashPath || '');
})();
