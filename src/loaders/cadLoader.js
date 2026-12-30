import * as THREE from 'three';

const QUALITY_PRESETS = {
  low: {
    linearUnit: 'meter',
    linearDeflectionType: 'bounding_box_ratio',
    linearDeflection: 0.008,
    angularDeflection: 0.7,
  },
  medium: {
    linearUnit: 'meter',
    linearDeflectionType: 'bounding_box_ratio',
    linearDeflection: 0.0025,
    angularDeflection: 0.4,
  },
  high: {
    linearUnit: 'meter',
    linearDeflectionType: 'bounding_box_ratio',
    linearDeflection: 0.0008,
    angularDeflection: 0.2,
  },
};

let workerInstance = null;
let requestCounter = 0;
const pendingRequests = new Map();

function getWorker() {
  if (!workerInstance) {
    workerInstance = new Worker(new URL('./wasm/occt-worker.js', window.location.href));
    workerInstance.onmessage = (event) => {
      const { id, ok, root, meshes, error } = event.data;
      const pending = pendingRequests.get(id);
      if (!pending) return;
      pendingRequests.delete(id);
      if (ok) {
        pending.resolve({ root, meshes });
      } else {
        pending.reject(new Error(error || 'CAD ayrıştırma hatası'));
      }
    };
    workerInstance.onerror = (err) => {
      for (const [, pending] of pendingRequests) {
        pending.reject(new Error(`CAD motoru hatası: ${err.message || 'Bilinmeyen hata'}`));
      }
      pendingRequests.clear();
      workerInstance.terminate();
      workerInstance = null;
    };
  }
  return workerInstance;
}

function makeMaterial(rgb) {
  const color = rgb && rgb.length >= 3
    ? new THREE.Color(rgb[0], rgb[1], rgb[2])
    : new THREE.Color(0x94a3b8);
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.48,
    metalness: 0.18,
    side: THREE.DoubleSide,
  });
}

function colorKey(rgb) {
  if (!rgb || rgb.length < 3) return 'default';
  return `${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)}`;
}

function buildThreeMesh(meshData, meshIndex, formatLabel) {
  if (!meshData.position || meshData.position.length < 9) return null;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(meshData.position, 3));

  if (meshData.normal && meshData.normal.length === meshData.position.length) {
    geometry.setAttribute('normal', new THREE.BufferAttribute(meshData.normal, 3));
  }

  if (meshData.index && meshData.index.length >= 3) {
    geometry.setIndex(new THREE.BufferAttribute(meshData.index, 1));
  }

  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const defaultMat = makeMaterial(meshData.color);
  let material = defaultMat;

  const faces = Array.isArray(meshData.brep_faces) ? meshData.brep_faces : [];
  const hasFaceColors = faces.some((f) => f && Array.isArray(f.color) && f.color.length >= 3);
  const totalTriangles = meshData.index
    ? Math.floor(meshData.index.length / 3)
    : Math.floor(meshData.position.length / 9);

  if (hasFaceColors && totalTriangles > 0) {
    const materials = [defaultMat];
    const matMap = new Map([['default', 0]]);
    const faceRanges = faces
      .filter((f) => f && typeof f.first === 'number' && typeof f.last === 'number' && f.last >= f.first)
      .sort((a, b) => a.first - b.first);

    let cursor = 0;
    for (const face of faceRanges) {
      const startTri = Math.max(cursor, face.first);
      const endTri = Math.min(totalTriangles - 1, face.last);
      if (startTri > cursor) {
        geometry.addGroup(cursor * 3, (startTri - cursor) * 3, 0);
      }
      if (endTri >= startTri) {
        const key = colorKey(face.color);
        let matIdx = matMap.get(key);
        if (matIdx === undefined) {
          matIdx = materials.length;
          materials.push(makeMaterial(face.color));
          matMap.set(key, matIdx);
        }
        geometry.addGroup(startTri * 3, (endTri - startTri + 1) * 3, matIdx);
        cursor = endTri + 1;
      }
    }
    if (cursor < totalTriangles) {
      geometry.addGroup(cursor * 3, (totalTriangles - cursor) * 3, 0);
    }
    material = materials.length > 1 ? materials : defaultMat;
  }

  const partId = `cad-mesh-${meshIndex}`;
  const partName = (meshData.name || '').trim() || `Parça ${meshIndex + 1}`;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = partName;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData = {
    partId,
    partName,
    partType: formatLabel,
    sourceFormat: formatLabel,
    triangleCount: totalTriangles,
    faceCount: faces.length,
    meshIndex,
  };

  return mesh;
}

