import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

let skpWorker = null;

function getSkpWorker() {
  if (!skpWorker) {
    skpWorker = new Worker(new URL('../workers/skpWorker.js', import.meta.url), {
      type: 'module',
    });
  }
  return skpWorker;
}

/**
 * Web Worker tabanlı yerel SketchUp (.skp) yükleyici (SketchUp 3–2025 MFC & VFF).
 * - Ana arayüzü dondurmadan arka planda instanced GLB üretir
 * - Three.js GLTFLoader ile yüksek performanslı sahneye aktarır
 */
export async function loadSkpModel(arrayBuffer, fileName, options = {}) {
  const onProgress = options.onProgress || (() => {});
  onProgress('SketchUp (.skp) motoru başlatılıyor...');

  const worker = getSkpWorker();
  const bufferCopy = arrayBuffer.slice(0);

  const workerResult = await new Promise((resolve, reject) => {
    const onMessage = (event) => {
      const msg = event.data;
      if (msg.type === 'progress') {
        onProgress(msg.text);
      } else if (msg.type === 'done') {
        cleanup();
        resolve(msg);
      } else if (msg.type === 'error') {
        cleanup();
        reject(new Error(msg.error || 'SketchUp (.skp) ayrıştırma hatası'));
      }
    };
    const onError = (err) => {
      cleanup();
      reject(new Error(`SketchUp Worker hatası: ${err.message || 'Bilinmeyen hata'}`));
    };
    function cleanup() {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
    }
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({ type: 'load', buffer: bufferCopy }, [bufferCopy]);
  });

  onProgress('3B sahne oluşturuluyor...');

  const loader = new GLTFLoader();
  const gltf = await new Promise((resolve, reject) => {
    loader.parse(workerResult.glbBuffer, '', resolve, reject);
  });

  const group = new THREE.Group();
  group.name = fileName;
  group.add(gltf.scene);

  const partsById = new Map();
  const partMeta = new Map();
  let meshIndex = 0;
  let totalTriangles = 0;

  // Parça ağacını (grup/bileşen adlarına göre) topla
  const groupBuckets = new Map();

  gltf.scene.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry) return;

    const geom = obj.geometry;
    const triCount = geom.index
      ? Math.floor(geom.index.count / 3)
      : Math.floor((geom.attributes.position?.count || 0) / 3);
    totalTriangles += triCount;

    // SketchUp yüzeyleri tek yönlü olabildiğinden çift yüzlü render sağla
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m) {
        m.side = THREE.DoubleSide;
      }
    }

    const rawName =
      (obj.name && obj.name.trim()) ||
      (obj.parent?.name && obj.parent.name.trim()) ||
      `Parça #${meshIndex + 1}`;

    // Çok sayıda (binlerce) parça varsa aynı ada sahip olanları bir partId altında grupla
    const bucketKey = rawName.replace(/_\d+$/, '').trim() || 'SketchUp Modeli';
    const partId = `skp-${bucketKey}`;

    obj.userData = {
      ...obj.userData,
      partId,
      partName: bucketKey,
      partType: 'SketchUp',
      sourceFormat: 'SKP',
      triangleCount: triCount,
    };

    if (!partsById.has(partId)) {
      partsById.set(partId, []);
      groupBuckets.set(partId, { name: bucketKey, count: 0, triangles: 0 });
    }
    partsById.get(partId).push(obj);
    const b = groupBuckets.get(partId);
    b.count += 1;
    b.triangles += triCount;
    meshIndex += 1;
  });

  if (meshIndex === 0) {
    throw new Error('SketchUp dosyası açıldı fakat görüntülenebilir 3B yüzey bulunamadı.');
  }

  const children = [];
  for (const [partId, info] of groupBuckets.entries()) {
    partMeta.set(partId, info);
    children.push({
      id: partId,
      name: info.count > 1 ? `${info.name} (${info.count})` : info.name,
      type: 'SKP',
      partIds: [partId],
      children: [],
    });
  }

  const tree = {
    id: 'skp-root',
    name: fileName,
    type: 'SKP',
    partIds: Array.from(partsById.keys()),
    children,
  };

  return {
    group,
    tree,
    partsById,
    stats: {
      format: 'SKP',
      meshCount: meshIndex,
      triangleCount: totalTriangles,
      defaultUpAxis: 'y',
    },
    getDetails: async (partId) => {
      const info = partMeta.get(partId);
      if (!info) return null;
      return {
        name: info.name,
        type: 'SketchUp Bileşeni',
        attributes: {
          'Mesh Sayısı': info.count.toLocaleString('tr-TR'),
          'Üçgen Sayısı': info.triangles.toLocaleString('tr-TR'),
          Format: 'SketchUp (.skp)',
        },
        propertySets: [],
      };
    },
    dispose: () => {},
  };
}
