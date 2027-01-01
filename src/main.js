import { ViewerEngine } from './viewer/ViewerEngine.js';
import { TreeView } from './ui/TreeView.js';
import { loadCadModel } from './loaders/cadLoader.js';
import { loadIfcModel, cancelActiveIfcLoad } from './loaders/ifcLoader.js';
import { loadSkpModel } from './loaders/skpLoader.js';
import { SNAP_TYPES, getSnapIconSvg } from './viewer/SnapEngine.js';

const $ = (id) => document.getElementById(id);

const els = {
  fileInput: $('file-input'),
  btnOpenFile: $('btn-open-file'),
  btnWelcomeOpen: $('btn-welcome-open'),
  btnSamples: $('btn-samples'),
  samplesMenu: $('samples-menu'),
  btnExportGlb: $('btn-export-glb'),
  btnInstallPwa: $('btn-install-pwa'),
  btnTheme: $('btn-theme'),
  metaThemeColor: $('meta-theme-color'),
  drawerBackdrop: $('drawer-backdrop'),
  viewport: $('viewport'),
  viewportWrapper: $('viewport-wrapper'),
  welcomeOverlay: $('welcome-overlay'),
  dropOverlay: $('drop-overlay'),
  loadingOverlay: $('loading-overlay'),
  loadingTitle: $('loading-title'),
  loadingDetail: $('loading-detail'),
  btnLoadingStop: $('btn-loading-stop'),
  leftPanel: $('left-panel'),
  rightPanel: $('right-panel'),
  btnCollapseLeft: $('btn-collapse-left'),
  btnExpandLeft: $('btn-expand-left'),
  btnCollapseRight: $('btn-collapse-right'),
  btnExpandRight: $('btn-expand-right'),
  btnShowAll: $('btn-show-all'),
  treeSearch: $('tree-search'),
  modelTree: $('model-tree'),
  selectionInfo: $('selection-info'),
  selectionActions: $('selection-actions'),
  btnFocusSelected: $('btn-focus-selected'),
  btnToggleSelected: $('btn-toggle-selected'),
  btnIsolateSelected: $('btn-isolate-selected'),
  sumName: $('sum-name'),
  sumFormat: $('sum-format'),
  sumMeshes: $('sum-meshes'),
  sumTris: $('sum-tris'),
  sumDims: $('sum-dims'),
  settingUpAxis: $('setting-up-axis'),
  settingQuality: $('setting-quality'),
  settingIfcFasteners: $('setting-ifc-fasteners'),
  btnReloadModel: $('btn-reload-model'),
  statusMessage: $('status-message'),
  toastContainer: $('toast-container'),
  // Araç çubuğu
  btnFit: $('btn-fit'),
  btnCenterSelected: $('btn-center-selected'),
  btnViewPlane: $('btn-view-plane'),
  btnSetPivot: $('btn-set-pivot'),
  btnToggleOrtho: $('btn-toggle-ortho'),
  btnFlipView: $('btn-flip-view'),
  btnAutoRotate: $('btn-autorotate-toggle'),
  btnViewIso: $('btn-view-iso'),
  btnViewFront: $('btn-view-front'),
  btnViewTop: $('btn-view-top'),
  btnViewRight: $('btn-view-right'),
  btnModeShaded: $('btn-mode-shaded'),
  btnModeEdges: $('btn-mode-edges'),
  btnModeWire: $('btn-mode-wire'),
  btnModeXray: $('btn-mode-xray'),
  btnClipToggle: $('btn-clip-toggle'),
  btnMeasureToggle: $('btn-measure-toggle'),
  btnGridToggle: $('btn-grid-toggle'),
  // Kesit (Tekla tarzı çoklu ClipManager)
  clippingPanel: $('clipping-panel'),
  btnClipClose: $('btn-clip-close'),
  clipCountBadge: $('clip-count-badge'),
  btnClipPickFace: $('btn-clip-pick-face'),
  btnClipBoxModel: $('btn-clip-box-model'),
  btnClipBoxSelected: $('btn-clip-box-selected'),
  clipList: $('clip-list'),
  clipEnabled: $('clip-enabled'),
  clipHelper: $('clip-helper'),
  btnClipClearAll: $('btn-clip-clear-all'),
  // Ölçüm
  measureLabels: $('measure-labels'),
  measurePanel: $('measure-panel'),
  measureSnap: $('measure-snap'),
  osnapGrid: $('osnap-grid'),
  btnSnapAll: $('btn-snap-all'),
  btnSnapNone: $('btn-snap-none'),
  snapRadiusSlider: $('snap-radius-slider'),
  snapRadiusVal: $('snap-radius-val'),
  measureAxes: $('measure-axes'),
  measureUnit: $('measure-unit'),
  measureHint: $('measure-hint'),
  measureDraftActions: $('measure-draft-actions'),
  btnMeasureFinish: $('btn-measure-finish'),
  btnMeasureCancelDraft: $('btn-measure-cancel-draft'),
  measureList: $('measure-list'),
  btnMeasureCopy: $('btn-measure-copy'),
  btnMeasureClear: $('btn-measure-clear'),
  btnMeasureMinimize: $('btn-measure-minimize'),
  btnMeasureClose: $('btn-measure-close'),
};

const isMobileViewport = () => window.matchMedia('(max-width: 920px)').matches;
const isTouchDevice =
  window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

