export class TreeView {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.rootData = null;
    this.filterText = '';
    this.selectedId = null;
    this.hiddenParts = new Set();
    this.collapsedNodes = new Set();
    this.expandedLimits = new Map();
    this.rowById = new Map();
  }

  setData(rootData) {
    this.rootData = rootData;
    this.selectedId = null;
    this.hiddenParts.clear();
    this.collapsedNodes.clear();
    this.expandedLimits.clear();
    this.render();
  }

  setFilter(text) {
    this.filterText = (text || '').trim().toLowerCase();
    this.render();
  }

  setSelected(partId) {
    this.selectedId = partId;
    for (const [id, row] of this.rowById.entries()) {
      row.classList.toggle('selected', id === partId);
    }
    if (partId && this.rowById.has(partId)) {
      this.rowById.get(partId).scrollIntoView({ block: 'nearest' });
    }
  }

  syncVisibility(isVisibleFn) {
    this.hiddenParts.clear();
    if (!this.rootData) return;
    for (const id of this.rootData.partIds || []) {
      if (!isVisibleFn(id)) {
        this.hiddenParts.add(id);
      }
    }
    this.render();
  }

  matchesFilter(node) {
    if (!this.filterText) return true;
    const text = `${node.name || ''} ${node.type || ''}`.toLowerCase();
    if (text.includes(this.filterText)) return true;
    if (Array.isArray(node.children)) {
      return node.children.some((c) => this.matchesFilter(c));
    }
    return false;
  }

  render() {
    this.container.innerHTML = '';
    this.rowById.clear();

    if (!this.rootData) {
      this.container.innerHTML =
        '<div class="empty-hint">Henüz model yüklenmedi.<br />IFC, STEP veya IGES dosyası açın.</div>';
      return;
    }

    const frag = document.createDocumentFragment();
    const el = this.buildNodeEl(this.rootData, 0);
    if (el) {
      frag.appendChild(el);
    } else {
      const empty = document.createElement('div');
      empty.className = 'empty-hint';
      empty.textContent = 'Aramayla eşleşen parça bulunamadı.';
      frag.appendChild(empty);
    }
    this.container.appendChild(frag);
  }

  buildNodeEl(node, depth) {
    if (!this.matchesFilter(node)) return null;

    const wrapper = document.createElement('div');
    wrapper.className = 'tree-node';

    const hasChildren = Array.isArray(node.children) && node.children.length > 0;
    const isCollapsed = !this.filterText && (this.collapsedNodes.has(node.id) || (depth >= 2 && node.children.length > 40));

    const allParts = node.partIds || [];
    const allHidden = allParts.length > 0 && allParts.every((id) => this.hiddenParts.has(id));

    const row = document.createElement('div');
    row.className = 'tree-row';
    if (node.id === this.selectedId) row.classList.add('selected');
    if (allHidden) row.classList.add('hidden-item');
    this.rowById.set(node.id, row);

    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'tree-toggle';
    toggleBtn.textContent = hasChildren ? (isCollapsed ? '▸' : '▾') : '';
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!hasChildren) return;
      if (this.collapsedNodes.has(node.id)) {
        this.collapsedNodes.delete(node.id);
      } else {
        this.collapsedNodes.add(node.id);
      }
      this.render();
    });

    const label = document.createElement('span');
    label.className = 'tree-label';
    label.textContent = node.name || 'İsimsiz';
    label.title = `${node.name || 'İsimsiz'} (${node.type || ''})`;

    const typeBadge = document.createElement('span');
    typeBadge.className = 'tree-type';
    typeBadge.textContent = node.type || '';

    const eyeBtn = document.createElement('button');
    eyeBtn.className = 'tree-eye';
    eyeBtn.textContent = allHidden ? '✕' : '◉';
    eyeBtn.title = allHidden ? 'Göster' : 'Gizle';
    eyeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetVisible = allHidden;
      for (const pid of allParts) {
        if (targetVisible) {
          this.hiddenParts.delete(pid);
        } else {
          this.hiddenParts.add(pid);
        }
      }
      if (this.callbacks.onToggleVisibility) {
        this.callbacks.onToggleVisibility(allParts, targetVisible);
      }
      this.render();
    });

    row.addEventListener('click', () => {
      if (allParts.length === 1 && !hasChildren) {
        if (this.callbacks.onSelectPart) {
          this.callbacks.onSelectPart(allParts[0]);
        }
      } else if (hasChildren) {
        if (this.collapsedNodes.has(node.id)) {
          this.collapsedNodes.delete(node.id);
        } else {
          this.collapsedNodes.add(node.id);
        }
        this.render();
      }
    });

    row.addEventListener('dblclick', () => {
      if (allParts.length === 1 && this.callbacks.onFocusPart) {
        this.callbacks.onFocusPart(allParts[0]);
      }
    });

    row.append(toggleBtn, label);
    if (node.type) row.appendChild(typeBadge);
    if (allParts.length > 0) row.appendChild(eyeBtn);
    wrapper.appendChild(row);

    if (hasChildren && !isCollapsed) {
      const childrenBox = document.createElement('div');
      childrenBox.className = 'tree-children';
      const limit = this.expandedLimits.get(node.id) || 200;
      let rendered = 0;
      let matchedTotal = 0;
      for (const child of node.children) {
        if (!this.matchesFilter(child)) continue;
        matchedTotal += 1;
        if (rendered < limit) {
          const childEl = this.buildNodeEl(child, depth + 1);
          if (childEl) {
            childrenBox.appendChild(childEl);
            rendered += 1;
          }
        }
      }
      if (matchedTotal > limit) {
        const moreBtn = document.createElement('button');
        moreBtn.className = 'btn-mini';
        moreBtn.style.margin = '4px 0 4px 18px';
        moreBtn.textContent = `Daha fazla göster (+${matchedTotal - limit} parça)`;
        moreBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.expandedLimits.set(node.id, limit + 300);
          this.render();
        });
        childrenBox.appendChild(moreBtn);
      }
      wrapper.appendChild(childrenBox);
    }

    return wrapper;
  }
}
