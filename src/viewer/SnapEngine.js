import * as THREE from 'three';

export const SNAP_TYPES = {
  vertex: {
    id: 'vertex',
    label: 'Köşe',
    fullLabel: 'Köşe / Uç Nokta',
    color: '#22c55e',
    hex: 0x22c55e,
  },
  midpoint: {
    id: 'midpoint',
    label: 'Orta',
    fullLabel: 'Kenar Orta Noktası',
    color: '#f59e0b',
    hex: 0xf59e0b,
  },
  center: {
    id: 'center',
    label: 'Merkez',
    fullLabel: 'Daire / Yüzey Merkezi',
    color: '#c084fc',
    hex: 0xc084fc,
  },
  edge: {
    id: 'edge',
    label: 'Kenar',
    fullLabel: 'En Yakın Kenar',
    color: '#38bdf8',
    hex: 0x38bdf8,
  },
  perpendicular: {
    id: 'perpendicular',
    label: 'Dik 90°',
    fullLabel: 'Dik İzdüşüm (90°)',
    color: '#fb7185',
    hex: 0xfb7185,
  },
  surface: {
    id: 'surface',
    label: 'Yüzey',
    fullLabel: 'Yüzey Üzerinde',
    color: '#f43f5e',
    hex: 0xf43f5e,
  },
};

export function getSnapIconSvg(type, size = 16) {
  const s = size;
  switch (type) {
    case 'vertex':
      // AutoCAD Endpoint / Köşe: Kare
      return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2.4">
        <rect x="4" y="4" width="16" height="16" rx="1"/>
        <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/>
      </svg>`;
    case 'midpoint':
      // AutoCAD Midpoint / Orta Nokta: Üçgen
      return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round">
        <polygon points="12,3 21,20 3,20"/>
        <circle cx="12" cy="15" r="1.8" fill="currentColor" stroke="none"/>
      </svg>`;
    case 'center':
      // AutoCAD Center / Merkez: Daire + Artı
      return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2.2">
        <circle cx="12" cy="12" r="8"/>
        <line x1="12" y1="6.5" x2="12" y2="17.5"/>
        <line x1="6.5" y1="12" x2="17.5" y2="12"/>
      </svg>`;
    case 'edge':
      // AutoCAD Nearest Edge / En Yakın Kenar: Kum Saati
      return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round">
        <polygon points="5,4 19,4 5,20 19,20"/>
      </svg>`;
    case 'perpendicular':
      // AutoCAD Perpendicular / Dik 90°
      return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square">
        <line x1="4" y1="19" x2="20" y2="19"/>
        <line x1="12" y1="4" x2="12" y2="19"/>
        <polyline points="12,12 18,12 18,19" stroke-width="2"/>
      </svg>`;
    case 'surface':
    default:
      // Serbest Yüzey: Çarpı
      return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
        <line x1="5" y1="5" x2="19" y2="19"/>
        <line x1="19" y1="5" x2="5" y2="19"/>
      </svg>`;
  }
}

const snapCacheMap = new WeakMap();
const MAX_FULL_CACHE_TRIS = 30000;

function projectToScreen(vec3, camera, width, height) {
  const v = vec3.clone().project(camera);
  return {
    x: (v.x * 0.5 + 0.5) * width,
    y: (-v.y * 0.5 + 0.5) * height,
    z: v.z,
  };
}

function closestPointOnSegment(p, a, b) {
  const ab = b.clone().sub(a);
  const lenSq = ab.lengthSq();
  if (lenSq < 1e-12) return a.clone();
  const t = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / lenSq, 0, 1);
  return a.clone().addScaledVector(ab, t);
}

// 3 noktadan geçen 3B çember merkezi
function circumcenter3D(p1, p2, p3) {
  const a = p2.clone().sub(p1);
  const b = p3.clone().sub(p1);
  const cross = new THREE.Vector3().crossVectors(a, b);
  const denom = 2 * cross.lengthSq();
  if (denom < 1e-12) return null;

  const aLenSq = a.lengthSq();
  const bLenSq = b.lengthSq();
  const term1 = new THREE.Vector3().crossVectors(cross, a).multiplyScalar(bLenSq);
  const term2 = new THREE.Vector3().crossVectors(b, cross).multiplyScalar(aLenSq);
  const offset = term1.add(term2).divideScalar(denom);
  const center = p1.clone().add(offset);
  const radius = offset.length();
  return { center, radius, normal: cross.normalize() };
}