// Mobil dosya yöneticilerinin .ifc/.step/.iges dosyalarını grileştirmesini önle
if (isTouchDevice && els.fileInput) {
  els.fileInput.removeAttribute('accept');
}
// Mobil cihazlarda RAM/GPU dostu başlangıç kalitesi
if (isTouchDevice && els.settingQuality) {
  els.settingQuality.value = 'low';
}

let currentModelData = null;
let lastLoadedFile = null; // { name, ext, buffer }
let selectedPartId = null;

function formatDim(meters) {
  if (meters >= 1) {
    return `${meters.toFixed(2)} m`;
  }
  return `${(meters * 1000).toFixed(1)} mm`;
}

function formatDimsTriple(size) {
  if (!size) return '—';
  const maxDim = Math.max(size.x, size.y, size.z);
  if (maxDim >= 1) {
    return `${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)} m`;
  }
  return `${(size.x * 1000).toFixed(1)} × ${(size.y * 1000).toFixed(1)} × ${(size.z * 1000).toFixed(1)} mm`;
}

function showToast(message, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  els.toastContainer.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 4500);
}

function setLoading(active, title = 'Model yükleniyor...', detail = '') {
  els.loadingOverlay.classList.toggle('hidden', !active);
  els.loadingTitle.textContent = title;
  els.loadingDetail.textContent = detail;
}

function setStatus(text) {
  els.statusMessage.textContent = text;
}

function detectFormat(fileName) {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  if (ext === 'ifc') return 'ifc';
  if (ext === 'skp') return 'skp';
  if (ext === 'step' || ext === 'stp') return 'step';
  if (ext === 'iges' || ext === 'igs') return 'iges';
  if (ext === 'brep' || ext === 'brp') return 'brep';
  return null;
}

const viewer = new ViewerEngine(els.viewport, {
  measureLabelsContainer: els.measureLabels,
  onSelect: (partId) => handleSelectionChanged(partId),
  onMeasureChange: (state) => renderMeasureUI(state),
  onNavToolChange: (tool) => syncNavToolUI(tool),
  onClipChange: (state) => renderClipUI(state),
});

function syncNavToolUI(tool) {
  if (els.btnViewPlane) els.btnViewPlane.classList.toggle('active', tool === 'viewOnPlane');
  if (els.btnSetPivot) els.btnSetPivot.classList.toggle('active', tool === 'setPivot');
  if (els.btnClipPickFace) els.btnClipPickFace.classList.toggle('active', tool === 'addClipPlane');
  if (tool === 'viewOnPlane') {
    setStatus('Yüze Dik Bak (View on Plane): Hizalamak istediğiniz yüzeye tıklayın (İptal: Esc)');
  } else if (tool === 'setPivot') {
    setStatus('Dönme Noktası (Set View Point): Döndürme ekseni yapmak istediğiniz noktaya tıklayın (İptal: Esc)');
  } else if (tool === 'addClipPlane') {
    setStatus('Kesit Yüzeyi Seç (Shift+X): Kesit oluşturmak istediğiniz herhangi bir yüzeye tıklayın (İptal: Esc)');
  }
}

function renderMeasureUI(state) {
  const modeHints = {
    distance:
      state.draftCount === 0
        ? '1. noktaya tıklayın (köşe/kenar otomatik yakalanır).'
        : '2. noktaya tıklayın — mesafe ve ΔX/ΔY/ΔZ hesaplanacak.',
    angle:
      state.draftCount === 0
        ? '1. uç noktaya tıklayın.'
        : state.draftCount === 1
          ? 'Şimdi açının köşe (merkez) noktasına tıklayın.'
          : '3. uç noktaya tıklayın — açı hesaplanacak.',
    area:
      state.draftCount === 0
        ? 'Poligon / hat noktalarına sırayla tıklayın.'
        : `${state.draftCount} nokta seçildi. Devam edin veya "Bitir" (Enter / Sağ Tık) ile tamamlayın.`,
    point: 'Koordinatını görmek istediğiniz noktaya tıklayın.',
  };

  const snapMeta = state.snapType ? SNAP_TYPES[state.snapType] : null;
  const snapHtml = snapMeta
    ? `<div class="snap-hint-badge" style="color:${snapMeta.color}"><span class="snap-hint-icon">${getSnapIconSvg(state.snapType, 14)}</span><span>${escapeHtml(state.snapLabel || snapMeta.fullLabel)}</span></div>`
    : '';
  els.measureHint.innerHTML = `${snapHtml}<div>${escapeHtml(modeHints[state.mode] || '')}</div>`;

  // OSNAP durumunu butonlarla senkronize tut
  els.measureSnap.checked = state.snapEnabled;
  els.osnapGrid.classList.toggle('disabled-grid', !state.snapEnabled);
  document.querySelectorAll('[data-snap-type]').forEach((btn) => {
    const key = btn.getAttribute('data-snap-type');
    btn.classList.toggle('active', Boolean(state.snapFilters?.[key]));
  });
  els.snapRadiusSlider.value = String(state.snapRadius || 20);
  els.snapRadiusVal.textContent = `${state.snapRadius || 20} px`;
  document.querySelectorAll('[data-axis-lock]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-axis-lock') === state.axisLock);
  });

  els.measureDraftActions.classList.toggle(
    'hidden',
    !(state.mode === 'area' && state.draftCount >= 2)
  );

  const hasItems = state.items.length > 0;
  els.btnMeasureCopy.disabled = !hasItems;
  els.btnMeasureClear.disabled = !hasItems;

  if (!hasItems) {
    els.measureList.innerHTML = '<div class="empty-hint-sm">Henüz kayıtlı ölçüm yok.</div>';
    return;
  }

  els.measureList.innerHTML = '';
  for (const item of [...state.items].reverse()) {
    const row = document.createElement('div');
    row.className = 'measure-item';
    row.title = 'Kamerayı bu ölçüme odaklamak için tıklayın';
    row.innerHTML = `
      <div class="measure-item-body">
        <div class="measure-item-top">
          <span class="measure-item-title">${escapeHtml(item.title)}</span>
          <span class="measure-item-val">${escapeHtml(item.primaryValue)}</span>
        </div>
        <div class="measure-item-detail">${escapeHtml(item.detail)}</div>
      </div>
    `;
    row.addEventListener('click', () => viewer.measure.focusItem(item.id));

    const delBtn = document.createElement('button');
    delBtn.className = 'btn-mini';
    delBtn.textContent = '✕';
    delBtn.title = 'Ölçümü sil';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      viewer.measure.removeItem(item.id);
    });
    row.appendChild(delBtn);
    els.measureList.appendChild(row);
  }
}

