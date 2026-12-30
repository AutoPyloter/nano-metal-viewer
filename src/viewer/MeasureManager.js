import * as THREE from 'three';
import { SnapEngine, SNAP_TYPES, getSnapIconSvg } from './SnapEngine.js';

function projectToScreen(vec3, camera, width, height) {
  const v = vec3.clone().project(camera);
  return {
    x: (v.x * 0.5 + 0.5) * width,
    y: (-v.y * 0.5 + 0.5) * height,
    z: v.z,
  };
}

// 3B poligon alanı (Newell normali üzerinden)
function computePolygonArea(points) {
  if (points.length < 3) return 0;
  const origin = points[0];
  const sum = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const cross = new THREE.Vector3();

  for (let i = 1; i < points.length - 1; i++) {
    v1.subVectors(points[i], origin);
    v2.subVectors(points[i + 1], origin);
    cross.crossVectors(v1, v2);
    sum.add(cross);
  }
  return 0.5 * sum.length();
}

export class MeasureManager {
  constructor(viewer, labelsContainer, callbacks = {}) {
    this.viewer = viewer;
    this.labelsContainer = labelsContainer;
    this.callbacks = callbacks;

    this.active = false;
    this.mode = 'distance'; // 'distance' | 'angle' | 'area' | 'point'
    this.unit = 'auto'; // 'auto' | 'mm' | 'cm' | 'm'
    this.axisLock = 'none'; // 'none' | 'x' | 'y' | 'z'
    this.showAxesBreakdown = true;

    this.snapEngine = new SnapEngine();
    const isCoarsePointer =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);
    if (isCoarsePointer) {
      this.snapEngine.radiusPx = 28;
    }

    this.rootGroup = new THREE.Group();
    this.rootGroup.name = '__measureRoot';
    this.viewer.scene.add(this.rootGroup);

    // 2B ekran-uzayı keskin CAD OSNAP hedef ikonu + etiket
    this.reticleEl = document.createElement('div');
    this.reticleEl.className = 'osnap-reticle hidden';
    this.reticleEl.innerHTML = `<div class="osnap-symbol"></div><div class="osnap-tag"></div>`;
    this.labelsContainer.appendChild(this.reticleEl);
    this.reticleSymbolEl = this.reticleEl.querySelector('.osnap-symbol');
    this.reticleTagEl = this.reticleEl.querySelector('.osnap-tag');

    // Yakalanan kenar vurgusu (3B parlayan çizgi)
    this.snapHighlightGroup = new THREE.Group();
    this.rootGroup.add(this.snapHighlightGroup);

    this.lastSnap = null;
    this.lastReticlePos = null;

    // Geçici çalışma noktaları ve önizleme
    this.draftPoints = [];
    this.draftGroup = new THREE.Group();
    this.rootGroup.add(this.draftGroup);

    this.previewGroup = new THREE.Group();
    this.rootGroup.add(this.previewGroup);

    this.previewLabel = this.createLabelEl('measure-3d-label preview-label');
    this.previewLabel.style.display = 'none';
    this.previewAnchor = null;

    // Paylaşımlı birim küre geometrisi (ekran boyutuna göre dinamik ölçeklenir)
    this.sharedSphereGeom = new THREE.SphereGeometry(1, 14, 14);
    this.dynamicMarkers = new Set();

    // Tamamlanmış ölçümler
    this.items = [];
    this.itemCounter = 0;