function buildMeshSnapCache(geometry) {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr) return { fastFallback: true };

  const indexAttr = geometry.getIndex();
  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
  if (triCount === 0 || triCount > MAX_FULL_CACHE_TRIS) {
    return { fastFallback: true };
  }

  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const diag = geometry.boundingBox
    ? geometry.boundingBox.getSize(new THREE.Vector3()).length()
    : 1;
  const eps = Math.max(diag * 1e-5, 1e-6);
  const invEps = 1 / eps;

  // Konuma göre kaynaklı (welded) köşe tablosu
  const weldMap = new Map();
  const weldedVerts = []; // THREE.Vector3[]

  function getWeldedId(rawIdx) {
    const x = posAttr.getX(rawIdx);
    const y = posAttr.getY(rawIdx);
    const z = posAttr.getZ(rawIdx);
    const key = `${Math.round(x * invEps)},${Math.round(y * invEps)},${Math.round(z * invEps)}`;
    let id = weldMap.get(key);
    if (id === undefined) {
      id = weldedVerts.length;
      weldMap.set(key, id);
      weldedVerts.push(new THREE.Vector3(x, y, z));
    }
    return id;
  }

  const triVerts = new Int32Array(triCount * 3);
  const triNormals = new Array(triCount);
  const edgeToTris = new Map(); // "minId_maxId" -> [triIdx, ...]
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    const w0 = getWeldedId(i0);
    const w1 = getWeldedId(i1);
    const w2 = getWeldedId(i2);
    triVerts[t * 3] = w0;
    triVerts[t * 3 + 1] = w1;
    triVerts[t * 3 + 2] = w2;

    vA.copy(weldedVerts[w0]);
    vB.copy(weldedVerts[w1]);
    vC.copy(weldedVerts[w2]);
    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    const n = new THREE.Vector3().crossVectors(e1, e2);
    if (n.lengthSq() > 1e-16) n.normalize();
    triNormals[t] = n;

    const pairs = [
      [w0, w1],
      [w1, w2],
      [w2, w0],
    ];
    for (const [a, b] of pairs) {
      if (a === b) continue;
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      let list = edgeToTris.get(key);
      if (!list) {
        list = [];
        edgeToTris.set(key, list);
      }
      list.push(t);
    }
  }

  // Gerçek CAD kenarlarını ayıkla (sınır kenarı veya dihedral açı > 18°)
  const COS_SHARP = Math.cos(THREE.MathUtils.degToRad(18));
  const rawFeatureEdges = [];
  const adjMap = new Map(); // weldedId -> [{ to, edgeIdx }]

  for (const [key, tris] of edgeToTris.entries()) {
    let isFeature = tris.length === 1;
    if (!isFeature && tris.length >= 2) {
      const n0 = triNormals[tris[0]];
      for (let k = 1; k < tris.length; k++) {
        if (n0.dot(triNormals[tris[k]]) < COS_SHARP) {
          isFeature = true;
          break;
        }
      }
    }
    if (!isFeature) continue;

    const sep = key.indexOf('_');
    const a = Number(key.slice(0, sep));
    const b = Number(key.slice(sep + 1));
    const edgeIdx = rawFeatureEdges.length;
    rawFeatureEdges.push([a, b]);

    if (!adjMap.has(a)) adjMap.set(a, []);
    if (!adjMap.has(b)) adjMap.set(b, []);
    adjMap.get(a).push({ to: b, edgeIdx });
    adjMap.get(b).push({ to: a, edgeIdx });
  }

  // Doğrusal (collinear) kenar zincirlerini tek CAD kenarında birleştir + dairesel döngüleri tespit et
  const visitedEdge = new Uint8Array(rawFeatureEdges.length);
  const featureEdges = []; // { a: Vector3, b: Vector3, mid: Vector3 }
  const cornerVertIds = new Set();
  const circleCenters = []; // { center: Vector3, radius: number }

  // Derecesi != 2 olan veya keskin dönen köşeler gerçek CAD köşesidir
  const isCornerVertex = (vid) => {
    const nbrs = adjMap.get(vid);
    if (!nbrs || nbrs.length !== 2) return true;
    const p = weldedVerts[vid];
    const d1 = weldedVerts[nbrs[0].to].clone().sub(p).normalize();
    const d2 = weldedVerts[nbrs[1].to].clone().sub(p).normalize();
    // Düz devam etmiyorsa (cos > -0.996 -> ~5° sapma)
    return d1.dot(d2) > -0.996;
  };

  for (const vid of adjMap.keys()) {
    if (isCornerVertex(vid)) {
      cornerVertIds.add(vid);
    }
  }

  // 1) Düz zincirleri birleştir
  const traceStraightChain = (startV, firstStep) => {
    const chainVerts = [startV, firstStep.to];
    visitedEdge[firstStep.edgeIdx] = 1;
    let prev = startV;
    let curr = firstStep.to;
    const baseDir = weldedVerts[curr].clone().sub(weldedVerts[prev]).normalize();

    while (!cornerVertIds.has(curr)) {
      const nbrs = adjMap.get(curr);
      if (!nbrs || nbrs.length !== 2) break;
      const next = nbrs[0].to === prev ? nbrs[1] : nbrs[0];
      if (visitedEdge[next.edgeIdx]) break;
      const stepDir = weldedVerts[next.to].clone().sub(weldedVerts[curr]).normalize();
      if (baseDir.dot(stepDir) < 0.996) break;
      visitedEdge[next.edgeIdx] = 1;
      chainVerts.push(next.to);
      prev = curr;
      curr = next.to;
    }
    const a = weldedVerts[chainVerts[0]];
    const b = weldedVerts[chainVerts[chainVerts.length - 1]];
    featureEdges.push({
      a,
      b,
      mid: a.clone().add(b).multiplyScalar(0.5),
    });
  };

  for (const startV of cornerVertIds) {
    const nbrs = adjMap.get(startV) || [];
    for (const step of nbrs) {
      if (!visitedEdge[step.edgeIdx]) {
        traceStraightChain(startV, step);
      }
    }
  }

  // 2) Kalan ziyaret edilmemiş kapalı/eğrisel kenar döngüleri (delikler, silindirler, yaylar!)
  for (let ei = 0; ei < rawFeatureEdges.length; ei++) {
    if (visitedEdge[ei]) continue;
    const [sA, sB] = rawFeatureEdges[ei];
    const loopVerts = [sA, sB];
    visitedEdge[ei] = 1;

    let prev = sA;
    let curr = sB;
    for (let guard = 0; guard < 2000; guard++) {
      const nbrs = adjMap.get(curr);
      if (!nbrs || nbrs.length !== 2) break;
      const next = nbrs[0].to === prev ? nbrs[1] : nbrs[0];
      if (visitedEdge[next.edgeIdx]) break;
      visitedEdge[next.edgeIdx] = 1;
      if (next.to === sA) break;
      loopVerts.push(next.to);
      prev = curr;
      curr = next.to;
    }

    // Döngü kenarlarını da kenar listesine ekle
    for (let k = 0; k < loopVerts.length; k++) {
      const va = weldedVerts[loopVerts[k]];
      const vb = weldedVerts[loopVerts[(k + 1) % loopVerts.length]];
      featureEdges.push({ a: va, b: vb, mid: va.clone().add(vb).multiplyScalar(0.5) });
    }

    // Çember / yay merkezi tespiti (>= 6 nokta)
    if (loopVerts.length >= 6) {
      const i0 = 0;
      const i1 = Math.floor(loopVerts.length / 3);
      const i2 = Math.floor((loopVerts.length * 2) / 3);
      const fit = circumcenter3D(
        weldedVerts[loopVerts[i0]],
        weldedVerts[loopVerts[i1]],
        weldedVerts[loopVerts[i2]]
      );
      if (fit && fit.radius > eps * 10) {
        const tol = fit.radius * 0.03 + eps * 4;
        let allOnCircle = true;
        for (let k = 0; k < loopVerts.length; k++) {
          const p = weldedVerts[loopVerts[k]];
          const planeDist = Math.abs(p.clone().sub(fit.center).dot(fit.normal));
          const radDist = Math.abs(p.distanceTo(fit.center) - fit.radius);
          if (planeDist > tol || radDist > tol) {
            allOnCircle = false;
            break;
          }
        }
        if (allOnCircle) {
          circleCenters.push({ center: fit.center, radius: fit.radius, label: 'Daire / Delik Merkezi' });
        }
      }
    }
  }

  // Kapalı düzlemsel delik / slot / yay döngülerini tespit et (yuvarlak delikler, oval/slot cıvata delikleri, dikdörtgen açıklıklar)
  const visitedArc = new Uint8Array(rawFeatureEdges.length);
  const addCenterUnique = (center, radius, label) => {
    const dup = circleCenters.some((c) => c.center.distanceTo(center) < eps * 20);
    if (!dup) circleCenters.push({ center, radius, label });
  };

  for (let ei = 0; ei < rawFeatureEdges.length; ei++) {
    if (visitedArc[ei]) continue;
    const [a0, b0] = rawFeatureEdges[ei];
    const na = adjMap.get(a0);
    const nb = adjMap.get(b0);
    if (!na || !nb || na.length !== 2 || nb.length !== 2) continue;

    const pts = [a0, b0];
    visitedArc[ei] = 1;
    let prev = a0;
    let curr = b0;
    let closed = false;
    for (let guard = 0; guard < 512; guard++) {
      const nbrs = adjMap.get(curr);
      if (!nbrs || nbrs.length !== 2) break;
      const next = nbrs[0].to === prev ? nbrs[1] : nbrs[0];
      if (visitedArc[next.edgeIdx]) {
        if (next.to === a0) closed = true;
        break;
      }
      visitedArc[next.edgeIdx] = 1;
      if (next.to === a0) {
        closed = true;
        break;
      }
      pts.push(next.to);
      prev = curr;
      curr = next.to;
    }

    if (!closed || pts.length < 4) continue;

    const vecs = pts.map((vid) => weldedVerts[vid]);
    const loopBox = new THREE.Box3();
    vecs.forEach((v) => loopBox.expandByPoint(v));
    const loopSpan = loopBox.getSize(new THREE.Vector3()).length();
    if (loopSpan < eps * 20) continue;

    // 1. Tam çember mi?
    let matchedCircle = false;
    if (vecs.length >= 6) {
      const fit = circumcenter3D(
        vecs[0],
        vecs[Math.floor(vecs.length / 3)],
        vecs[Math.floor((vecs.length * 2) / 3)]
      );
      if (fit && fit.radius > eps * 10) {
        const tol = fit.radius * 0.03 + eps * 4;
        let ok = true;
        for (const p of vecs) {
          if (
            Math.abs(p.clone().sub(fit.center).dot(fit.normal)) > tol ||
            Math.abs(p.distanceTo(fit.center) - fit.radius) > tol
          ) {
            ok = false;
            break;
          }
        }
        if (ok) {
          addCenterUnique(fit.center, fit.radius, 'Daire / Delik Merkezi');
          matchedCircle = true;
        }
      }
    }

    if (!matchedCircle) {
      // 2. Düzlemsel kapalı delik / slot / açıklık merkezi (ör. oval cıvata deliği)
      // Newell normali ile düzlemsellik kontrolü
      const nSum = new THREE.Vector3();
      const v1 = new THREE.Vector3();
      const v2 = new THREE.Vector3();
      const cr = new THREE.Vector3();
      for (let i = 1; i < vecs.length - 1; i++) {
        v1.subVectors(vecs[i], vecs[0]);
        v2.subVectors(vecs[i + 1], vecs[0]);
        cr.crossVectors(v1, v2);
        nSum.add(cr);
      }
      if (nSum.lengthSq() > 1e-12) {
        nSum.normalize();
        const planeTol = loopSpan * 0.02 + eps * 5;
        const isPlanar = vecs.every(
          (p) => Math.abs(p.clone().sub(vecs[0]).dot(nSum)) <= planeTol
        );
        if (isPlanar) {
          const loopCenter = loopBox.getCenter(new THREE.Vector3());
          addCenterUnique(loopCenter, loopSpan * 0.5, 'Delik / Slot Merkezi');

          // 3. Slot uçlarındaki dairesel yay merkezlerini bul (>= 4 ardışık eşit-eğrilikli nokta)
          const n = vecs.length;
          const segLens = vecs.map((v, i) => v.distanceTo(vecs[(i + 1) % n]));
          const sortedLens = [...segLens].sort((a, b) => a - b);
          const medianLen = sortedLens[Math.floor(sortedLens.length * 0.5)];
          // Yay parçaları kısa segmentlerden oluşur; uzun düz kenarlardan ayır
          const isShortEdge = segLens.map((l) => l <= medianLen * 1.45);
          const visitedArcVert = new Uint8Array(n);
          for (let i = 0; i < n; i++) {
            if (!isShortEdge[i] || isShortEdge[(i - 1 + n) % n]) continue;
            // Kısa kenar zincirinin başlangıcı
            const arcPts = [vecs[i]];
            let k = i;
            for (let step = 0; step < n; step++) {
              if (!isShortEdge[k] || visitedArcVert[k]) break;
              visitedArcVert[k] = 1;
              k = (k + 1) % n;
              arcPts.push(vecs[k]);
            }
            if (arcPts.length >= 5) {
              const fit = circumcenter3D(
                arcPts[0],
                arcPts[Math.floor(arcPts.length / 2)],
                arcPts[arcPts.length - 1]
              );
              if (fit && fit.radius > eps * 10 && fit.radius < loopSpan) {
                const tol = fit.radius * 0.04 + eps * 4;
                const arcOk = arcPts.every(
                  (p) => Math.abs(p.distanceTo(fit.center) - fit.radius) <= tol
                );
                if (arcOk) {
                  addCenterUnique(fit.center, fit.radius, 'Yay Merkezi');
                }
              }
            }
          }
        }
      }
    }
  }

  // Köşe noktaları: gerçek köşeler + eğer yoksa tüm feature edge uçları
  const vertexSet = cornerVertIds.size > 0 ? cornerVertIds : new Set(adjMap.keys());
  const vertices = Array.from(vertexSet).map((id) => weldedVerts[id]);

  // Yüzey merkezleri için komşuluk grafiği (sadece eşdüzlemli üçgenler)
  const coplanarNeighbors = new Array(triCount);
  for (let t = 0; t < triCount; t++) coplanarNeighbors[t] = [];
  for (const tris of edgeToTris.values()) {
    if (tris.length === 2) {
      const [t0, t1] = tris;
      if (triNormals[t0].dot(triNormals[t1]) > 0.996) {
        coplanarNeighbors[t0].push(t1);
        coplanarNeighbors[t1].push(t0);
      }
    }
  }

  return {
    fastFallback: false,
    weldedVerts,
    triVerts,
    triNormals,
    coplanarNeighbors,
    vertices,
    featureEdges,
    circleCenters,
    faceCenterCache: new Map(), // triIndex -> Vector3 (local space)
  };
}