const treeView = new TreeView(els.modelTree, {
  onSelectPart: (partId) => {
    viewer.selectPart(partId);
    if (isMobileViewport()) setLeftPanelOpen(false);
  },
  onFocusPart: (partId) => {
    viewer.focusPart(partId);
    if (isMobileViewport()) setLeftPanelOpen(false);
  },
  onToggleVisibility: (partIds, visible) => {
    viewer.setPartsVisibility(partIds, visible);
  },
});

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

async function handleSelectionChanged(partId) {
  selectedPartId = partId;
  treeView.setSelected(partId);
  els.btnCenterSelected.disabled = !partId;

  if (!partId || !currentModelData) {
    els.selectionInfo.innerHTML =
      'Model üzerinde bir parçaya tıklayın veya soldaki ağaçtan seçin.';
    els.selectionInfo.className = 'empty-hint-sm';
    els.selectionActions.classList.add('hidden');
    return;
  }

  els.selectionActions.classList.remove('hidden');
  els.selectionInfo.className = '';
  els.selectionInfo.innerHTML = '<div class="empty-hint-sm">Parça bilgileri okunuyor...</div>';

  const details = await currentModelData.getDetails(partId);
  if (selectedPartId !== partId) return; // Kullanıcı başka parça seçtiyse

  const partSize = viewer.getPartBoundingSize(partId);
  if (!details) {
    els.selectionInfo.innerHTML = '<div class="empty-hint-sm">Bilgi bulunamadı.</div>';
    return;
  }

  let html = `<dl class="prop-list">`;
  html += `<div class="prop-row"><dt>Ad</dt><dd>${escapeHtml(details.name)}</dd></div>`;
  html += `<div class="prop-row"><dt>Tip</dt><dd>${escapeHtml(details.type)}</dd></div>`;
  if (partSize) {
    html += `<div class="prop-row"><dt>Boyut</dt><dd>${escapeHtml(formatDimsTriple(partSize))}</dd></div>`;
  }
  for (const [k, v] of Object.entries(details.attributes || {})) {
    html += `<div class="prop-row"><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`;
  }
  html += `</dl>`;

  if (Array.isArray(details.propertySets) && details.propertySets.length > 0) {
    for (const pset of details.propertySets) {
      html += `<div class="pset-group"><div class="pset-title">${escapeHtml(pset.name)}</div><dl class="prop-list">`;
      for (const p of pset.props) {
        html += `<div class="prop-row"><dt>${escapeHtml(p.key)}</dt><dd>${escapeHtml(p.value)}</dd></div>`;
      }
      html += `</dl></div>`;
    }
  }

  els.selectionInfo.innerHTML = html;
}