function buildTreeFromOcctRoot(root, meshMap, fileName, formatLabel) {
  let nodeCounter = 0;
  const usedIndices = new Set();

  function walk(occtNode) {
    const id = `cad-node-${nodeCounter++}`;
    const children = [];

    if (Array.isArray(occtNode.meshes)) {
      for (const mIdx of occtNode.meshes) {
        usedIndices.add(mIdx);
        const mesh = meshMap.get(mIdx);
        if (mesh) {
          children.push({
            id: mesh.userData.partId,
            name: mesh.userData.partName,
            type: formatLabel,
            partIds: [mesh.userData.partId],
            children: [],
          });
        }
      }
    }

    if (Array.isArray(occtNode.children)) {
      for (const child of occtNode.children) {
        const built = walk(child);
        if (built) children.push(built);
      }
    }

    if (children.length === 0) return null;

    // Tek bir mesh sarmalayan isimsiz grubu sadeleştir
    if (children.length === 1 && (!occtNode.name || occtNode.name.trim() === '')) {
      return children[0];
    }

    const partIds = [];
    for (const c of children) {
      partIds.push(...c.partIds);
    }

    return {
      id,
      name: (occtNode.name || '').trim() || 'Montaj',
      type: 'Grup',
      partIds,
      children,
    };
  }

  let rootTree = root ? walk(root) : null;

  // Root ağacında referans verilmeyen mesh varsa ekle
  const orphans = [];
  for (const [mIdx, mesh] of meshMap.entries()) {
    if (!usedIndices.has(mIdx)) {
      orphans.push({
        id: mesh.userData.partId,
        name: mesh.userData.partName,
        type: formatLabel,
        partIds: [mesh.userData.partId],
        children: [],
      });
    }
  }

  if (!rootTree) {
    rootTree = {
      id: 'cad-root',
      name: fileName,
      type: formatLabel,
      partIds: Array.from(meshMap.values()).map((m) => m.userData.partId),
      children: orphans,
    };
  } else {
    if (orphans.length > 0) {
      rootTree.children.push(...orphans);
      rootTree.partIds.push(...orphans.flatMap((o) => o.partIds));
    }
    if (rootTree.name === 'Montaj') {
      rootTree.name = fileName;
    }
  }

  return rootTree;
}

export async function loadCadModel(arrayBuffer, fileName, format, options = {}) {
  const qualityKey = options.quality || 'medium';
  const params = QUALITY_PRESETS[qualityKey] || QUALITY_PRESETS.medium;
  const formatLabel = format.toUpperCase();

  const onProgress = options.onProgress || (() => {});
  onProgress(`${formatLabel} dosyası OpenCASCADE ile ayrıştırılıyor...`);

  const worker = getWorker();
  const id = ++requestCounter;
  // Buffer'ı kopyala ki ana bellek yeniden yükleme için sağlam kalsın
  const bufferCopy = arrayBuffer.slice(0);

  const parsed = await new Promise((resolve, reject) => {
    pendingRequests.set(id, { resolve, reject });
    worker.postMessage({ id, format, buffer: bufferCopy, params }, [bufferCopy]);
  });

  onProgress(`${parsed.meshes.length} parça için 3B ağ oluşturuluyor...`);

  const group = new THREE.Group();
  group.name = fileName;
  const meshMap = new Map();
  const partsById = new Map();
  let totalTriangles = 0;

  for (let i = 0; i < parsed.meshes.length; i++) {
    const mesh = buildThreeMesh(parsed.meshes[i], i, formatLabel);
    if (!mesh) continue;
    group.add(mesh);
    meshMap.set(i, mesh);
    partsById.set(mesh.userData.partId, [mesh]);
    totalTriangles += mesh.userData.triangleCount;
  }

  if (meshMap.size === 0) {
    throw new Error(
      `${formatLabel} dosyası açıldı fakat görüntülenebilir 3B katı veya yüzey (B-Rep) bulunamadı. Dosya yalnızca 2B çizim/eğri içeriyor olabilir.`
    );
  }

  const tree = buildTreeFromOcctRoot(parsed.root, meshMap, fileName, formatLabel);

  return {
    group,
    tree,
    partsById,
    stats: {
      format: formatLabel,
      meshCount: meshMap.size,
      triangleCount: totalTriangles,
      defaultUpAxis: 'z',
    },
    getDetails: async (partId) => {
      const meshes = partsById.get(partId);
      if (!meshes || meshes.length === 0) return null;
      const m = meshes[0];
      return {
        name: m.userData.partName,
        type: `${formatLabel} Parçası`,
        attributes: {
          'Parça İndeksi': `#${m.userData.meshIndex + 1}`,
          'B-Rep Yüzey Sayısı': m.userData.faceCount || '—',
          'Üçgen Sayısı': m.userData.triangleCount.toLocaleString('tr-TR'),
        },
        propertySets: [],
      };
    },
    dispose: () => {},
  };
}