function getCoplanarFaceCenter(cache, startTriIdx) {
  if (cache.faceCenterCache.has(startTriIdx)) {
    return cache.faceCenterCache.get(startTriIdx);
  }
  const visited = new Set([startTriIdx]);
  const queue = [startTriIdx];
  const box = new THREE.Box3();

  while (queue.length > 0 && visited.size < 600) {
    const t = queue.pop();
    const base = t * 3;
    box.expandByPoint(cache.weldedVerts[cache.triVerts[base]]);
    box.expandByPoint(cache.weldedVerts[cache.triVerts[base + 1]]);
    box.expandByPoint(cache.weldedVerts[cache.triVerts[base + 2]]);

    for (const nb of cache.coplanarNeighbors[t]) {
      if (!visited.has(nb)) {
        visited.add(nb);
        queue.push(nb);
      }
    }
  }

  const center = box.isEmpty() ? null : box.getCenter(new THREE.Vector3());
  if (center) {
    for (const t of visited) {
      cache.faceCenterCache.set(t, center);
    }
  }
  return center;
}

export class SnapEngine {
  constructor() {
    this.enabled = true;
    this.radiusPx = 20;
    this.filters = {
      vertex: true,
      midpoint: true,
      center: true,
      edge: true,
      perpendicular: true,
      surface: true,
    };
  }