async function loadFromBuffer(arrayBuffer, fileName) {
  const format = detectFormat(fileName);
  if (!format) {
    showToast('Desteklenmeyen dosya uzantısı! Lütfen .ifc, .skp, .step, .stp, .iges veya .igs seçin.', 'error');
    return;
  }

  lastLoadedFile = { name: fileName, format, buffer: arrayBuffer };
  setLoading(true, `${fileName} yükleniyor...`, 'Başlatılıyor...');
  setStatus(`Yükleniyor: ${fileName}`);

  const startedAt = performance.now();
  try {
    const quality = els.settingQuality.value;
    const upAxis = els.settingUpAxis.value;

    let modelData;
    if (format === 'ifc') {
      if (els.btnLoadingStop) {
        els.btnLoadingStop.disabled = false;
        els.btnLoadingStop.classList.remove('hidden');
      }
      modelData = await loadIfcModel(arrayBuffer, fileName, {
        includeFasteners: Boolean(els.settingIfcFasteners?.checked),
        onProgress: (msg) => setLoading(true, `${fileName} yükleniyor...`, msg),
      });
    } else if (format === 'skp') {
      if (els.btnLoadingStop) els.btnLoadingStop.classList.add('hidden');
      modelData = await loadSkpModel(arrayBuffer, fileName, {
        onProgress: (msg) => setLoading(true, `${fileName} yükleniyor...`, msg),
      });
    } else {
      if (els.btnLoadingStop) els.btnLoadingStop.classList.add('hidden');
      modelData = await loadCadModel(arrayBuffer, fileName, format, {
        quality,
        onProgress: (msg) => setLoading(true, `${fileName} yükleniyor...`, msg),
      });
    }

    currentModelData = modelData;
    const { size } = viewer.setModel(modelData, upAxis);

    els.welcomeOverlay.classList.add('hidden');
    els.btnExportGlb.disabled = false;
    els.btnReloadModel.disabled = false;

    treeView.setData(modelData.tree);
    handleSelectionChanged(null);

    const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(2);
    els.sumName.textContent = fileName;
    els.sumFormat.textContent = modelData.stats.format;
    els.sumMeshes.textContent = modelData.stats.meshCount.toLocaleString('tr-TR');
    els.sumTris.textContent = modelData.stats.triangleCount.toLocaleString('tr-TR');
    els.sumDims.textContent = formatDimsTriple(size);

    setStatus(
      `Yüklendi: ${fileName} (${modelData.stats.format}) — ${modelData.stats.meshCount.toLocaleString('tr-TR')} parça, ${modelData.stats.triangleCount.toLocaleString('tr-TR')} üçgen (${elapsedSec} sn)`
    );
    const notes = [];
    if (modelData.stats.wasCancelled) notes.push('kısmi yükleme');
    if (modelData.stats.skippedFasteners > 0) {
      notes.push(`${modelData.stats.skippedFasteners.toLocaleString('tr-TR')} cıvata hız için atlandı`);
    }
    const suffix = notes.length > 0 ? ` — ${notes.join(', ')}` : '';
    showToast(`${fileName} yüklendi (${elapsedSec} sn${suffix}).`, 'success');
  } catch (err) {
    console.error('Model yükleme hatası:', err);
    const msg = err instanceof Error ? err.message : String(err);
    setStatus(`Hata: ${msg}`);
    showToast(`Dosya açılamadı: ${msg}`, 'error');
  } finally {
    if (els.btnLoadingStop) {
      els.btnLoadingStop.classList.add('hidden');
      els.btnLoadingStop.disabled = false;
    }
    setLoading(false);
  }
}

async function openFileObject(file) {
  if (!file) return;
  const buffer = await file.arrayBuffer();
  await loadFromBuffer(buffer, file.name);
}

async function openSampleUrl(url) {
  els.samplesMenu.classList.add('hidden');
  const fileName = url.split('/').pop() || 'ornek';
  setLoading(true, `${fileName} indiriliyor...`, 'Yerel örnek model alınıyor...');
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Örnek dosya okunamadı (${res.status})`);
    const buffer = await res.arrayBuffer();
    await loadFromBuffer(buffer, fileName);
  } catch (err) {
    setLoading(false);
    showToast(err instanceof Error ? err.message : String(err), 'error');
  }
}

// IFC kısmi yükleme durdurma butonu
if (els.btnLoadingStop) {
  els.btnLoadingStop.addEventListener('click', () => {
    els.btnLoadingStop.disabled = true;
    els.loadingDetail.textContent = 'Durduruluyor, yüklenen parçalar sahneye alınıyor...';
    cancelActiveIfcLoad();
  });
}

// Dosya seçme & örnekler
els.btnOpenFile.addEventListener('click', () => els.fileInput.click());
els.btnWelcomeOpen.addEventListener('click', () => els.fileInput.click());
els.fileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) openFileObject(file);
  e.target.value = '';
});

els.btnSamples.addEventListener('click', (e) => {
  e.stopPropagation();
  els.samplesMenu.classList.toggle('hidden');
});
document.addEventListener('click', () => els.samplesMenu.classList.add('hidden'));

document.querySelectorAll('[data-sample]').forEach((btn) => {
  btn.addEventListener('click', () => openSampleUrl(btn.getAttribute('data-sample')));
});

// Sürükle-bırak
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth += 1;
  els.dropOverlay.classList.remove('hidden');
});
window.addEventListener('dragover', (e) => {
  e.preventDefault();
});
window.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) {
    els.dropOverlay.classList.add('hidden');
  }
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  els.dropOverlay.classList.add('hidden');
  const file = e.dataTransfer?.files?.[0];
  if (file) openFileObject(file);
});

// Blender için .GLB dışa aktarma
els.btnExportGlb.addEventListener('click', async () => {
  if (!lastLoadedFile) return;
  setLoading(true, 'Blender için .GLB hazırlanıyor...', 'Geometri paketleniyor...');
  try {
    const blob = await viewer.exportGLB();
    const base = lastLoadedFile.name.replace(/\.[^.]+$/, '');
    const outName = `${base}-blender.glb`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = outName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    showToast(`${outName} indirildi. Blender'da File > Import > glTF 2.0 ile açabilirsiniz.`, 'success');
  } catch (err) {
    showToast(`GLB dışa aktarma hatası: ${err instanceof Error ? err.message : err}`, 'error');
  } finally {
    setLoading(false);
  }
});

// Yeniden yükle
els.btnReloadModel.addEventListener('click', () => {
  if (!lastLoadedFile) return;
  loadFromBuffer(lastLoadedFile.buffer, lastLoadedFile.name);
});

// Tema
els.btnTheme.addEventListener('click', () => {
  const html = document.documentElement;
  const next = html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  html.setAttribute('data-theme', next);
  els.btnTheme.textContent = next === 'dark' ? '☀' : '☾';
  if (els.metaThemeColor) {
    els.metaThemeColor.setAttribute('content', next === 'dark' ? '#171c26' : '#ffffff');
  }
  viewer.setTheme(next);
});

