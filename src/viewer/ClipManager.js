import * as THREE from 'three';

const PLANE_COLORS = [
  0x3b82f6, // Mavi
  0x10b981, // Zümrüt
  0xf59e0b, // Kehribar
  0xf43f5e, // Gül
  0xa855f7, // Mor
  0x06b6d4, // Camgöbeği
];

const MAX_PLANES = 6;

function formatOffset(meters) {
  const abs = Math.abs(meters);
  const sign = meters > 1e-5 ? '+' : meters < -1e-5 ? '−' : '';
  if (abs >= 1) return `${sign}${abs.toFixed(2)} m`;
  return `${sign}${(abs * 1000).toFixed(0)} mm`;
}

// Kamera ışını (rayOrigin, rayDir) ile kesit normal doğrusu (lineOrigin, lineDir)
// arasındaki en yakın noktanın lineDir üzerindeki t parametresini hesaplar.
function closestParamOnLineFromRay(lineOrigin, lineDir, rayOrigin, rayDir) {
  const w0 = lineOrigin.clone().sub(rayOrigin);
  const a = lineDir.dot(lineDir);
  const b = lineDir.dot(rayDir);
  const c = rayDir.dot(rayDir);
  const d = lineDir.dot(w0);
  const e = rayDir.dot(w0);
  const denom = a * c - b * b;
  if (Math.abs(denom) < 1e-8) return null;
  return (b * e - c * d) / denom;
}

export class ClipManager {
  constructor(viewer, callbacks = {}) {
    this.viewer = viewer;
    this.callbacks = callbacks;

    this.planes = []; // { id, label, color, origin, normal, offset, enabled, plane, helperGroup, handleMeshes }
    this.nextId = 1;
    this.globalEnabled = true;
    this.showHelpers = true;

    this.rootGroup = new THREE.Group();
    this.rootGroup.name = '__clipHelpersRoot';
    this.viewer.scene.add(this.rootGroup);

    // 3B tutamaç (makas/ok) sürükleme durumu
    this.dragState = null; // { item, startOffset, startT }
    this.hoveredHandleId = null;
    this.raycaster = new THREE.Raycaster();
  }

  getActiveThreePlanes() {
    if (!this.globalEnabled || !this.viewer.currentModel) return [];
    const active = [];
    for (const item of this.planes) {
      if (item.enabled) active.push(item.plane);
    }
    return active;
  }

  isActive() {
    return this.getActiveThreePlanes().length > 0;
  }

  isPointVisible(point) {
    if (!this.globalEnabled || !this.viewer.currentModel) return true;
    for (const item of this.planes) {
      if (item.enabled && item.plane.distanceToPoint(point) < -1e-4) {
        return false;
      }
    }
    return true;
  }

  getModelSpan() {
    const b = this.viewer.modelBounds;
    if (!b || b.isEmpty()) return 10;
    const s = b.getSize(new THREE.Vector3());
    return Math.max(s.x, s.y, s.z, 0.1);
  }

  getModelCenter() {
    const b = this.viewer.modelBounds;
    if (!b || b.isEmpty()) return new THREE.Vector3();
    return b.getCenter(new THREE.Vector3());
  }