    this.raycaster = new THREE.Raycaster();
  }

  createLabelEl(className = 'measure-3d-label') {
    const el = document.createElement('div');
    el.className = className;
    this.labelsContainer.appendChild(el);
    return el;
  }

  formatLength(meters) {
    const u = this.unit;
    if (u === 'mm' || (u === 'auto' && Math.abs(meters) < 1)) {
      return `${(meters * 1000).toFixed(1)} mm`;
    }
    if (u === 'cm') {
      return `${(meters * 100).toFixed(2)} cm`;
    }
    return `${meters.toFixed(3)} m`;
  }

  formatArea(sqMeters) {
    const u = this.unit;
    if (u === 'mm' || (u === 'auto' && sqMeters < 0.01)) {
      return `${(sqMeters * 1e6).toFixed(1)} mm²`;
    }
    if (u === 'cm' || (u === 'auto' && sqMeters < 0.5)) {
      return `${(sqMeters * 1e4).toFixed(2)} cm²`;
    }
    return `${sqMeters.toFixed(3)} m²`;
  }

  setActive(active) {
    this.active = active;
    this.viewer.renderer.domElement.style.cursor = active ? 'crosshair' : 'default';
    if (!active) {
      this.cancelDraft();
      this.hideReticle();
      this.lastSnap = null;
    }
    this.emitState();
  }

  setMode(mode) {
    this.mode = mode;
    this.cancelDraft();
    this.emitState();
  }

  setUnit(unit) {
    this.unit = unit;
    this.refreshAllLabels();
    this.emitState();
  }

  setAxisLock(axis) {
    this.axisLock = axis;
    this.emitState();
  }

  setSnapEnabled(enabled) {
    this.snapEngine.enabled = Boolean(enabled);
    this.emitState();
  }

  setSnapFilter(snapType, enabled) {
    if (snapType in this.snapEngine.filters) {
      this.snapEngine.filters[snapType] = Boolean(enabled);
      this.emitState();
    }
  }

  setAllSnapFilters(enabled) {
    for (const key of Object.keys(this.snapEngine.filters)) {
      this.snapEngine.filters[key] = Boolean(enabled);
    }
    this.emitState();
  }

  setSnapRadius(px) {
    this.snapEngine.radiusPx = Math.max(6, Math.min(48, Number(px) || 20));
    this.emitState();
  }

  setShowAxesBreakdown(show) {
    this.showAxesBreakdown = show;
    for (const item of this.items) {
      if (item.axesGroup) {
        item.axesGroup.visible = show;
      }
    }
  }

  hideReticle() {
    this.reticleEl.classList.add('hidden');
    this.lastReticlePos = null;
    this.disposeGroup(this.snapHighlightGroup);
  }

  disposeGroup(group) {
    while (group.children.length > 0) {
      const ch = group.children[0];
      group.remove(ch);
      ch.traverse((o) => {
        if (o.userData?.isDynamicPointMarker) {
          this.dynamicMarkers.delete(o);
        }
        if (o.geometry && !o.userData?.sharedGeom) o.geometry.dispose();
        if (o.material) {
          const list = Array.isArray(o.material) ? o.material : [o.material];
          list.forEach((m) => m.dispose());
        }
      });
    }
  }

  cancelDraft() {
    this.draftPoints = [];
    this.disposeGroup(this.draftGroup);
    this.disposeGroup(this.previewGroup);
    this.previewLabel.style.display = 'none';
    this.previewAnchor = null;
    this.emitState();
  }

  clearAll() {
    this.cancelDraft();
    this.hideReticle();
    for (const item of this.items) {
      this.rootGroup.remove(item.group);
      this.disposeGroup(item.group);
      if (item.labelEl) item.labelEl.remove();
    }
    this.items = [];
    this.emitState();
  }

  removeItem(id) {
    const idx = this.items.findIndex((it) => it.id === id);
    if (idx === -1) return;
    const [item] = this.items.splice(idx, 1);
    this.rootGroup.remove(item.group);
    this.disposeGroup(item.group);
    if (item.labelEl) item.labelEl.remove();
    this.emitState();
  }

  focusItem(id) {
    const item = this.items.find((it) => it.id === id);
    if (!item || !item.points.length) return;
    const box = new THREE.Box3();
    item.points.forEach((p) => box.expandByPoint(p));
    const sphere = new THREE.Sphere();
    box.getBoundingSphere(sphere);
    const radius = Math.max(sphere.radius, this.viewer.modelRadius * 0.08, 0.02);
    const fovRad = THREE.MathUtils.degToRad(this.viewer.camera.fov);
    const dist = (radius / Math.sin(fovRad / 2)) * 2.2;
    const dir = this.viewer.camera.position.clone().sub(this.viewer.controls.target).normalize();
    if (dir.lengthSq() < 0.001) dir.set(1, 0.78, 1).normalize();
    const nextPos = sphere.center.clone().addScaledVector(dir, dist);
    this.viewer.animateCameraTo(nextPos, sphere.center, 320);
  }

  applyAxisLock(rawPoint) {
    if (this.axisLock === 'none' || this.draftPoints.length === 0) {
      return rawPoint;
    }
    const base = this.draftPoints[this.draftPoints.length - 1];
    const locked = base.clone();
    locked[this.axisLock] = rawPoint[this.axisLock];
    return locked;
  }

  pickPoint(clientX, clientY) {
    if (!this.viewer.currentModel) return null;
    const dom = this.viewer.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const ndc = new THREE.Vector2(
      (mx / rect.width) * 2 - 1,
      -(my / rect.height) * 2 + 1
    );

    this.raycaster.setFromCamera(ndc, this.viewer.camera);
    const hits = this.raycaster.intersectObjects(this.viewer.getPickableMeshes(), false);
    const activeClip = this.viewer.isClippingActive();
    const hit = hits.find((h) => !activeClip || this.viewer.clipPlane.distanceToPoint(h.point) >= -1e-4);
    if (!hit) return null;

    const refPoint = this.draftPoints.length > 0 ? this.draftPoints[this.draftPoints.length - 1] : null;
    const snapped = this.snapEngine.resolve(hit, mx, my, this.viewer.camera, rect.width, rect.height, refPoint);
    if (!snapped) return null;

    snapped.point = this.applyAxisLock(snapped.point);
    return snapped;
  }

  handlePointerMove(event) {
    this.handlePointerMoveAt(event.clientX, event.clientY);
  }

  handlePointerMoveAt(clientX, clientY) {
    if (!this.active) return;
    const picked = this.pickPoint(clientX, clientY);
    this.lastSnap = picked;

    if (!picked) {
      this.hideReticle();
      this.disposeGroup(this.previewGroup);
      this.previewLabel.style.display = 'none';
      this.previewAnchor = null;
      this.emitState();
      return;
    }

    // 2B keskin OSNAP hedef ikonunu güncelle
    const meta = SNAP_TYPES[picked.snapType] || SNAP_TYPES.surface;
    this.reticleEl.classList.remove('hidden');
    this.reticleEl.style.setProperty('--snap-color', meta.color);
    this.reticleSymbolEl.innerHTML = getSnapIconSvg(picked.snapType, 20);
    const lockSuffix =
      this.axisLock !== 'none' && this.draftPoints.length > 0
        ? ` [${this.axisLock.toUpperCase()} Kilitli]`
        : '';
    this.reticleTagEl.textContent = `${picked.detailLabel}${lockSuffix}`;
    this.lastReticlePos = picked.point.clone();

    // Kenar yakalandıysa 3B kenarı vurgula
    this.disposeGroup(this.snapHighlightGroup);
    if (picked.highlightEdge && picked.highlightEdge.length === 2) {
      this.snapHighlightGroup.add(this.makeLine(picked.highlightEdge, meta.hex, false));
    }

    this.updatePreview(picked.point);
    this.emitState();
  }

  handleClick(event) {
    return this.handleClickAt(event.clientX, event.clientY);
  }

  handleClickAt(clientX, clientY) {
    if (!this.active) return false;
    const picked = this.pickPoint(clientX, clientY);
    if (!picked) return true;

    const pt = picked.point.clone();

    if (this.mode === 'point') {
      this.commitPointMeasure(pt);
      return true;
    }

    this.draftPoints.push(pt);
    this.rebuildDraftVisuals();

    if (this.mode === 'distance' && this.draftPoints.length === 2) {
      this.commitDistanceMeasure(this.draftPoints[0], this.draftPoints[1]);
      this.cancelDraft();
    } else if (this.mode === 'angle' && this.draftPoints.length === 3) {
      this.commitAngleMeasure(this.draftPoints[0], this.draftPoints[1], this.draftPoints[2]);
      this.cancelDraft();
    } else {
      this.emitState();
    }
    return true;
  }

  finishDraftPolygon() {
    if (this.mode !== 'area' || this.draftPoints.length < 2) return;
    this.commitAreaMeasure([...this.draftPoints]);
    this.cancelDraft();
  }

  makePointSphere(point, colorHex = 0xf43f5e) {
    const mesh = new THREE.Mesh(
      this.sharedSphereGeom,
      new THREE.MeshBasicMaterial({ color: colorHex, depthTest: false })
    );
    mesh.position.copy(point);
    mesh.renderOrder = 999;
    mesh.userData = { isDynamicPointMarker: true, sharedGeom: true };
    this.dynamicMarkers.add(mesh);
    this.updateMarkerScale(mesh);
    return mesh;
  }

  updateMarkerScale(marker) {
    const dom = this.viewer.renderer.domElement;
    const height = dom.clientHeight || 600;
    const cam = this.viewer.camera;
    const dist = Math.max(cam.position.distanceTo(marker.position), 1e-5);
    const fovFactor = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) * 0.5);
    // Yakınlaşıp uzaklaştıkça ekranda hep ~4.2 px yarıçapında sabit ve net görünür
    const radius = (4.2 * dist * fovFactor) / height;
    marker.scale.setScalar(radius);
  }

  makeLine(points, colorHex = 0x38bdf8, dashed = false) {
    const geom = new THREE.BufferGeometry().setFromPoints(points);
    let mat;
    if (dashed) {
      const dashSize = Math.max(this.viewer.modelRadius * 0.02, 0.004);
      mat = new THREE.LineDashedMaterial({
        color: colorHex,
        dashSize,
        gapSize: dashSize * 0.65,
        depthTest: false,
        transparent: true,
        opacity: 0.9,
      });
    } else {
      mat = new THREE.LineBasicMaterial({ color: colorHex, depthTest: false });
    }
    const line = new THREE.Line(geom, mat);
    if (dashed) line.computeLineDistances();
    line.renderOrder = 998;
    return line;
  }

  rebuildDraftVisuals() {
    this.disposeGroup(this.draftGroup);
    for (const p of this.draftPoints) {
      this.draftGroup.add(this.makePointSphere(p, 0x38bdf8));
    }
    if (this.draftPoints.length >= 2) {
      this.draftGroup.add(this.makeLine(this.draftPoints, 0x38bdf8, false));
    }
  }

  updatePreview(hoverPoint) {
    this.disposeGroup(this.previewGroup);

    if (this.draftPoints.length === 0) {
      this.previewLabel.style.display = 'none';
      this.previewAnchor = null;
      return;
    }

    const lastPt = this.draftPoints[this.draftPoints.length - 1];
    this.previewGroup.add(this.makeLine([lastPt, hoverPoint], 0x93c5fd, true));

    if (this.mode === 'distance') {
      const dist = lastPt.distanceTo(hoverPoint);
      const dx = Math.abs(hoverPoint.x - lastPt.x);
      const dy = Math.abs(hoverPoint.y - lastPt.y);
      const dz = Math.abs(hoverPoint.z - lastPt.z);

      if (this.showAxesBreakdown) {
        const px = new THREE.Vector3(hoverPoint.x, lastPt.y, lastPt.z);
        const pxy = new THREE.Vector3(hoverPoint.x, hoverPoint.y, lastPt.z);
        this.previewGroup.add(this.makeLine([lastPt, px], 0xef4444, true));
        this.previewGroup.add(this.makeLine([px, pxy], 0x22c55e, true));
        this.previewGroup.add(this.makeLine([pxy, hoverPoint], 0x3b82f6, true));
      }

      this.previewAnchor = lastPt.clone().add(hoverPoint).multiplyScalar(0.5);
      this.previewLabel.textContent = `${this.formatLength(dist)}  (ΔX:${this.formatLength(dx)} ΔY:${this.formatLength(dy)} ΔZ:${this.formatLength(dz)})`;
      this.previewLabel.style.display = 'block';
    } else if (this.mode === 'angle' && this.draftPoints.length === 2) {
      const [a, b] = this.draftPoints;
      const deg = this.calcAngleDegrees(a, b, hoverPoint);
      this.previewAnchor = b.clone();
      this.previewLabel.textContent = `${deg.toFixed(1)}°`;
      this.previewLabel.style.display = 'block';
    } else if (this.mode === 'area') {
      const pts = [...this.draftPoints, hoverPoint];
      let perim = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        perim += pts[i].distanceTo(pts[i + 1]);
      }
      this.previewAnchor = lastPt.clone().add(hoverPoint).multiplyScalar(0.5);
      this.previewLabel.textContent = `Hat: ${this.formatLength(perim)}`;
      this.previewLabel.style.display = 'block';
    } else {
      const seg = lastPt.distanceTo(hoverPoint);
      this.previewAnchor = lastPt.clone().add(hoverPoint).multiplyScalar(0.5);
      this.previewLabel.textContent = this.formatLength(seg);
      this.previewLabel.style.display = 'block';
    }
  }

  calcAngleDegrees(a, vertex, c) {
    const v1 = a.clone().sub(vertex).normalize();
    const v2 = c.clone().sub(vertex).normalize();
    const dot = THREE.MathUtils.clamp(v1.dot(v2), -1, 1);
    return THREE.MathUtils.radToDeg(Math.acos(dot));
  }

  commitDistanceMeasure(p1, p2) {
    const id = ++this.itemCounter;
    const group = new THREE.Group();
    group.add(this.makePointSphere(p1, 0xf43f5e));
    group.add(this.makePointSphere(p2, 0xf43f5e));
    group.add(this.makeLine([p1, p2], 0x38bdf8, false));

    const axesGroup = new THREE.Group();
    const px = new THREE.Vector3(p2.x, p1.y, p1.z);
    const pxy = new THREE.Vector3(p2.x, p2.y, p1.z);
    axesGroup.add(this.makeLine([p1, px], 0xef4444, true));
    axesGroup.add(this.makeLine([px, pxy], 0x22c55e, true));
    axesGroup.add(this.makeLine([pxy, p2], 0x3b82f6, true));
    axesGroup.visible = this.showAxesBreakdown;
    group.add(axesGroup);

    this.rootGroup.add(group);

    const dist = p1.distanceTo(p2);
    const dx = Math.abs(p2.x - p1.x);
    const dy = Math.abs(p2.y - p1.y);
    const dz = Math.abs(p2.z - p1.z);
    const anchor = p1.clone().add(p2).multiplyScalar(0.5);
    const labelEl = this.createLabelEl();

    const item = {
      id,
      kind: 'distance',
      points: [p1, p2],
      anchor,
      group,
      axesGroup,
      labelEl,
      data: { dist, dx, dy, dz },
    };
    this.updateItemLabel(item);
    this.items.push(item);
    this.emitState();
  }

  commitAngleMeasure(a, b, c) {
    const id = ++this.itemCounter;
    const group = new THREE.Group();
    group.add(this.makePointSphere(a, 0xf59e0b));
    group.add(this.makePointSphere(b, 0xf43f5e));
    group.add(this.makePointSphere(c, 0xf59e0b));
    group.add(this.makeLine([a, b, c], 0xf59e0b, false));

    const dir1 = a.clone().sub(b);
    const dir2 = c.clone().sub(b);
    const len1 = dir1.length();
    const len2 = dir2.length();
    const deg = this.calcAngleDegrees(a, b, c);
    let anchor = b.clone();

    if (len1 > 1e-6 && len2 > 1e-6) {
      dir1.normalize();
      dir2.normalize();
      const arcRadius = Math.min(len1, len2) * 0.35;
      const arcPts = [];
      const steps = 20;
      const angleRad = THREE.MathUtils.degToRad(deg);
      const axis = new THREE.Vector3().crossVectors(dir1, dir2);
      if (axis.lengthSq() > 1e-10) {
        axis.normalize();
        for (let i = 0; i <= steps; i++) {
          const t = (i / steps) * angleRad;
          const v = dir1.clone().applyAxisAngle(axis, t).multiplyScalar(arcRadius).add(b);
          arcPts.push(v);
        }
        group.add(this.makeLine(arcPts, 0xfbbf24, false));
        anchor = arcPts[Math.floor(steps / 2)].clone();
      }
    }

    this.rootGroup.add(group);
    const labelEl = this.createLabelEl('measure-3d-label angle-label');

    const item = {
      id,
      kind: 'angle',
      points: [a, b, c],
      anchor,
      group,
      labelEl,
      data: { deg },
    };
    this.updateItemLabel(item);
    this.items.push(item);
    this.emitState();
  }

  commitAreaMeasure(points) {
    const id = ++this.itemCounter;
    const group = new THREE.Group();
    points.forEach((p) => group.add(this.makePointSphere(p, 0x10b981)));

    const isPolygon = points.length >= 3;
    const outlinePts = isPolygon ? [...points, points[0]] : points;
    group.add(this.makeLine(outlinePts, 0x10b981, false));

    let perimeter = 0;
    for (let i = 0; i < outlinePts.length - 1; i++) {
      perimeter += outlinePts[i].distanceTo(outlinePts[i + 1]);
    }

    let area = 0;
    const centroid = new THREE.Vector3();
    points.forEach((p) => centroid.add(p));
    centroid.divideScalar(points.length);

    if (isPolygon) {
      area = computePolygonArea(points);
      const verts = [];
      for (let i = 1; i < points.length - 1; i++) {
        verts.push(
          points[0].x, points[0].y, points[0].z,
          points[i].x, points[i].y, points[i].z,
          points[i + 1].x, points[i + 1].y, points[i + 1].z
        );
      }
      const fillGeom = new THREE.BufferGeometry();
      fillGeom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      const fillMat = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        opacity: 0.2,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const fillMesh = new THREE.Mesh(fillGeom, fillMat);
      fillMesh.renderOrder = 995;
      group.add(fillMesh);
    }

    this.rootGroup.add(group);
    const labelEl = this.createLabelEl('measure-3d-label area-label');

    const item = {
      id,
      kind: 'area',
      points,
      anchor: centroid,
      group,
      labelEl,
      data: { perimeter, area, isPolygon },
    };
    this.updateItemLabel(item);
    this.items.push(item);
    this.emitState();
  }

  commitPointMeasure(pt) {
    const id = ++this.itemCounter;
    const group = new THREE.Group();
    group.add(this.makePointSphere(pt, 0xa855f7));
    this.rootGroup.add(group);

    const labelEl = this.createLabelEl('measure-3d-label point-label');
    const item = {
      id,
      kind: 'point',
      points: [pt],
      anchor: pt.clone(),
      group,
      labelEl,
      data: { x: pt.x, y: pt.y, z: pt.z },
    };
    this.updateItemLabel(item);
    this.items.push(item);
    this.emitState();
  }

  updateItemLabel(item) {
    if (item.kind === 'distance') {
      const { dist, dx, dy, dz } = item.data;
      item.labelEl.textContent = this.formatLength(dist);
      item.title = `Mesafe #${item.id}`;
      item.primaryValue = this.formatLength(dist);
      item.detail = `ΔX: ${this.formatLength(dx)} | ΔY: ${this.formatLength(dy)} | ΔZ: ${this.formatLength(dz)}`;
    } else if (item.kind === 'angle') {
      const { deg } = item.data;
      item.labelEl.textContent = `${deg.toFixed(1)}°`;
      item.title = `Açı #${item.id}`;
      item.primaryValue = `${deg.toFixed(2)}°`;
      item.detail = `Bütünler: ${(180 - deg).toFixed(2)}°`;
    } else if (item.kind === 'area') {
      const { perimeter, area, isPolygon } = item.data;
      if (isPolygon) {
        item.labelEl.textContent = `Alan: ${this.formatArea(area)}`;
        item.title = `Alan #${item.id}`;
        item.primaryValue = this.formatArea(area);
        item.detail = `Çevre: ${this.formatLength(perimeter)} (${item.points.length} nokta)`;
      } else {
        item.labelEl.textContent = `Hat: ${this.formatLength(perimeter)}`;
        item.title = `Hat #${item.id}`;
        item.primaryValue = this.formatLength(perimeter);
        item.detail = `${item.points.length} nokta`;
      }
    } else if (item.kind === 'point') {
      const { x, y, z } = item.data;
      item.labelEl.textContent = `Y(Kot): ${this.formatLength(y)}`;
      item.title = `Nokta #${item.id}`;
      item.primaryValue = `Kot: ${this.formatLength(y)}`;
      item.detail = `X: ${this.formatLength(x)} | Y: ${this.formatLength(y)} | Z: ${this.formatLength(z)}`;
    }
  }

  refreshAllLabels() {
    for (const item of this.items) {
      this.updateItemLabel(item);
    }
  }

  getClipboardText() {
    if (this.items.length === 0) return '';
    return this.items
      .map((it) => `${it.title}: ${it.primaryValue} (${it.detail})`)
      .join('\n');
  }

  emitState() {
    if (!this.callbacks.onChange) return;
    this.callbacks.onChange({
      active: this.active,
      mode: this.mode,
      unit: this.unit,
      axisLock: this.axisLock,
      snapEnabled: this.snapEngine.enabled,
      snapRadius: this.snapEngine.radiusPx,
      snapFilters: { ...this.snapEngine.filters },
      showAxesBreakdown: this.showAxesBreakdown,
      draftCount: this.draftPoints.length,
      snapType: this.lastSnap?.snapType || null,
      snapLabel: this.lastSnap?.detailLabel || null,
      items: this.items.map((it) => ({
        id: it.id,
        kind: it.kind,
        title: it.title,
        primaryValue: it.primaryValue,
        detail: it.detail,
      })),
    });
  }

  update() {
    const dom = this.viewer.renderer.domElement;
    const width = dom.clientWidth || 1;
    const height = dom.clientHeight || 1;
    const cam = this.viewer.camera;

    // Tüm ölçüm noktalarını kamera uzaklığına göre dinamik ölçekle
    if (this.dynamicMarkers.size > 0) {
      const fovFactor = (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) * 0.5)) / height;
      for (const marker of this.dynamicMarkers) {
        const dist = Math.max(cam.position.distanceTo(marker.position), 1e-5);
        marker.scale.setScalar(4.2 * dist * fovFactor);
      }
    }

    if (this.lastReticlePos && !this.reticleEl.classList.contains('hidden')) {
      const p = projectToScreen(this.lastReticlePos, cam, width, height);
      if (p.z <= 1) {
        this.reticleEl.style.visibility = 'visible';
        this.reticleEl.style.transform = `translate(${p.x}px, ${p.y}px)`;
      } else {
        this.reticleEl.style.visibility = 'hidden';
      }
    }

    if (this.previewAnchor && this.previewLabel.style.display !== 'none') {
      const p = projectToScreen(this.previewAnchor, cam, width, height);
      if (p.z <= 1) {
        this.previewLabel.style.visibility = 'visible';
        this.previewLabel.style.transform = `translate(-50%, -140%) translate(${p.x}px, ${p.y}px)`;
      } else {
        this.previewLabel.style.visibility = 'hidden';
      }
    }

    for (const item of this.items) {
      const p = projectToScreen(item.anchor, cam, width, height);
      if (p.z <= 1 && p.x >= -60 && p.x <= width + 60 && p.y >= -40 && p.y <= height + 40) {
        item.labelEl.style.visibility = 'visible';
        item.labelEl.style.transform = `translate(-50%, -50%) translate(${p.x}px, ${p.y}px)`;
      } else {
        item.labelEl.style.visibility = 'hidden';
      }
    }
  }
}