// Panel gizle/göster (Masaüstü yan paneller + Mobil açılır çekmeceler)
function syncDrawerBackdrop() {
  if (!els.drawerBackdrop) return;
  const anyOpen =
    !els.leftPanel.classList.contains('hidden') || !els.rightPanel.classList.contains('hidden');
  els.drawerBackdrop.classList.toggle('hidden', !(isMobileViewport() && anyOpen));
}

function setLeftPanelOpen(open) {
  if (open && isMobileViewport()) {
    els.rightPanel.classList.add('hidden');
    els.btnExpandRight.classList.remove('hidden');
  }
  els.leftPanel.classList.toggle('hidden', !open);
  els.btnExpandLeft.classList.toggle('hidden', open);
  syncDrawerBackdrop();
  viewer.resize();
}

function setRightPanelOpen(open) {
  if (open && isMobileViewport()) {
    els.leftPanel.classList.add('hidden');
    els.btnExpandLeft.classList.remove('hidden');
  }
  els.rightPanel.classList.toggle('hidden', !open);
  els.btnExpandRight.classList.toggle('hidden', open);
  syncDrawerBackdrop();
  viewer.resize();
}

els.btnCollapseLeft.addEventListener('click', () => setLeftPanelOpen(false));
els.btnExpandLeft.addEventListener('click', () => setLeftPanelOpen(true));
els.btnCollapseRight.addEventListener('click', () => setRightPanelOpen(false));
els.btnExpandRight.addEventListener('click', () => setRightPanelOpen(true));
if (els.drawerBackdrop) {
  els.drawerBackdrop.addEventListener('click', () => {
    setLeftPanelOpen(false);
    setRightPanelOpen(false);
  });
}

// Mobilde başlangıçta 3B sahne tam ekran açılsın
if (isMobileViewport()) {
  setLeftPanelOpen(false);
  setRightPanelOpen(false);
}
window.addEventListener('resize', () => {
  syncDrawerBackdrop();
});

// Ağaç arama ve tümünü göster
els.treeSearch.addEventListener('input', (e) => {
  treeView.setFilter(e.target.value);
});
els.btnShowAll.addEventListener('click', () => {
  viewer.showAllParts();
  treeView.syncVisibility((id) => viewer.isPartVisible(id));
});

// Seçim eylemleri
function centerSelectedPart() {
  if (!selectedPartId) {
    showToast('Önce modelden veya parça ağacından bir parça seçin.', 'info');
    return;
  }
  viewer.focusPart(selectedPartId);
}

els.btnFocusSelected.addEventListener('click', centerSelectedPart);
els.btnCenterSelected.addEventListener('click', centerSelectedPart);
els.btnToggleSelected.addEventListener('click', () => {
  if (!selectedPartId) return;
  const nextVis = !viewer.isPartVisible(selectedPartId);
  viewer.setPartsVisibility([selectedPartId], nextVis);
  treeView.syncVisibility((id) => viewer.isPartVisible(id));
});
els.btnIsolateSelected.addEventListener('click', () => {
  if (!selectedPartId) return;
  viewer.isolatePart(selectedPartId);
  treeView.syncVisibility((id) => viewer.isPartVisible(id));
});

// Tekla tarzı gezinme araçları: Yüze Dik Bak, Dönme Noktası, Ortogonal, 180°
function activateNavTool(tool) {
  if (!currentModelData) {
    showToast('Önce bir 3B model yükleyin.', 'info');
    return;
  }
  if (viewer.measure.active) {
    viewer.setMeasureMode(false);
    els.btnMeasureToggle.classList.remove('active');
    els.measurePanel.classList.add('hidden');
  }
  viewer.setNavTool(tool);
}

function toggleOrthoProjection() {
  const isOrtho = viewer.toggleProjection();
  if (els.btnToggleOrtho) els.btnToggleOrtho.classList.toggle('active', isOrtho);
  setStatus(isOrtho ? 'Görünüm: Ortogonal (Paralel Projeksiyon)' : 'Görünüm: Perspektif Projeksiyon');
}

if (els.btnViewPlane) els.btnViewPlane.addEventListener('click', () => activateNavTool('viewOnPlane'));
if (els.btnSetPivot) els.btnSetPivot.addEventListener('click', () => activateNavTool('setPivot'));
if (els.btnToggleOrtho) els.btnToggleOrtho.addEventListener('click', toggleOrthoProjection);
if (els.btnFlipView) els.btnFlipView.addEventListener('click', () => viewer.flipView180());

// Otomatik Döndürme (Auto Rotate)
function toggleAutoRotate(forceState) {
  const next =
    typeof forceState === 'boolean'
      ? forceState
      : !els.btnAutoRotate.classList.contains('active');
  els.btnAutoRotate.classList.toggle('active', next);
  viewer.setAutoRotate(next);
}
els.btnAutoRotate.addEventListener('click', () => toggleAutoRotate());

// Kamera görünümleri
els.btnFit.addEventListener('click', () => viewer.fitToObject());
els.btnViewIso.addEventListener('click', () => viewer.setStandardView('iso'));
els.btnViewFront.addEventListener('click', () => viewer.setStandardView('front'));
els.btnViewTop.addEventListener('click', () => viewer.setStandardView('top'));
els.btnViewRight.addEventListener('click', () => viewer.setStandardView('right'));

