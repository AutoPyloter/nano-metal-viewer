import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { MeasureManager } from './MeasureManager.js';

export class ViewerEngine {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x151a23);

    this.perspCamera = new THREE.PerspectiveCamera(45, 1, 0.01, 10000);
    this.perspCamera.position.set(6, 5, 6);
    this.orthoCamera = new THREE.OrthographicCamera(-5, 5, 5, -5, -1000, 1000);
    this.orthoCamera.position.set(6, 5, 6);
    this.camera = this.perspCamera;
    this.isOrtho = false;
    this.lastStandardView = null;

    // Tekla tarzı gezinme aracı: null | 'viewOnPlane' | 'setPivot'
    this.navTool = null;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    const isTouchDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouchDevice ? 1.5 : 2));
    this.renderer.localClippingEnabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 1.8;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    // Yumuşak kamera geçiş animasyonu (Merkeze Al / Sığdır)
    this.camAnim = null;

    this.setupLights();

    // Yardımcı objeler
    this.helpersGroup = new THREE.Group();
    this.helpersGroup.name = '__helpers';
    this.scene.add(this.helpersGroup);

    this.gridHelper = null;
    this.axesHelper = null;
    this.gridVisible = true;
    this.rebuildHelpers(10);

    // Model konteyneri
    this.modelPivot = new THREE.Group();
    this.modelPivot.name = '__modelPivot';
    this.scene.add(this.modelPivot);

    this.currentModel = null; // { group, partsById, stats, dispose, ... }
    this.modelBounds = new THREE.Box3();
    this.modelRadius = 5;
    this.renderMode = 'shaded';
    this.edgesBuilt = false;

    // Seçim durumu
    this.selectedPartId = null;
    this.selectedSavedMaterials = [];

    // Kesit (Clipping)
    this.clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
    this.clipState = {
      open: false,
      enabled: true,
      axis: 'x',
      percent: 50,
      flip: false,
      showHelper: true,
    };
    this.clipHelperMesh = this.createClipHelper();
    this.clipHelperMesh.visible = false;
    this.scene.add(this.clipHelperMesh);

    // Yüzeye Dik Bak (View on Plane) & Dönme Noktası (Set Pivot) 3B göstergeleri
    this.planePreviewGroup = this.createPlanePreviewHelper();
    this.planePreviewGroup.visible = false;
    this.scene.add(this.planePreviewGroup);

    this.pivotMarker = this.createPivotMarker();
    this.pivotMarker.visible = false;
    this.pivotMarkerTimer = null;
    this.scene.add(this.pivotMarker);

    // Gelişmiş 3B ölçüm yöneticisi
    const labelsLayer = callbacks.measureLabelsContainer || this.container;
    this.measure = new MeasureManager(this, labelsLayer, {
      onChange: (state) => {
        if (this.callbacks.onMeasureChange) {
          this.callbacks.onMeasureChange(state);
        }
      },
    });

    // Raycaster & pointer
    this.raycaster = new THREE.Raycaster();
    this.pointerDownPos = new THREE.Vector2();
    this.bindEvents();

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);

    this.animate = this.animate.bind(this);
    this.animFrame = requestAnimationFrame(this.animate);
  }

  setupLights() {
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x334155, 0.95);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 1.35);
    key.position.set(12, 22, 16);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xcbd5e1, 0.65);
    fill.position.set(-16, 10, -12);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0x93c5fd, 0.35);
    rim.position.set(0, -12, -16);
    this.scene.add(rim);
  }

  createClipHelper() {
    const geom = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      opacity: 0.16,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geom, mat);
    const borderGeom = new THREE.EdgesGeometry(geom);
    const borderMat = new THREE.LineBasicMaterial({ color: 0x60a5fa });
    mesh.add(new THREE.LineSegments(borderGeom, borderMat));
    return mesh;
  }

  createPlanePreviewHelper() {
    const group = new THREE.Group();
    group.name = '__planePreview';

    const discGeom = new THREE.CircleGeometry(1, 32);
    const discMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      opacity: 0.28,
      transparent: true,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    });
    const disc = new THREE.Mesh(discGeom, discMat);
    group.add(disc);

    const ringGeom = new THREE.RingGeometry(0.92, 1.0, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    });
    group.add(new THREE.Mesh(ringGeom, ringMat));

    // Normal oku (Z+ yönünde)
    const shaftGeom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 1.6),
    ]);
    const shaftMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, depthTest: false });
    group.add(new THREE.Line(shaftGeom, shaftMat));

    const tipGeom = new THREE.ConeGeometry(0.18, 0.45, 16);
    tipGeom.rotateX(Math.PI / 2);
    tipGeom.translate(0, 0, 1.75);
    const tipMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false });
    group.add(new THREE.Mesh(tipGeom, tipMat));

    group.renderOrder = 999;
    return group;
  }

  createPivotMarker() {
    const group = new THREE.Group();
    group.name = '__pivotMarker';
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      depthTest: false,
      transparent: true,
      opacity: 0.9,
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), mat);
    group.add(sphere);

    const ringGeom = new THREE.RingGeometry(0.55, 0.7, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const r1 = new THREE.Mesh(ringGeom, ringMat);
    const r2 = new THREE.Mesh(ringGeom, ringMat);
    r2.rotation.x = Math.PI / 2;
    const r3 = new THREE.Mesh(ringGeom, ringMat);
    r3.rotation.y = Math.PI / 2;
    group.add(r1, r2, r3);
    group.renderOrder = 999;
    return group;
  }

  setNavTool(tool) {
    const next = this.navTool === tool ? null : tool;
    this.navTool = next;
    if (!next) {
      this.planePreviewGroup.visible = false;
    }
    this.renderer.domElement.style.cursor = next ? 'crosshair' : '';
    if (this.callbacks.onNavToolChange) {
      this.callbacks.onNavToolChange(next);
    }
  }

  raycastModelAt(clientX, clientY) {
    if (!this.currentModel) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.getPickableMeshes(), false);
    const activeClip = this.isClippingActive();
    return hits.find((h) => !activeClip || this.clipPlane.distanceToPoint(h.point) >= -1e-4) || null;
  }

  computeWorldFaceNormal(hit) {
    if (!hit || !hit.face) return new THREE.Vector3(0, 1, 0);
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld);
    const n = hit.face.normal.clone().applyMatrix3(normalMatrix).normalize();
    // Çift yüzlü yüzeylerde her zaman kullanıcının baktığı tarafa çevir
    const toCam = this.camera.position.clone().sub(hit.point);
    if (toCam.lengthSq() > 1e-8 && n.dot(toCam) < 0) {
      n.negate();
    }
    return n;
  }

  updatePlanePreview(event) {
    if (this.navTool !== 'viewOnPlane' || !this.currentModel) {
      this.planePreviewGroup.visible = false;
      return;
    }
    const hit = this.raycastModelAt(event.clientX, event.clientY);
    if (!hit || !hit.face) {
      this.planePreviewGroup.visible = false;
      return;
    }
    const normal = this.computeWorldFaceNormal(hit);
    const dist = this.camera.position.distanceTo(hit.point);
    const scale = Math.max(dist * 0.045, this.modelRadius * 0.015, 0.02);

    this.planePreviewGroup.position.copy(hit.point);
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    this.planePreviewGroup.quaternion.copy(quat);
    this.planePreviewGroup.scale.setScalar(scale);
    this.planePreviewGroup.visible = true;
  }

  alignCameraToFace(hit) {
    if (!hit || !hit.face) return false;
    const normal = this.computeWorldFaceNormal(hit);

    // Tam dikey (Y eksenine paralel) yüzeylerde OrbitControls gimbal kilidini önle
    const viewDir = normal.clone();
    if (Math.abs(viewDir.y) > 0.996) {
      const horiz = this.camera.position.clone().sub(this.controls.target);
      horiz.y = 0;
      if (horiz.lengthSq() < 1e-6) horiz.set(0, 0, 1);
      horiz.normalize();
      viewDir.addScaledVector(horiz, 0.002).normalize();
    }

    const currentDist = this.camera.position.distanceTo(this.controls.target);
    const safeDist = THREE.MathUtils.clamp(
      currentDist,
      Math.max(this.modelRadius * 0.08, 0.05),
      Math.max(this.modelRadius * 6, 50)
    );

    const nextPos = hit.point.clone().addScaledVector(viewDir, safeDist);
    this.animateCameraTo(nextPos, hit.point, 320);
    this.showPivotPulse(hit.point);
    return true;
  }

  showPivotPulse(point) {
    const dist = this.camera.position.distanceTo(point);
    const scale = Math.max(dist * 0.022, this.modelRadius * 0.008, 0.01);
    this.pivotMarker.position.copy(point);
    this.pivotMarker.scale.setScalar(scale);
    this.pivotMarker.visible = true;
    if (this.pivotMarkerTimer) clearTimeout(this.pivotMarkerTimer);
    this.pivotMarkerTimer = setTimeout(() => {
      this.pivotMarker.visible = false;
      this.pivotMarkerTimer = null;
    }, 1100);
  }

  flipView180() {
    if (!this.currentModel) return;
    const offset = this.camera.position.clone().sub(this.controls.target);
    if (offset.lengthSq() < 1e-8) return;
    offset.negate();
    const nextPos = this.controls.target.clone().add(offset);
    this.animateCameraTo(nextPos, this.controls.target, 300);
  }

  setProjection(isOrtho) {
    const wantOrtho = Boolean(isOrtho);
    if (wantOrtho === this.isOrtho) return this.isOrtho;

    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const aspect = w / h;
    const target = this.controls.target.clone();

    if (wantOrtho) {
      const dist = Math.max(this.perspCamera.position.distanceTo(target), 0.001);
      const halfH = dist * Math.tan(THREE.MathUtils.degToRad(this.perspCamera.fov / 2));
      this.orthoCamera.left = -halfH * aspect;
      this.orthoCamera.right = halfH * aspect;
      this.orthoCamera.top = halfH;
      this.orthoCamera.bottom = -halfH;
      this.orthoCamera.near = -Math.max(this.modelRadius * 60, 1000);
      this.orthoCamera.far = Math.max(this.modelRadius * 120, 2000);
      this.orthoCamera.zoom = 1;
      this.orthoCamera.position.copy(this.perspCamera.position);
      this.orthoCamera.quaternion.copy(this.perspCamera.quaternion);
      this.orthoCamera.updateProjectionMatrix();

      this.camera = this.orthoCamera;
      this.controls.object = this.orthoCamera;
      this.isOrtho = true;
    } else {
      const effHalfH = (this.orthoCamera.top - this.orthoCamera.bottom) / (2 * Math.max(this.orthoCamera.zoom, 1e-4));
      const newDist = effHalfH / Math.tan(THREE.MathUtils.degToRad(this.perspCamera.fov / 2));
      const dir = this.orthoCamera.position.clone().sub(target);
      if (dir.lengthSq() < 1e-8) dir.set(1, 0.78, 1);
      dir.normalize();

      this.perspCamera.aspect = aspect;
      this.perspCamera.position.copy(target).addScaledVector(dir, newDist);
      this.perspCamera.updateProjectionMatrix();

      this.camera = this.perspCamera;
      this.controls.object = this.perspCamera;
      this.isOrtho = false;
    }

    this.controls.update();
    return this.isOrtho;
  }

  toggleProjection() {
    return this.setProjection(!this.isOrtho);
  }

  rebuildHelpers(extent) {
    while (this.helpersGroup.children.length > 0) {
      const child = this.helpersGroup.children[0];
      this.helpersGroup.remove(child);
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => m.dispose());
      }
    }

    const safeExtent = Math.max(extent, 0.05);
    const pow = Math.pow(10, Math.floor(Math.log10(safeExtent)));
    const gridSize = Math.ceil((safeExtent * 2.4) / pow) * pow;

    const isLight = document.documentElement.getAttribute('data-theme') === 'light';
    const c1 = isLight ? 0x64748b : 0x3b4861;
    const c2 = isLight ? 0xb4c0d0 : 0x222b3a;

    this.gridHelper = new THREE.GridHelper(gridSize, 20, c1, c2);
    this.gridHelper.position.y = -safeExtent * 0.001;
    this.axesHelper = new THREE.AxesHelper(safeExtent * 0.6);

    this.helpersGroup.add(this.gridHelper);
    this.helpersGroup.add(this.axesHelper);
    this.helpersGroup.visible = this.gridVisible;
  }

  setTheme(theme) {
    this.scene.background = new THREE.Color(theme === 'light' ? 0xdde5f0 : 0x151a23);
    this.rebuildHelpers(this.modelRadius);
  }

  bindEvents() {
    const dom = this.renderer.domElement;
    const activePointers = new Set();
    let multiTouchUsed = false;
    let touchAimTimer = null;
    let touchAimActive = false;
    const TOUCH_AIM_OFFSET_Y = 52;

    const clearTouchAim = () => {
      if (touchAimTimer) {
        clearTimeout(touchAimTimer);
        touchAimTimer = null;
      }
      if (touchAimActive) {
        touchAimActive = false;
        this.controls.enabled = true;
      }
    };

    dom.addEventListener('pointerdown', (e) => {
      this.camAnim = null; // Kullanıcı kamerayı hareket ettirirse animasyonu durdur
      activePointers.add(e.pointerId);
      if (activePointers.size > 1) {
        multiTouchUsed = true;
        clearTouchAim();
        return;
      }
      multiTouchUsed = false;
      this.pointerDownPos.set(e.clientX, e.clientY);

      // Dokunmatik ekranda ölçüm modundayken basılı tutup sürükleyerek OSNAP hedefleme
      if (e.pointerType === 'touch' && this.measure && this.measure.active) {
        const startX = e.clientX;
        const startY = e.clientY;
        touchAimTimer = setTimeout(() => {
          touchAimTimer = null;
          if (activePointers.size !== 1 || !this.measure?.active) return;
          touchAimActive = true;
          this.controls.enabled = false;
          this.measure.handlePointerMoveAt(startX, startY - TOUCH_AIM_OFFSET_Y);
        }, 220);
      }
    });

    dom.addEventListener('wheel', () => {
      this.camAnim = null;
    }, { passive: true });

    dom.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') {
        if (touchAimTimer) {
          const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
          if (moved > 8) {
            clearTimeout(touchAimTimer);
            touchAimTimer = null;
          }
        }
        if (touchAimActive && this.measure && this.measure.active) {
          this.measure.handlePointerMoveAt(e.clientX, e.clientY - TOUCH_AIM_OFFSET_Y);
        }
        return;
      }
      if (this.measure && this.measure.active) {
        this.measure.handlePointerMove(e);
      } else if (this.navTool === 'viewOnPlane') {
        this.updatePlanePreview(e);
      }
    });

    dom.addEventListener('pointercancel', (e) => {
      activePointers.delete(e.pointerId);
      clearTouchAim();
    });

    dom.addEventListener('pointerup', (e) => {
      activePointers.delete(e.pointerId);
      if (touchAimTimer) {
        clearTimeout(touchAimTimer);
        touchAimTimer = null;
      }

      if (touchAimActive) {
        touchAimActive = false;
        this.controls.enabled = true;
        if (this.measure && this.measure.active) {
          this.measure.handleClickAt(e.clientX, e.clientY - TOUCH_AIM_OFFSET_Y);
        }
        return;
      }

      if (multiTouchUsed) {
        if (activePointers.size === 0) multiTouchUsed = false;
        return;
      }

      if (e.button === 2 && this.measure && this.measure.active && this.measure.mode === 'area') {
        const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
        if (dist <= 5 && this.measure.draftPoints.length >= 2) {
          this.measure.finishDraftPolygon();
        }
        return;
      }
      if (e.pointerType !== 'touch' && e.button !== 0) return;
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      const tapSlop = e.pointerType === 'touch' ? 10 : 5;
      if (dist > tapSlop) return;
      this.handleCanvasClick(e);
    });
    dom.addEventListener('dblclick', (e) => {
      if (this.measure && this.measure.active) return;
      if (!this.currentModel) return;
      const rect = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const hits = this.raycaster.intersectObjects(this.getPickableMeshes(), false);
      const activeClip = this.isClippingActive();
      const validHit = hits.find((h) => !activeClip || this.clipPlane.distanceToPoint(h.point) >= -1e-4);
      if (validHit && validHit.object.userData.partId) {
        this.selectPart(validHit.object.userData.partId);
        this.focusPart(validHit.object.userData.partId);
      }
    });
  }

  getPickableMeshes() {
    if (!this.currentModel) return [];
    const meshes = [];
    this.currentModel.group.traverse((obj) => {
      if (obj.isMesh && obj.visible && !obj.userData.isEdgeOverlay) {
        meshes.push(obj);
      }
    });
    return meshes;
  }

  handleCanvasClick(event) {
    if (!this.currentModel) return;

    if (this.measure && this.measure.active) {
      this.measure.handleClick(event);
      return;
    }

    if (this.navTool === 'viewOnPlane') {
      const hit = this.raycastModelAt(event.clientX, event.clientY);
      if (hit && hit.face) {
        this.alignCameraToFace(hit);
        this.setNavTool(null);
      }
      return;
    }

    if (this.navTool === 'setPivot') {
      const hit = this.raycastModelAt(event.clientX, event.clientY);
      if (hit) {
        // Kamerayı sıçratmadan sadece döndürme eksenini (target) bu noktaya al
        const offset = this.camera.position.clone().sub(this.controls.target);
        const nextPos = hit.point.clone().add(offset);
        this.animateCameraTo(nextPos, hit.point, 220);
        this.showPivotPulse(hit.point);
        this.setNavTool(null);
      }
      return;
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );

    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.getPickableMeshes(), false);

    // Aktif kesit varsa kesit arkasındaki tıklamaları yoksay
    const activeClip = this.isClippingActive();
    const validHit = hits.find((h) => !activeClip || this.clipPlane.distanceToPoint(h.point) >= -1e-4);

    if (validHit && validHit.object.userData.partId) {
      this.selectPart(validHit.object.userData.partId);
    } else {
      this.clearSelection();
    }
  }

  setModel(modelData, upAxisSetting = 'auto') {
    this.clearModel();
    this.currentModel = modelData;
    this.edgesBuilt = false;

    const group = modelData.group;
    this.modelPivot.position.set(0, 0, 0);
    this.modelPivot.rotation.set(0, 0, 0);
    this.modelPivot.scale.set(1, 1, 1);

    // Orijinal eksen ayarı
    const effectiveUp = upAxisSetting === 'auto' ? (modelData.stats.defaultUpAxis || 'y') : upAxisSetting;
    if (effectiveUp === 'z') {
      group.rotation.x = -Math.PI / 2;
    } else {
      group.rotation.x = 0;
    }

    // Tüm materyallerin orijinal durumunu kaydet
    this.recordOriginalMaterials(group);

    this.modelPivot.add(group);
    this.modelPivot.updateMatrixWorld(true);

    // Modeli X/Z merkezine al ve tabanını Y=0 ızgarasına oturt
    const rawBox = new THREE.Box3().setFromObject(group);
    if (!rawBox.isEmpty()) {
      const center = rawBox.getCenter(new THREE.Vector3());
      group.position.set(-center.x, -rawBox.min.y, -center.z);
    }

    this.modelPivot.updateMatrixWorld(true);
    this.modelBounds = new THREE.Box3().setFromObject(this.modelPivot);

    const sphere = new THREE.Sphere();
    this.modelBounds.getBoundingSphere(sphere);
    this.modelRadius = Math.max(sphere.radius, 0.01);

    this.rebuildHelpers(this.modelRadius);
    this.applyRenderMode(this.renderMode);
    this.updateClipping();
    this.fitToObject(this.modelPivot);

    const size = this.modelBounds.getSize(new THREE.Vector3());
    return { size };
  }

  recordOriginalMaterials(root) {
    const visited = new Set();
    root.traverse((obj) => {
      if (!obj.isMesh || obj.userData.isEdgeOverlay) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || visited.has(m)) continue;
        visited.add(m);
        if (!m.userData._orig) {
          m.userData._orig = {
            opacity: m.opacity,
            transparent: m.transparent,
            depthWrite: m.depthWrite,
            wireframe: m.wireframe,
          };
        }
      }
    });
  }

  getAllModelMaterials() {
    const mats = new Set();
    if (!this.currentModel) return mats;
    this.currentModel.group.traverse((obj) => {
      if (!obj.isMesh || obj.userData.isEdgeOverlay) return;
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of list) {
        if (m) mats.add(m);
      }
    });
    return mats;
  }

  clearModel() {
    this.clearSelection();
    this.clearMeasurement();

    if (this.currentModel) {
      const { group, dispose } = this.currentModel;
      const disposedMats = new Set();
      group.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const list = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of list) {
            if (m && !disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
          }
        }
      });
      this.modelPivot.remove(group);
      if (typeof dispose === 'function') dispose();
      this.currentModel = null;
    }
    this.clipHelperMesh.visible = false;
  }

  fitToObject(targetObj = this.modelPivot) {
    const box = new THREE.Box3().setFromObject(targetObj);
    if (box.isEmpty()) return;

    const sphere = new THREE.Sphere();
    box.getBoundingSphere(sphere);
    const radius = Math.max(sphere.radius, 0.001);
    const center = sphere.center;

    const fovRad = THREE.MathUtils.degToRad(this.perspCamera.fov);
    const dist = (radius / Math.sin(fovRad / 2)) * 1.25;

    const dir = new THREE.Vector3(1, 0.78, 1).normalize();
    this.camera.position.copy(center).addScaledVector(dir, dist);
    this.controls.target.copy(center);

    this.perspCamera.near = Math.max(radius / 5000, 1e-4);
    this.perspCamera.far = Math.max(radius * 120, 1000);
    this.perspCamera.updateProjectionMatrix();

    if (this.isOrtho) {
      const w = this.container.clientWidth || 1;
      const h = this.container.clientHeight || 1;
      const aspect = w / h;
      const halfH = radius * 1.3;
      this.orthoCamera.left = -halfH * aspect;
      this.orthoCamera.right = halfH * aspect;
      this.orthoCamera.top = halfH;
      this.orthoCamera.bottom = -halfH;
      this.orthoCamera.near = -Math.max(radius * 60, 1000);
      this.orthoCamera.far = Math.max(radius * 120, 2000);
      this.orthoCamera.zoom = 1;
      this.orthoCamera.updateProjectionMatrix();
    }

    this.controls.maxDistance = radius * 30;
    this.controls.minDistance = radius * 0.02;
    this.controls.update();
  }

  setStandardView(view) {
    if (!this.currentModel) return;
    const box = new THREE.Box3().setFromObject(this.modelPivot);
    if (box.isEmpty()) return;

    const sphere = new THREE.Sphere();
    box.getBoundingSphere(sphere);
    const radius = Math.max(sphere.radius, 0.001);
    const center = sphere.center;
    const fovRad = THREE.MathUtils.degToRad(this.perspCamera.fov);
    const dist = (radius / Math.sin(fovRad / 2)) * 1.25;

    // Aynı standart bakışa ikinci kez tıklanırsa ters yöne (Arka/Alt/Sol) çevir
    const flipMap = { front: 'back', top: 'bottom', right: 'left' };
    let effective = view;
    if (this.lastStandardView === view && flipMap[view]) {
      effective = flipMap[view];
    }
    this.lastStandardView = effective;

    const dirs = {
      iso: new THREE.Vector3(1, 0.78, 1),
      front: new THREE.Vector3(0, 0.001, 1),
      back: new THREE.Vector3(0, 0.001, -1),
      top: new THREE.Vector3(0, 1, 0.001),
      bottom: new THREE.Vector3(0, -1, 0.001),
      right: new THREE.Vector3(1, 0.001, 0),
      left: new THREE.Vector3(-1, 0.001, 0),
    };
    const dir = (dirs[effective] || dirs.iso).clone().normalize();
    const nextPos = center.clone().addScaledVector(dir, dist);
    this.animateCameraTo(nextPos, center, 280);
    return effective;
  }

  ensureEdgesBuilt() {
    if (this.edgesBuilt || !this.currentModel) return;
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.55,
    });

    const meshes = [];
    this.currentModel.group.traverse((obj) => {
      if (obj.isMesh && !obj.userData.isEdgeOverlay) {
        meshes.push(obj);
      }
    });

    for (const mesh of meshes) {
      const edgesGeom = new THREE.EdgesGeometry(mesh.geometry, 25);
      const line = new THREE.LineSegments(edgesGeom, edgeMat);
      line.userData.isEdgeOverlay = true;
      line.visible = false;
      mesh.add(line);
    }

    this.edgesBuilt = true;
  }

  applyRenderMode(mode) {
    this.renderMode = mode;
    if (!this.currentModel) return;

    if (mode === 'edges') {
      this.ensureEdgesBuilt();
    }

    const mats = this.getAllModelMaterials();
    for (const m of mats) {
      const orig = m.userData._orig || {
        opacity: 1,
        transparent: false,
        depthWrite: true,
        wireframe: false,
      };
      if (mode === 'wireframe') {
        m.wireframe = true;
        m.opacity = orig.opacity;
        m.transparent = orig.transparent;
        m.depthWrite = orig.depthWrite;
      } else if (mode === 'xray') {
        m.wireframe = false;
        m.opacity = 0.28;
        m.transparent = true;
        m.depthWrite = false;
      } else {
        m.wireframe = false;
        m.opacity = orig.opacity;
        m.transparent = orig.transparent;
        m.depthWrite = orig.depthWrite;
      }
      m.needsUpdate = true;
    }

    this.currentModel.group.traverse((obj) => {
      if (obj.userData.isEdgeOverlay) {
        obj.visible = mode === 'edges';
      }
    });
  }

  setGridVisible(visible) {
    this.gridVisible = visible;
    this.helpersGroup.visible = visible;
  }

  // Seçim yönetimi
  selectPart(partId) {
    this.clearSelection(false);
    if (!this.currentModel || !partId) return;

    const meshes = this.currentModel.partsById.get(partId);
    if (!meshes || meshes.length === 0) return;

    this.selectedPartId = partId;
    this.selectedSavedMaterials = [];

    for (const mesh of meshes) {
      const orig = mesh.material;
      this.selectedSavedMaterials.push({ mesh, orig });

      const highlightMat = (m) => {
        const cloned = m.clone();
        cloned.userData._orig = m.userData._orig;
        if ('emissive' in cloned) {
          cloned.emissive = new THREE.Color(0x2563eb);
          cloned.emissiveIntensity = 0.45;
        }
        return cloned;
      };

      mesh.material = Array.isArray(orig) ? orig.map(highlightMat) : highlightMat(orig);
    }

    this.updateClipping();
    if (this.callbacks.onSelect) {
      this.callbacks.onSelect(partId);
    }
  }

  clearSelection(notify = true) {
    for (const item of this.selectedSavedMaterials) {
      const tempMat = item.mesh.material;
      item.mesh.material = item.orig;
      const list = Array.isArray(tempMat) ? tempMat : [tempMat];
      list.forEach((m) => m && m.dispose());
    }
    this.selectedSavedMaterials = [];
    const hadSelection = this.selectedPartId !== null;
    this.selectedPartId = null;

    if (notify && hadSelection && this.callbacks.onSelect) {
      this.callbacks.onSelect(null);
    }
  }

  setAutoRotate(enabled) {
    this.controls.autoRotate = Boolean(enabled);
  }

  isAutoRotate() {
    return this.controls.autoRotate;
  }

  animateCameraTo(targetPos, targetLookAt, durationMs = 340) {
    this.camAnim = {
      startTime: performance.now(),
      duration: durationMs,
      fromPos: this.camera.position.clone(),
      toPos: targetPos.clone(),
      fromTarget: this.controls.target.clone(),
      toTarget: targetLookAt.clone(),
    };
  }

  focusPart(partId = this.selectedPartId) {
    if (!this.currentModel || !partId) return false;
    const meshes = this.currentModel.partsById.get(partId);
    if (!meshes || meshes.length === 0) return false;

    const box = new THREE.Box3();
    for (const m of meshes) {
      box.expandByObject(m);
    }
    if (box.isEmpty()) return false;

    const sphere = new THREE.Sphere();
    box.getBoundingSphere(sphere);
    const radius = Math.max(sphere.radius, 0.004);
    const fovRad = THREE.MathUtils.degToRad(this.perspCamera.fov);
    const dist = (radius / Math.sin(fovRad / 2)) * 1.55;
    const dir = this.camera.position.clone().sub(this.controls.target);
    if (dir.lengthSq() < 1e-6) {
      dir.set(1, 0.78, 1);
    }
    dir.normalize();

    // Küçük parçaya yaklaşınca kırpılma olmasın diye near/minDistance güncelle
    this.perspCamera.near = Math.min(this.perspCamera.near, Math.max(radius / 1000, 1e-4));
    this.perspCamera.updateProjectionMatrix();
    if (this.isOrtho) {
      const w = this.container.clientWidth || 1;
      const h = this.container.clientHeight || 1;
      const aspect = w / h;
      const halfH = radius * 1.45;
      this.orthoCamera.left = -halfH * aspect;
      this.orthoCamera.right = halfH * aspect;
      this.orthoCamera.top = halfH;
      this.orthoCamera.bottom = -halfH;
      this.orthoCamera.zoom = 1;
      this.orthoCamera.updateProjectionMatrix();
    }
    this.controls.minDistance = Math.min(this.controls.minDistance, Math.max(radius * 0.02, 1e-4));

    const nextPos = sphere.center.clone().addScaledVector(dir, dist);
    this.animateCameraTo(nextPos, sphere.center, 340);
    return true;
  }

  setPartsVisibility(partIds, visible) {
    if (!this.currentModel) return;
    for (const id of partIds) {
      const meshes = this.currentModel.partsById.get(id);
      if (!meshes) continue;
      for (const m of meshes) {
        m.visible = visible;
      }
    }
  }

  isPartVisible(partId) {
    if (!this.currentModel) return true;
    const meshes = this.currentModel.partsById.get(partId);
    return meshes && meshes.length > 0 ? meshes[0].visible : true;
  }

  showAllParts() {
    if (!this.currentModel) return;
    for (const meshes of this.currentModel.partsById.values()) {
      for (const m of meshes) m.visible = true;
    }
  }

  isolatePart(partId) {
    if (!this.currentModel) return;
    for (const [id, meshes] of this.currentModel.partsById.entries()) {
      const show = id === partId;
      for (const m of meshes) m.visible = show;
    }
    this.focusPart(partId);
  }

  getPartBoundingSize(partId) {
    if (!this.currentModel || !partId) return null;
    const meshes = this.currentModel.partsById.get(partId);
    if (!meshes || meshes.length === 0) return null;
    const box = new THREE.Box3();
    for (const m of meshes) box.expandByObject(m);
    return box.isEmpty() ? null : box.getSize(new THREE.Vector3());
  }

  // Kesit Alma (Clipping)
  isClippingActive() {
    return this.clipState.open && this.clipState.enabled && !!this.currentModel;
  }

  setClippingState(patch) {
    Object.assign(this.clipState, patch);
    this.updateClipping();
  }

  updateClipping() {
    const active = this.isClippingActive();

    if (active && !this.modelBounds.isEmpty()) {
      const { axis, percent, flip, showHelper } = this.clipState;
      const minVal = this.modelBounds.min[axis];
      const maxVal = this.modelBounds.max[axis];
      const margin = (maxVal - minVal) * 0.02 + 1e-4;
      const pos = THREE.MathUtils.lerp(minVal - margin, maxVal + margin, percent / 100);

      const normal = new THREE.Vector3(
        axis === 'x' ? 1 : 0,
        axis === 'y' ? 1 : 0,
        axis === 'z' ? 1 : 0
      );
      if (!flip) normal.negate();

      // Plane equation: normal · p + constant >= 0 -> görünür
      const pointOnPlane = new THREE.Vector3();
      pointOnPlane[axis] = pos;
      this.clipPlane.setFromNormalAndCoplanarPoint(normal, pointOnPlane);

      const size = this.modelBounds.getSize(new THREE.Vector3());
      const center = this.modelBounds.getCenter(new THREE.Vector3());
      const planeSpan = Math.max(size.x, size.y, size.z) * 1.25;

      this.clipHelperMesh.scale.set(planeSpan, planeSpan, 1);
      this.clipHelperMesh.position.copy(center);
      this.clipHelperMesh.position[axis] = pos;
      this.clipHelperMesh.rotation.set(0, 0, 0);
      if (axis === 'x') this.clipHelperMesh.rotation.y = Math.PI / 2;
      if (axis === 'y') this.clipHelperMesh.rotation.x = Math.PI / 2;
      this.clipHelperMesh.visible = showHelper;
    } else {
      this.clipHelperMesh.visible = false;
    }

    const planes = active ? [this.clipPlane] : [];
    const mats = this.getAllModelMaterials();
    for (const m of mats) {
      m.clippingPlanes = planes;
      m.clipShadows = false;
      m.needsUpdate = true;
    }

    // Kenar çizgilerine de kesit düzlemi uygula
    if (this.currentModel) {
      this.currentModel.group.traverse((obj) => {
        if (obj.userData.isEdgeOverlay && obj.material) {
          obj.material.clippingPlanes = planes;
        }
      });
    }
  }

  // Ölçüm aracı kısayolları
  setMeasureMode(active) {
    if (this.measure) this.measure.setActive(active);
  }

  clearMeasurement() {
    if (this.measure) this.measure.clearAll();
  }

  // Blender için temiz .GLB dışa aktarma
  async exportGLB() {
    if (!this.currentModel) {
      throw new Error('Dışa aktarılacak yüklü model yok.');
    }

    const prevSelection = this.selectedPartId;
    const prevMode = this.renderMode;
    this.clearSelection(false);
    this.applyRenderMode('shaded');

    // Sadece görünür mesh'leri (kenar çizgisi olmadan) temiz bir gruba kopyala
    const exportRoot = new THREE.Group();
    exportRoot.name = this.currentModel.group.name || 'Model';
    this.modelPivot.updateMatrixWorld(true);

    this.currentModel.group.traverse((obj) => {
      if (!obj.isMesh || obj.userData.isEdgeOverlay || !obj.visible) return;
      const cloned = new THREE.Mesh(obj.geometry, obj.material);
      cloned.name = obj.name;
      obj.updateMatrixWorld(true);
      cloned.applyMatrix4(obj.matrixWorld);
      exportRoot.add(cloned);
    });

    const exporter = new GLTFExporter();
    try {
      const glbBuffer = await exporter.parseAsync(exportRoot, { binary: true });
      return new Blob([glbBuffer], { type: 'model/gltf-binary' });
    } finally {
      this.applyRenderMode(prevMode);
      if (prevSelection) this.selectPart(prevSelection);
    }
  }

  resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const aspect = w / h;
    this.perspCamera.aspect = aspect;
    this.perspCamera.updateProjectionMatrix();

    const halfH = (this.orthoCamera.top - this.orthoCamera.bottom) / 2 || 5;
    this.orthoCamera.left = -halfH * aspect;
    this.orthoCamera.right = halfH * aspect;
    this.orthoCamera.top = halfH;
    this.orthoCamera.bottom = -halfH;
    this.orthoCamera.updateProjectionMatrix();

    this.renderer.setSize(w, h, false);
  }

  animate() {
    this.animFrame = requestAnimationFrame(this.animate);
    if (this.camAnim) {
      const elapsed = performance.now() - this.camAnim.startTime;
      const rawT = Math.min(elapsed / this.camAnim.duration, 1);
      const t = 1 - Math.pow(1 - rawT, 3); // Ease-out cubic
      this.camera.position.lerpVectors(this.camAnim.fromPos, this.camAnim.toPos, t);
      this.controls.target.lerpVectors(this.camAnim.fromTarget, this.camAnim.toTarget, t);
      if (rawT >= 1) {
        this.camAnim = null;
      }
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    if (this.measure) {
      this.measure.update();
    }
  }

  dispose() {
    cancelAnimationFrame(this.animFrame);
    this.resizeObserver.disconnect();
    this.clearModel();
    this.renderer.dispose();
  }
}