  getCache(geometry) {
    let cache = snapCacheMap.get(geometry);
    if (!cache) {
      cache = buildMeshSnapCache(geometry);
      snapCacheMap.set(geometry, cache);
    }
    return cache;
  }

  /**
   * Verilen raycast hit'i için en uygun OSNAP noktasını döndürür.
   * @param {THREE.Intersection} hit
   * @param {number} mouseX Viewport soluna göre X (px)
   * @param {number} mouseY Viewport üstüne göre Y (px)
   * @param {THREE.Camera} camera
   * @param {number} width Viewport genişliği
   * @param {number} height Viewport yüksekliği
   * @param {THREE.Vector3 | null} refPoint Bir önceki tıklanan nokta (Dik 90° snap için)
   */
  resolve(hit, mouseX, mouseY, camera, width, height, refPoint = null) {
    if (!hit) return null;

    if (!this.enabled) {
      return {
        point: hit.point.clone(),
        snapType: 'surface',
        detailLabel: SNAP_TYPES.surface.fullLabel,
        highlightEdge: null,
      };
    }

    const mesh = hit.object;
    const geom = mesh?.geometry;
    const matWorld = mesh?.matrixWorld;

    if (!geom || !matWorld) {
      return this.filters.surface
        ? {
            point: hit.point.clone(),
            snapType: 'surface',
            detailLabel: SNAP_TYPES.surface.fullLabel,
            highlightEdge: null,
          }
        : null;
    }

    const cache = this.getCache(geom);
    const maxR = this.radiusPx;
    const candidates = []; // { point, snapType, detailLabel, screenDist, priority, highlightEdge }

    const consider = (worldPt, snapType, detailLabel, priority, radiusScale = 1.0, highlightEdge = null) => {
      if (!this.filters[snapType]) return;
      const scr = projectToScreen(worldPt, camera, width, height);
      if (scr.z > 1) return;
      const d = Math.hypot(scr.x - mouseX, scr.y - mouseY);
      if (d <= maxR * radiusScale) {
        candidates.push({
          point: worldPt,
          snapType,
          detailLabel,
          screenDist: d,
          priority,
          highlightEdge,
        });
      }
    };

    if (cache.fastFallback) {
      // Çok büyük tek parça mesh için üçgen-tabanlı hızlı fallback
      const posAttr = geom.getAttribute('position');
      if (posAttr && hit.face) {
        const vA = new THREE.Vector3().fromBufferAttribute(posAttr, hit.face.a).applyMatrix4(matWorld);
        const vB = new THREE.Vector3().fromBufferAttribute(posAttr, hit.face.b).applyMatrix4(matWorld);
        const vC = new THREE.Vector3().fromBufferAttribute(posAttr, hit.face.c).applyMatrix4(matWorld);
        for (const v of [vA, vB, vC]) {
          consider(v, 'vertex', 'Köşe', 1, 1.0);
        }
        for (const [p1, p2] of [
          [vA, vB],
          [vB, vC],
          [vC, vA],
        ]) {
          const mid = p1.clone().add(p2).multiplyScalar(0.5);
          consider(mid, 'midpoint', 'Kenar Orta Noktası', 2, 0.9, [p1, p2]);
          const cp = closestPointOnSegment(hit.point, p1, p2);
          consider(cp, 'edge', 'En Yakın Kenar', 5, 0.8, [p1, p2]);
          if (refPoint) {
            const perp = closestPointOnSegment(refPoint, p1, p2);
            consider(perp, 'perpendicular', 'Dik İzdüşüm (90°)', 3, 1.0, [p1, p2]);
          }
        }
      }
    } else {
      // Tam CAD Feature-Edge OSNAP
      // 1. Köşe (Vertex)
      if (this.filters.vertex) {
        for (const lv of cache.vertices) {
          const wp = lv.clone().applyMatrix4(matWorld);
          consider(wp, 'vertex', 'Köşe', 1, 1.05);
        }
      }

      // 2. Daire / Delik / Slot / Yay Merkezleri
      if (this.filters.center) {
        for (const cc of cache.circleCenters) {
          const wc = cc.center.clone().applyMatrix4(matWorld);
          consider(wc, 'center', cc.label || 'Daire / Delik Merkezi', 2, 1.15);
        }
        // Tıklanan düz yüzeyin geometrik merkezi
        if (typeof hit.faceIndex === 'number' && hit.faceIndex >= 0 && hit.faceIndex < cache.triNormals.length) {
          const fcLocal = getCoplanarFaceCenter(cache, hit.faceIndex);
          if (fcLocal) {
            const fcWorld = fcLocal.clone().applyMatrix4(matWorld);
            consider(fcWorld, 'center', 'Yüzey Merkezi', 3, 1.0);
          }
        }
      }

      // 3. Gerçek CAD Kenarları: Orta Nokta + En Yakın Kenar + Dik (90°)
      if (this.filters.midpoint || this.filters.edge || (this.filters.perpendicular && refPoint)) {
        for (const edge of cache.featureEdges) {
          const wa = edge.a.clone().applyMatrix4(matWorld);
          const wb = edge.b.clone().applyMatrix4(matWorld);

          if (this.filters.midpoint) {
            const wmid = edge.mid.clone().applyMatrix4(matWorld);
            consider(wmid, 'midpoint', 'Kenar Orta Noktası', 2, 0.95, [wa, wb]);
          }

          if (this.filters.perpendicular && refPoint) {
            const ab = wb.clone().sub(wa);
            const lenSq = ab.lengthSq();
            if (lenSq > 1e-10) {
              const t = refPoint.clone().sub(wa).dot(ab) / lenSq;
              if (t >= 0.001 && t <= 0.999) {
                const foot = wa.clone().addScaledVector(ab, t);
                if (foot.distanceTo(refPoint) > 1e-5) {
                  consider(foot, 'perpendicular', 'Kenara Dik (90°)', 2.5, 1.0, [wa, wb]);
                }
              }
            }
          }

          if (this.filters.edge) {
            const cp = closestPointOnSegment(hit.point, wa, wb);
            consider(cp, 'edge', 'En Yakın Kenar', 5, 0.85, [wa, wb]);
          }
        }
      }

      // 4. Düzleme Dik (90°): refPoint'in tıklanan yüzeye dik izdüşümü
      if (
        this.filters.perpendicular &&
        refPoint &&
        typeof hit.faceIndex === 'number' &&
        hit.faceIndex >= 0 &&
        hit.faceIndex < cache.triNormals.length
      ) {
        const normalMat = new THREE.Matrix3().getNormalMatrix(matWorld);
        const wNormal = cache.triNormals[hit.faceIndex].clone().applyMatrix3(normalMat).normalize();
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(wNormal, hit.point);
        const foot = new THREE.Vector3();
        plane.projectPoint(refPoint, foot);
        if (foot.distanceTo(refPoint) > 1e-5) {
          consider(foot, 'perpendicular', 'Yüzeye Dik (90°)', 3, 1.0);
        }
      }
    }

    if (candidates.length > 0) {
      // Öncelik + ekran mesafesi skoru ile en keskin snap adayını seç
      candidates.sort((a, b) => {
        const scoreA = a.priority * 6 + a.screenDist;
        const scoreB = b.priority * 6 + b.screenDist;
        return scoreA - scoreB;
      });
      const best = candidates[0];
      return {
        point: best.point,
        snapType: best.snapType,
        detailLabel: best.detailLabel,
        highlightEdge: best.highlightEdge,
      };
    }

    if (this.filters.surface) {
      return {
        point: hit.point.clone(),
        snapType: 'surface',
        detailLabel: SNAP_TYPES.surface.fullLabel,
        highlightEdge: null,
      };
    }

    return null;
  }
}