// Render modları
const modeButtons = [
  ['shaded', els.btnModeShaded],
  ['edges', els.btnModeEdges],
  ['wireframe', els.btnModeWire],
  ['xray', els.btnModeXray],
];
for (const [mode, btn] of modeButtons) {
  btn.addEventListener('click', () => {
    modeButtons.forEach(([, b]) => b.classList.remove('active'));
    btn.classList.add('active');
    viewer.applyRenderMode(mode);
  });
}

// Izgara
els.btnGridToggle.addEventListener('click', () => {
  const next = !els.btnGridToggle.classList.contains('active');
  els.btnGridToggle.classList.toggle('active', next);
  viewer.setGridVisible(next);
});

// Kesit Alma (Tekla tarzı çoklu kesit düzlemi & 3B sürükleme)
function renderClipUI(state) {
  const count = state.planes.length;
  if (els.clipCountBadge) els.clipCountBadge.textContent = `${count}/${state.maxPlanes}`;
  if (els.clipEnabled) els.clipEnabled.checked = state.globalEnabled;
  if (els.clipHelper) els.clipHelper.checked = state.showHelpers;
  if (els.btnClipClearAll) els.btnClipClearAll.disabled = count === 0;
  if (els.btnClipToggle) {
    const panelOpen = !els.clippingPanel.classList.contains('hidden');
    els.btnClipToggle.classList.toggle('active', panelOpen || (count > 0 && state.globalEnabled));
  }

  if (!els.clipList) return;
  if (count === 0) {
    els.clipList.innerHTML =
      '<div class="empty-hint-sm">Henüz kesit yok. <strong>"Yüzeyden Ekle"</strong> ile herhangi bir plakaya tıklayın veya <strong>+X / +Y / +Z</strong> seçin. 3B oklardan tutup sürükleyebilirsiniz.</div>';
    return;
  }

  const maxOff = state.halfSpan || 5;
  const step = Math.max(maxOff / 250, 0.001);
  els.clipList.innerHTML = '';

  for (const p of state.planes) {
    const card = document.createElement('div');
    card.className = `clip-plane-card${p.enabled ? '' : ' clip-disabled'}`;
    card.innerHTML = `
      <div class="clip-plane-top">
        <span class="clip-plane-name">
          <span class="clip-dot" style="background:${p.colorHex}"></span>
          <span>${escapeHtml(p.label)}</span>
        </span>
        <span class="clip-plane-val">${escapeHtml(p.offsetText)}</span>
        <div class="clip-plane-btns">
          <button class="btn-tiny" data-act="toggle" title="Kesiti aç/kapat">${p.enabled ? '👁' : '🚫'}</button>
          <button class="btn-tiny" data-act="flip" title="Kesit yönünü ters çevir">⇄</button>
          <button class="btn-tiny" data-act="align" title="Kamerayı bu kesit düzlemine dik hizala">📐</button>
          <button class="btn-tiny" data-act="del" title="Bu kesit düzlemini sil">✕</button>
        </div>
      </div>
      <div class="clip-plane-slider-row">
        <input type="range" class="clip-plane-slider" min="${(-maxOff).toFixed(3)}" max="${maxOff.toFixed(3)}" step="${step.toFixed(4)}" value="${Math.max(-maxOff, Math.min(maxOff, p.offset)).toFixed(4)}" />
      </div>
      <div class="clip-nudge-row">
        <button class="btn-tiny" data-nudge="-0.1">-100</button>
        <button class="btn-tiny" data-nudge="-0.01">-10</button>
        <button class="btn-tiny" data-nudge="0" title="Başlangıç noktasına sıfırla">0</button>
        <button class="btn-tiny" data-nudge="0.01">+10</button>
        <button class="btn-tiny" data-nudge="0.1">+100 mm</button>
      </div>
    `;

    card.querySelector('[data-act="toggle"]').addEventListener('click', () => viewer.clip.togglePlaneEnabled(p.id));
    card.querySelector('[data-act="flip"]').addEventListener('click', () => viewer.clip.flipPlane(p.id));
    card.querySelector('[data-act="align"]').addEventListener('click', () => viewer.clip.alignCameraToPlane(p.id));
    card.querySelector('[data-act="del"]').addEventListener('click', () => viewer.clip.removePlane(p.id));

    const slider = card.querySelector('.clip-plane-slider');
    slider.addEventListener('input', (e) => {
      viewer.clip.setPlaneOffset(p.id, Number(e.target.value));
    });

    card.querySelectorAll('[data-nudge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = Number(btn.getAttribute('data-nudge'));
        if (delta === 0) viewer.clip.setPlaneOffset(p.id, 0);
        else viewer.clip.nudgePlane(p.id, delta);
      });
    });

    els.clipList.appendChild(card);
  }
}

function toggleClipping(forceOpen) {
  const open = typeof forceOpen === 'boolean' ? forceOpen : els.clippingPanel.classList.contains('hidden');
  els.clippingPanel.classList.toggle('hidden', !open);
  if (open && isMobileViewport()) {
    setLeftPanelOpen(false);
    setRightPanelOpen(false);
  }
  renderClipUI(viewer.clip.getState());
}

els.btnClipToggle.addEventListener('click', () => toggleClipping());
els.btnClipClose.addEventListener('click', () => toggleClipping(false));