  createHelperVisual(colorHex, planeId) {
    const group = new THREE.Group();
    group.name = `__clipHelper_${planeId}`;

    // Yarı saydam kesit düzlemi + çerçeve (ince ve göz yormayan)
    const quadGeom = new THREE.PlaneGeometry(1, 1);
    const quadMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      opacity: 0.055,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(quadGeom, quadMat);
    quad.name = 'quad';
    group.add(quad);

    const borderGeom = new THREE.EdgesGeometry(quadGeom);
    const borderMat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.55,
    });
    const border = new THREE.LineSegments(borderGeom, borderMat);
    border.name = 'border';
    group.add(border);

    // 3B dinamik ölçekli zarif Tekla ok tutamacı (handleGroup)
    const handleGroup = new THREE.Group();
    handleGroup.name = 'handle';

    const handleMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      depthTest: false,
      transparent: true,
      opacity: 0.9,
    });

    // Orta tutamaç noktası
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 16), handleMat);
    knob.userData.clipHandleId = planeId;

    // İnce çift yönlü ok gövdesi + uç konileri (Z+ ve Z- yönünde)
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.85, 10), handleMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.userData.clipHandleId = planeId;

    const conePos = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.24, 14), handleMat);
    conePos.rotation.x = Math.PI / 2;
    conePos.position.z = 0.52;
    conePos.userData.clipHandleId = planeId;

    const coneNeg = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.24, 14), handleMat);
    coneNeg.rotation.x = -Math.PI / 2;
    coneNeg.position.z = -0.52;
    coneNeg.userData.clipHandleId = planeId;

    // Sadece ok tutamacının kendi etrafını kapsayan dar yakalama alanı (parça seçimini engellemez!)
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitZone = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), hitMat);
    hitZone.userData.clipHandleId = planeId;

    handleGroup.add(knob, shaft, conePos, coneNeg, hitZone);
    handleGroup.renderOrder = 998;
    group.add(handleGroup);

    return {
      group,
      quad,
      border,
      handleGroup,
      handleMat,
      handleMeshes: [knob, shaft, conePos, coneNeg, hitZone],
    };
  }

  addPlane({ label, origin, normal, offset = 0 }) {
    if (!this.viewer.currentModel) return null;
    if (this.planes.length >= MAX_PLANES) return null;

    const id = this.nextId++;
    const color = PLANE_COLORS[(id - 1) % PLANE_COLORS.length];
    const norm = normal.clone().normalize();
    const orig = origin.clone();
    const plane = new THREE.Plane();
    const visual = this.createHelperVisual(color, id);
    this.rootGroup.add(visual.group);

    const item = {
      id,
      label: label || `Kesit #${id}`,
      color,
      origin: orig,
      normal: norm,
      offset,
      enabled: true,
      plane,
      visual,
    };

    this.planes.push(item);
    this.syncItemGeometry(item);
    this.applyToScene();
    this.notify();
    return item;
  }

  addAxisPlane(axis) {
    if (!this.viewer.currentModel) return null;
    const center = this.getModelCenter();
    const normal = new THREE.Vector3(
      axis === 'x' ? -1 : 0,
      axis === 'y' ? -1 : 0,
      axis === 'z' ? -1 : 0
    );
    const labelMap = { x: 'X Ekseni Kesiti', y: 'Y Ekseni Kesiti', z: 'Z Ekseni Kesiti' };
    return this.addPlane({
      label: labelMap[axis] || `${axis.toUpperCase()} Kesiti`,
      origin: center,
      normal,
      offset: 0,
    });
  }

  addPlaneFromFaceHit(hit) {
    if (!hit || !hit.face) return null;
    const worldNormal = this.viewer.computeWorldFaceNormal(hit);
    // Tekla davranışı: tıklanan yüzeyden içeri doğru kes (kamera tarafını kesip at, arkayı tut)
    // yani tutulan taraf normali = -worldNormal
    const keptNormal = worldNormal.clone().negate();
    const span = this.getModelSpan();
    // Tıklanan yüzeyin kendisinin hemen açılması için mikro ofset
    const nudge = Math.min(span * 0.0015, 0.005);
    return this.addPlane({
      label: `Yüzey Kesiti #${this.nextId}`,
      origin: hit.point.clone(),
      normal: keptNormal,
      offset: nudge,
    });
  }

  createSectionBox(targetBox = null, labelPrefix = 'Kutu') {
    if (!this.viewer.currentModel) return false;
    const box = targetBox && !targetBox.isEmpty() ? targetBox.clone() : this.viewer.modelBounds.clone();
    if (box.isEmpty()) return false;

    this.clearAll(false);

    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const padX = Math.max(size.x * 0.08, 0.02);
    const padY = Math.max(size.y * 0.08, 0.02);
    const padZ = Math.max(size.z * 0.08, 0.02);

    const defs = [
      { label: `${labelPrefix} (+X)`, origin: new THREE.Vector3(box.max.x + padX, center.y, center.z), normal: new THREE.Vector3(-1, 0, 0) },
      { label: `${labelPrefix} (−X)`, origin: new THREE.Vector3(box.min.x - padX, center.y, center.z), normal: new THREE.Vector3(1, 0, 0) },
      { label: `${labelPrefix} (+Y)`, origin: new THREE.Vector3(center.x, box.max.y + padY, center.z), normal: new THREE.Vector3(0, -1, 0) },
      { label: `${labelPrefix} (−Y)`, origin: new THREE.Vector3(center.x, box.min.y - padY, center.z), normal: new THREE.Vector3(0, 1, 0) },
      { label: `${labelPrefix} (+Z)`, origin: new THREE.Vector3(center.x, center.y, box.max.z + padZ), normal: new THREE.Vector3(0, 0, -1) },
      { label: `${labelPrefix} (−Z)`, origin: new THREE.Vector3(center.x, center.y, box.min.z - padZ), normal: new THREE.Vector3(0, 0, 1) },
    ];

    for (const d of defs) {
      this.addPlane({ label: d.label, origin: d.origin, normal: d.normal, offset: 0 });
    }
    return true;
  }

  createSelectedPartSectionBox() {
    const partId = this.viewer.selectedPartId;
    if (!partId || !this.viewer.currentModel) return false;
    const meshes = this.viewer.currentModel.partsById.get(partId);
    if (!meshes || meshes.length === 0) return false;
    const box = new THREE.Box3();
    for (const m of meshes) box.expandByObject(m);
    if (box.isEmpty()) return false;
    return this.createSectionBox(box, 'Parça');
  }

  syncItemGeometry(item) {
    const pointOnPlane = item.origin.clone().addScaledVector(item.normal, item.offset);
    item.plane.setFromNormalAndCoplanarPoint(item.normal, pointOnPlane);

    const span = this.getModelSpan() * 1.15;
    const { group, quad, border, handleGroup } = item.visual;

    group.position.copy(pointOnPlane);
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), item.normal);
    group.quaternion.copy(quat);

    quad.scale.set(span, span, 1);
    border.scale.set(span, span, 1);

    group.visible = this.globalEnabled && this.showHelpers && item.enabled;
    this.updateSingleHandleScale(item);
  }

  // Kamera mesafesine göre ok tutamacını ekranda her zaman sabit ve zarif boyutta (~30 px) tutar
  updateSingleHandleScale(item) {
    if (!item || !item.visual.group.visible) return;
    const cam = this.viewer.camera;
    const hPx = Math.max(this.viewer.container.clientHeight || 600, 1);
    const targetPx = 42; // Okun ekrandaki toplam yüksekliği (~42 px)

    let worldHeightAtPoint;
    if (cam.isOrthographicCamera) {
      worldHeightAtPoint = (cam.top - cam.bottom) / Math.max(cam.zoom, 1e-4);
    } else {
      const dist = Math.max(cam.position.distanceTo(item.visual.group.position), 0.01);
      worldHeightAtPoint = 2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    }

    const scale = Math.max((worldHeightAtPoint * targetPx) / hPx, 0.002);
    item.visual.handleGroup.scale.setScalar(scale);
  }

  updateHandleScales() {
    if (!this.globalEnabled || !this.showHelpers || this.planes.length === 0) return;
    for (const item of this.planes) {
      if (item.enabled && item.visual.group.visible) {
        this.updateSingleHandleScale(item);
      }
    }
  }

  setPlaneOffset(id, offsetMeters) {
    const item = this.planes.find((p) => p.id === id);
    if (!item) return;
    item.offset = offsetMeters;
    this.syncItemGeometry(item);
    this.applyToScene();
    this.notify();
  }

  nudgePlane(id, deltaMeters) {
    const item = this.planes.find((p) => p.id === id);
    if (!item) return;
    this.setPlaneOffset(id, item.offset + deltaMeters);
  }

  flipPlane(id) {
    const item = this.planes.find((p) => p.id === id);
    if (!item) return;
    const currentPoint = item.origin.clone().addScaledVector(item.normal, item.offset);
    item.origin.copy(currentPoint);
    item.offset = 0;
    item.normal.negate();
    this.syncItemGeometry(item);
    this.applyToScene();
    this.notify();
  }

  togglePlaneEnabled(id) {
    const item = this.planes.find((p) => p.id === id);
    if (!item) return;
    item.enabled = !item.enabled;
    this.syncItemGeometry(item);
    this.applyToScene();
    this.notify();
  }

  alignCameraToPlane(id) {
    const item = this.planes.find((p) => p.id === id);
    if (!item) return;
    const centerPoint = item.origin.clone().addScaledVector(item.normal, item.offset);
    // Kesilen taraftan (tutulan tarafa bakacak şekilde) dik bak: kamera yönü = -item.normal
    const viewDir = item.normal.clone().negate();
    if (Math.abs(viewDir.y) > 0.996) {
      viewDir.x += 0.002;
      viewDir.normalize();
    }
    const dist = Math.max(this.viewer.camera.position.distanceTo(this.viewer.controls.target), this.getModelSpan() * 0.45);
    const nextPos = centerPoint.clone().addScaledVector(viewDir, dist);
    this.viewer.animateCameraTo(nextPos, centerPoint, 320);
    this.viewer.showPivotPulse(centerPoint);
  }

  removePlane(id) {
    const idx = this.planes.findIndex((p) => p.id === id);
    if (idx === -1) return;
    const [removed] = this.planes.splice(idx, 1);
    this.disposeHelper(removed.visual.group);
    this.rootGroup.remove(removed.visual.group);
    this.applyToScene();
    this.notify();
  }

  clearAll(shouldNotify = true) {
    for (const item of this.planes) {
      this.disposeHelper(item.visual.group);
      this.rootGroup.remove(item.visual.group);
    }
    this.planes = [];
    this.dragState = null;
    this.applyToScene();
    if (shouldNotify) this.notify();
  }

  setGlobalEnabled(enabled) {
    this.globalEnabled = Boolean(enabled);
    for (const item of this.planes) this.syncItemGeometry(item);
    this.applyToScene();
    this.notify();
  }

  setShowHelpers(show) {
    this.showHelpers = Boolean(show);
    for (const item of this.planes) this.syncItemGeometry(item);
    this.notify();
  }

  applyToScene() {
    const activePlanes = this.getActiveThreePlanes();
    const mats = this.viewer.getAllModelMaterials();
    for (const m of mats) {
      m.clippingPlanes = activePlanes;
      m.clipShadows = false;
      m.needsUpdate = true;
    }

    if (this.viewer.currentModel) {
      this.viewer.currentModel.group.traverse((obj) => {
        if (obj.userData.isEdgeOverlay && obj.material) {
          obj.material.clippingPlanes = activePlanes;
        }
      });
    }
  }

  // --- 3B Sürüklenebilir Makas/Ok Tutamacı Etkileşimi ---
  getHandleMeshes() {
    if (!this.globalEnabled || !this.showHelpers) return [];
    const list = [];
    for (const item of this.planes) {
      if (item.enabled && item.visual.group.visible) {
        list.push(...item.visual.handleMeshes);
      }
    }
    return list;
  }

  hitTestHandle(clientX, clientY) {
    const handles = this.getHandleMeshes();
    if (handles.length === 0) return null;
    const rect = this.viewer.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.viewer.camera);
    const hits = this.raycaster.intersectObjects(handles, false);
    if (hits.length === 0) return null;
    const id = hits[0].object.userData.clipHandleId;
    return this.planes.find((p) => p.id === id) || null;
  }

  handlePointerDown(event) {
    if (this.viewer.navTool || this.viewer.measure?.active) return false;
    const item = this.hitTestHandle(event.clientX, event.clientY);
    if (!item) return false;

    const rect = this.viewer.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.viewer.camera);
    const startT = closestParamOnLineFromRay(
      item.origin,
      item.normal,
      this.raycaster.ray.origin,
      this.raycaster.ray.direction
    );
    if (startT === null) return false;

    this.dragState = {
      item,
      startOffset: item.offset,
      startT,
      startX: event.clientX,
      startY: event.clientY,
      dragged: false,
    };
    this.viewer.controls.enabled = false;
    this.viewer.renderer.domElement.style.cursor = 'grabbing';
    return true;
  }

  handlePointerMove(event) {
    if (this.dragState) {
      const { item, startOffset, startT, startX, startY } = this.dragState;
      if (!this.dragState.dragged) {
        if (Math.hypot(event.clientX - startX, event.clientY - startY) < 4) {
          return true;
        }
        this.dragState.dragged = true;
      }
      const rect = this.viewer.renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.viewer.camera);
      const t = closestParamOnLineFromRay(
        item.origin,
        item.normal,
        this.raycaster.ray.origin,
        this.raycaster.ray.direction
      );
      if (t !== null) {
        item.offset = startOffset + (t - startT);
        this.syncItemGeometry(item);
        this.applyToScene();
        this.notify();
      }
      return true;
    }

    if (!this.viewer.navTool && !this.viewer.measure?.active) {
      const hitItem = this.hitTestHandle(event.clientX, event.clientY);
      const nextId = hitItem ? hitItem.id : null;
      if (nextId !== this.hoveredHandleId) {
        this.hoveredHandleId = nextId;
        for (const p of this.planes) {
          p.visual.handleMat.opacity = p.id === nextId ? 1.0 : 0.82;
        }
        this.viewer.renderer.domElement.style.cursor = nextId ? 'grab' : '';
      }
    }
    return false;
  }

  handlePointerUp() {
    if (!this.dragState) return false;
    const wasDragged = this.dragState.dragged;
    this.dragState = null;
    this.viewer.controls.enabled = true;
    this.viewer.renderer.domElement.style.cursor = this.hoveredHandleId ? 'grab' : '';
    // Sadece tıklandıysa (sürüklenmediyse) false dön ki alttaki parça seçilebilsin!
    return wasDragged;
  }

  disposeHelper(group) {
    group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        list.forEach((m) => m && m.dispose());
      }
    });
  }

  getState() {
    const span = this.getModelSpan();
    const halfSpan = Math.max(span * 0.65, 0.25);
    return {
      globalEnabled: this.globalEnabled,
      showHelpers: this.showHelpers,
      maxPlanes: MAX_PLANES,
      halfSpan,
      planes: this.planes.map((p) => ({
        id: p.id,
        label: p.label,
        colorHex: `#${p.color.toString(16).padStart(6, '0')}`,
        offset: p.offset,
        offsetText: formatOffset(p.offset),
        enabled: p.enabled,
      })),
    };
  }

  notify() {
    if (this.callbacks.onChange) {
      this.callbacks.onChange(this.getState());
    }
  }
}