if (els.btnClipPickFace) {
  els.btnClipPickFace.addEventListener('click', () => {
    if (!currentModelData) {
      showToast('Önce bir 3B model yükleyin.', 'info');
      return;
    }
    if (viewer.clip.planes.length >= 6) {
      showToast('En fazla 6 kesit düzlemi aynı anda eklenebilir.', 'info');
      return;
    }
    activateNavTool('addClipPlane');
  });
}

document.querySelectorAll('.clip-add-axis').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!currentModelData) {
      showToast('Önce bir 3B model yükleyin.', 'info');
      return;
    }
    const added = viewer.clip.addAxisPlane(btn.getAttribute('data-add-axis'));
    if (!added) showToast('En fazla 6 kesit düzlemi eklenebilir.', 'info');
  });
});

if (els.btnClipBoxModel) {
  els.btnClipBoxModel.addEventListener('click', () => {
    if (!currentModelData) {
      showToast('Önce bir 3B model yükleyin.', 'info');
      return;
    }
    viewer.clip.createSectionBox();
    showToast('6 yüzeyli Kesit Kutusu oluşturuldu. 3B okları sürükleyerek kırpabilirsiniz.', 'success');
  });
}

if (els.btnClipBoxSelected) {
  els.btnClipBoxSelected.addEventListener('click', () => {
    if (!selectedPartId) {
      showToast('Önce modelden bir parça seçin.', 'info');
      return;
    }
    viewer.clip.createSelectedPartSectionBox();
    showToast('Seçili parça etrafında Kesit Kutusu oluşturuldu.', 'success');
  });
}

if (els.clipEnabled) {
  els.clipEnabled.addEventListener('change', (e) => viewer.clip.setGlobalEnabled(e.target.checked));
}
if (els.clipHelper) {
  els.clipHelper.addEventListener('change', (e) => viewer.clip.setShowHelpers(e.target.checked));
}
if (els.btnClipClearAll) {
  els.btnClipClearAll.addEventListener('click', () => viewer.clip.clearAll());
}

// Ölçüm
function setMeasureMinimized(minimized) {
  els.measurePanel.classList.toggle('minimized', minimized);
  if (els.btnMeasureMinimize) {
    els.btnMeasureMinimize.textContent = minimized ? '▴' : '▾';
  }
}

function toggleMeasure(forceActive) {
  const active =
    typeof forceActive === 'boolean'
      ? forceActive
      : !els.btnMeasureToggle.classList.contains('active');
  if (active && viewer.isAutoRotate()) {
    toggleAutoRotate(false); // Ölçüm alırken otomatik döndürmeyi durdur
  }
  els.btnMeasureToggle.classList.toggle('active', active);
  els.measurePanel.classList.toggle('hidden', !active);
  if (active) {
    setMeasureMinimized(false);
    if (isMobileViewport()) {
      setLeftPanelOpen(false);
      setRightPanelOpen(false);
    }
  }
  viewer.setMeasureMode(active);
}
els.btnMeasureToggle.addEventListener('click', () => toggleMeasure());
els.btnMeasureClear.addEventListener('click', () => viewer.clearMeasurement());
els.btnMeasureClose.addEventListener('click', () => toggleMeasure(false));
if (els.btnMeasureMinimize) {
  els.btnMeasureMinimize.addEventListener('click', () => {
    setMeasureMinimized(!els.measurePanel.classList.contains('minimized'));
  });
}

document.querySelectorAll('[data-measure-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-measure-mode]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    viewer.measure.setMode(btn.getAttribute('data-measure-mode'));
  });
});

els.measureSnap.addEventListener('change', (e) => {
  viewer.measure.setSnapEnabled(e.target.checked);
});
document.querySelectorAll('[data-snap-type]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.getAttribute('data-snap-type');
    const next = !btn.classList.contains('active');
    viewer.measure.setSnapFilter(key, next);
  });
});
els.btnSnapAll.addEventListener('click', () => {
  viewer.measure.setSnapEnabled(true);
  viewer.measure.setAllSnapFilters(true);
});
els.btnSnapNone.addEventListener('click', () => {
  viewer.measure.setAllSnapFilters(false);
});
els.snapRadiusSlider.addEventListener('input', (e) => {
  viewer.measure.setSnapRadius(Number(e.target.value));
});
document.querySelectorAll('[data-axis-lock]').forEach((btn) => {
  btn.addEventListener('click', () => {
    viewer.measure.setAxisLock(btn.getAttribute('data-axis-lock'));
  });
});
els.measureAxes.addEventListener('change', (e) => {
  viewer.measure.setShowAxesBreakdown(e.target.checked);
});
els.measureUnit.addEventListener('change', (e) => {
  viewer.measure.setUnit(e.target.value);
});
els.btnMeasureFinish.addEventListener('click', () => {
  viewer.measure.finishDraftPolygon();
});
els.btnMeasureCancelDraft.addEventListener('click', () => {
  viewer.measure.cancelDraft();
});
els.btnMeasureCopy.addEventListener('click', async () => {
  const text = viewer.measure.getClipboardText();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showToast('Ölçümler panoya kopyalandı.', 'success');
  } catch {
    showToast('Panoya kopyalama tarayıcı tarafından engellendi.', 'error');
  }
});

// Klavye kısayolları
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.key === 'f' || e.key === 'F') {
    viewer.fitToObject();
  } else if (e.key === 'n' || e.key === 'N') {
    if (e.shiftKey) {
      viewer.flipView180();
    } else {
      activateNavTool('viewOnPlane');
    }
  } else if ((e.key === 'x' || e.key === 'X') && e.shiftKey) {
    if (els.clippingPanel.classList.contains('hidden')) toggleClipping(true);
    activateNavTool('addClipPlane');
  } else if (e.key === 'v' || e.key === 'V') {
    activateNavTool('setPivot');
  } else if (e.key === 'o' || e.key === 'O') {
    toggleOrthoProjection();
  } else if (e.key === 'c' || e.key === 'C') {
    centerSelectedPart();
  } else if (e.key === 'r' || e.key === 'R') {
    toggleAutoRotate();
  } else if (e.key === 'm' || e.key === 'M') {
    if (viewer.navTool) viewer.setNavTool(null);
    toggleMeasure();
  } else if ((e.key === 's' || e.key === 'S') && viewer.measure.active) {
    viewer.measure.setSnapEnabled(!viewer.measure.snapEngine.enabled);
  } else if (e.key === 'Enter' && viewer.measure.active && viewer.measure.mode === 'area') {
    viewer.measure.finishDraftPolygon();
  } else if (e.key === 'Escape') {
    if (viewer.navTool) {
      viewer.setNavTool(null);
      setStatus('Gezinme aracı iptal edildi.');
    } else if (viewer.measure.active) {
      if (viewer.measure.draftPoints.length > 0) {
        viewer.measure.cancelDraft();
      } else {
        toggleMeasure(false);
      }
    } else {
      viewer.clearSelection();
    }
  }
});

// Windows'ta dosyaya çift tıklayarak doğrudan açma (?open=<token>)
async function checkInitialOpenedFile() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('open');
  if (!token) return;

  window.history.replaceState(null, '', '/');
  setLoading(true, 'Dosya açılıyor...', 'Yerel dosya okunuyor...');
  try {
    const res = await fetch(`/api/file?token=${encodeURIComponent(token)}`);
    if (!res.ok) {
      throw new Error(`Dosya alınamadı (HTTP ${res.status})`);
    }
    const encodedName = res.headers.get('X-File-Name') || 'model.step';
    const fileName = decodeURIComponent(encodedName);
    const buffer = await res.arrayBuffer();
    await loadFromBuffer(buffer, fileName);
  } catch (err) {
    setLoading(false);
    showToast(`Dosya doğrudan açılamadı: ${err instanceof Error ? err.message : err}`, 'error');
  }
}

checkInitialOpenedFile();

// Windows / Masaüstü PWA (Chrome & Edge): "Birlikte Aç" / Dosyaya Çift Tık (File Handling API)
if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async (launchParams) => {
    if (!launchParams?.files || launchParams.files.length === 0) return;
    try {
      const fileHandle = launchParams.files[0];
      const file = await fileHandle.getFile();
      if (file) {
        await openFileObject(file);
      }
    } catch (err) {
      setLoading(false);
      showToast(`Birlikte Aç dosyası okunamadı: ${err instanceof Error ? err.message : err}`, 'error');
    }
  });
}

// Android APK: WhatsApp / Dosyalar "Birlikte Aç" & "Paylaş" ile gelen dosyayı doğrudan aç
let nativeFileLoading = false;
async function checkNativeIncomingFile() {
  const nativeBridge = window.NanoMetalNative;
  if (!nativeBridge || nativeFileLoading) return;
  if (!nativeBridge.hasPendingFile()) return;

  nativeFileLoading = true;
  try {
    const fileName = nativeBridge.getPendingFileName() || 'model.ifc';
    const totalSize = Number(nativeBridge.getPendingFileSize()) || 0;
    if (totalSize <= 0) {
      nativeBridge.clearPendingFile();
      return;
    }

    setLoading(true, `${fileName} açılıyor...`, 'Dosya uygulamaya aktarılıyor...');
    const bytes = new Uint8Array(totalSize);
    const CHUNK_SIZE = 2 * 1024 * 1024;
    let offset = 0;

    while (offset < totalSize) {
      const len = Math.min(CHUNK_SIZE, totalSize - offset);
      const b64 = nativeBridge.readPendingFileChunk(offset, len);
      if (!b64) break;
      const bin = atob(b64);
      for (let i = 0; i < bin.length; i++) {
        bytes[offset + i] = bin.charCodeAt(i);
      }
      offset += bin.length;
    }

    nativeBridge.clearPendingFile();
    await loadFromBuffer(bytes.buffer, fileName);
  } catch (err) {
    setLoading(false);
    showToast(`Gelen dosya açılamadı: ${err instanceof Error ? err.message : err}`, 'error');
  } finally {
    nativeFileLoading = false;
  }
}

window.addEventListener('nanometal-native-file', () => {
  checkNativeIncomingFile();
});
checkNativeIncomingFile();

// Çevrimdışı PWA Service Worker kaydı & Ana Ekrana Ekle istemi
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (els.btnInstallPwa) {
    els.btnInstallPwa.classList.remove('hidden');
  }
});

if (els.btnInstallPwa) {
  els.btnInstallPwa.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      showToast('Nano Metal Viewer ana ekrana eklendi.', 'success');
    }
    deferredInstallPrompt = null;
    els.btnInstallPwa.classList.add('hidden');
  });
}

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  if (els.btnInstallPwa) els.btnInstallPwa.classList.add('hidden');
});

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((err) => {
      console.warn('Service Worker kaydedilemedi:', err);
    });
  });
}
