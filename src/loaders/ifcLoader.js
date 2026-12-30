import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { IfcAPI, IFCRELDEFINESBYPROPERTIES, LogLevel } from 'web-ifc';

let ifcApiInstance = null;
let activeModelId = null;

async function getIfcApi() {
  if (!ifcApiInstance) {
    const api = new IfcAPI();
    api.SetWasmPath(new URL('./wasm/', window.location.href).href, true);
    await api.Init(undefined, true);
    try {
      api.SetLogLevel(LogLevel.LOG_LEVEL_OFF);
    } catch {
      // Log seviyesi desteklenmezse devam et
    }
    ifcApiInstance = api;
  }
  return ifcApiInstance;
}

function closeActiveIfcModel() {
  if (ifcApiInstance && activeModelId !== null) {
    try {
      if (ifcApiInstance.IsModelOpen(activeModelId)) {
        ifcApiInstance.CloseModel(activeModelId);
      }
    } catch {
      // Sessizce geç
    }
    activeModelId = null;
  }
}

function decodeIfcString(api, val) {
  if (val === null || val === undefined) return '';
  const raw = typeof val === 'object' && 'value' in val ? val.value : val;
  if (raw === null || raw === undefined) return '';
  const str = String(raw);
  try {
    return api.DecodeText ? api.DecodeText(str) : str;
  } catch {
    return str;
  }
}

function formatIfcType(rawType) {
  if (!rawType) return 'IfcElement';
  const s = String(rawType);
  if (s.startsWith('IFC')) {
    return 'Ifc' + s.slice(3).toLowerCase().replace(/^./, (c) => c.toUpperCase());
  }
  return s;
}

function buildMaterialCache() {
  const cache = new Map();
  return function getMaterial(color) {
    const r = color ? color.x : 0.78;
    const g = color ? color.y : 0.8;
    const b = color ? color.z : 0.84;
    const a = color ? color.w : 1.0;
    const key = `${Math.round(r * 255)}_${Math.round(g * 255)}_${Math.round(b * 255)}_${Math.round(a * 100)}`;
    if (cache.has(key)) return cache.get(key);

    const isTransparent = a < 0.98;
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(r, g, b),
      opacity: Math.max(0.12, Math.min(1, a)),
      transparent: isTransparent,
      roughness: isTransparent ? 0.15 : 0.65,
      metalness: isTransparent ? 0.05 : 0.08,
      side: THREE.DoubleSide,
      depthWrite: !isTransparent,
    });
    cache.set(key, mat);
    return mat;
  };
}

export async function loadIfcModel(arrayBuffer, fileName, options = {}) {
  const onProgress = options.onProgress || (() => {});
  onProgress('IFC motoru başlatılıyor...');

  const api = await getIfcApi();
  closeActiveIfcModel();

  onProgress('IFC dosyası ayrıştırılıyor...');
  const bytes = new Uint8Array(arrayBuffer);
  const modelID = api.OpenModel(bytes, {
    COORDINATE_TO_ORIGIN: true,
    CIRCLE_SEGMENTS: 24,
  });

  if (modelID < 0) {
    throw new Error('IFC dosyası açılamadı. Dosya bozuk veya geçersiz IFC şemasına sahip olabilir.');
  }
  activeModelId = modelID;

  let schemaName = 'IFC';
  try {
    schemaName = api.GetModelSchema(modelID) || 'IFC';
  } catch {
    schemaName = 'IFC';
  }

  onProgress('IFC 3B geometrisi oluşturuluyor...');

  const group = new THREE.Group();
  group.name = fileName;
  const partsById = new Map();
  const elementMeta = new Map();
  const getMaterial = buildMaterialCache();
  let totalTriangles = 0;
  let meshCount = 0;

  api.StreamAllMeshes(modelID, (flatMesh) => {
    const expressID = flatMesh.expressID;
    const partId = `ifc-${expressID}`;

    let meta = elementMeta.get(expressID);
    if (!meta) {
      let typeName = 'IfcElement';
      let elemName = '';
      try {
        const typeCode = api.GetLineType(modelID, expressID);
        typeName = formatIfcType(api.GetNameFromTypeCode(typeCode));
        const line = api.GetLine(modelID, expressID, false);
        elemName = decodeIfcString(api, line?.Name) || decodeIfcString(api, line?.LongName);
      } catch {
        // Metadata okunamazsa varsayılanı kullan
      }
      meta = {
        expressID,
        typeName,
        name: elemName || `${typeName} #${expressID}`,
      };
      elementMeta.set(expressID, meta);
    }

    const geometries = flatMesh.geometries;
    const count = geometries.size();
    const byColor = new Map();

    for (let i = 0; i < count; i++) {
      const placed = geometries.get(i);
      const geomData = api.GetGeometry(modelID, placed.geometryExpressID);

      try {
        const vSize = geomData.GetVertexDataSize();
        const iSize = geomData.GetIndexDataSize();
        if (vSize < 18 || iSize < 3) continue;

        const vView = api.GetVertexArray(geomData.GetVertexData(), vSize);
        const iView = api.GetIndexArray(geomData.GetIndexData(), iSize);

        const vertexCount = Math.floor(vView.length / 6);
        const positions = new Float32Array(vertexCount * 3);
        const normals = new Float32Array(vertexCount * 3);

        for (let v = 0; v < vertexCount; v++) {
          const src = v * 6;
          const dst = v * 3;
          positions[dst] = vView[src];
          positions[dst + 1] = vView[src + 1];
          positions[dst + 2] = vView[src + 2];
          normals[dst] = vView[src + 3];
          normals[dst + 1] = vView[src + 4];
          normals[dst + 2] = vView[src + 5];
        }

        // WASM belleğinden bağımsız kopya al
        const indices = new Uint32Array(iView);

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
        geometry.setIndex(new THREE.BufferAttribute(indices, 1));

        const matrix = new THREE.Matrix4().fromArray(placed.flatTransformation);
        geometry.applyMatrix4(matrix);

        const mat = getMaterial(placed.color);
        if (!byColor.has(mat)) {
          byColor.set(mat, { geoms: [], tris: 0 });
        }
        const bucket = byColor.get(mat);
        bucket.geoms.push(geometry);
        bucket.tris += Math.floor(indices.length / 3);
      } finally {
        if (typeof geomData.delete === 'function') geomData.delete();
      }
    }

    for (const [mat, bucket] of byColor.entries()) {
      let finalGeom = bucket.geoms[0];
      if (bucket.geoms.length > 1) {
        const merged = mergeGeometries(bucket.geoms, false);
        if (merged) {
          bucket.geoms.forEach((g) => g.dispose());
          finalGeom = merged;
        }
      }
      finalGeom.computeBoundingBox();
      finalGeom.computeBoundingSphere();

      totalTriangles += bucket.tris;
      meshCount += 1;

      const mesh = new THREE.Mesh(finalGeom, mat);
      mesh.name = meta.name;
      mesh.userData = {
        partId,
        partName: meta.name,
        partType: meta.typeName,
        expressID,
        sourceFormat: schemaName,
        triangleCount: bucket.tris,
      };

      group.add(mesh);
      if (!partsById.has(partId)) {
        partsById.set(partId, []);
      }
      partsById.get(partId).push(mesh);
    }

    if (typeof flatMesh.delete === 'function') flatMesh.delete();
  });

  if (meshCount === 0) {
    throw new Error('IFC dosyası açıldı fakat 3B geometri içeren bir eleman bulunamadı.');
  }

  onProgress('BIM yapı ağacı oluşturuluyor...');

  const seenPartIds = new Set();

  function convertSpatialNode(node) {
    if (!node) return null;
    const expressID = node.expressID;
    const partId = `ifc-${expressID}`;
    const hasMesh = partsById.has(partId);

    const children = [];
    if (Array.isArray(node.children)) {
      for (const ch of node.children) {
        const built = convertSpatialNode(ch);
        if (built) children.push(built);
      }
    }

    if (!hasMesh && children.length === 0) return null;

    let name = '';
    const typeName = formatIfcType(node.type);
    if (elementMeta.has(expressID)) {
      name = elementMeta.get(expressID).name;
    } else {
      try {
        const line = api.GetLine(modelID, expressID, false);
        name = decodeIfcString(api, line?.Name) || decodeIfcString(api, line?.LongName);
      } catch {
        // yoksay
      }
    }
    if (!name) name = `${typeName} #${expressID}`;

    const partIds = [];
    if (hasMesh) {
      partIds.push(partId);
      seenPartIds.add(partId);
    }
    for (const ch of children) {
      partIds.push(...ch.partIds);
    }

    return {
      id: hasMesh ? partId : `ifc-spatial-${expressID}`,
      name,
      type: typeName,
      partIds: Array.from(new Set(partIds)),
      children,
    };
  }

  let tree = null;
  try {
    const spatial = await api.properties.getSpatialStructure(modelID, false);
    tree = convertSpatialNode(spatial);
  } catch {
    tree = null;
  }

  // Yapı ağacında yer almayan geometrik elemanları ekle
  const missingChildren = [];
  for (const [partId, meshes] of partsById.entries()) {
    if (!seenPartIds.has(partId)) {
      const m = meshes[0];
      missingChildren.push({
        id: partId,
        name: m.userData.partName,
        type: m.userData.partType,
        partIds: [partId],
        children: [],
      });
    }
  }

  if (!tree) {
    tree = {
      id: 'ifc-root',
      name: fileName,
      type: schemaName,
      partIds: Array.from(partsById.keys()),
      children: missingChildren,
    };
  } else if (missingChildren.length > 0) {
    tree.children.push({
      id: 'ifc-other-elements',
      name: 'Diğer Elemanlar',
      type: 'Grup',
      partIds: missingChildren.map((c) => c.id),
      children: missingChildren,
    });
    tree.partIds = Array.from(new Set([...tree.partIds, ...missingChildren.map((c) => c.id)]));
  }

  // Eleman -> Pset ilişki indeksini (hafif, tek geçişli) hazırla
  const psetIdsByElement = new Map();
  try {
    const relIds = api.GetLineIDsWithType(modelID, IFCRELDEFINESBYPROPERTIES);
    const relCount = relIds.size();
    for (let i = 0; i < relCount; i++) {
      const rel = api.GetLine(modelID, relIds.get(i), false);
      const psetRef = rel?.RelatingPropertyDefinition?.value;
      const related = rel?.RelatedObjects;
      if (!psetRef || !Array.isArray(related)) continue;
      for (const ref of related) {
        const eid = ref?.value;
        if (!eid) continue;
        if (!psetIdsByElement.has(eid)) psetIdsByElement.set(eid, []);
        psetIdsByElement.get(eid).push(psetRef);
      }
    }
  } catch {
    // yoksay
  }

  async function getDetails(partId) {
    const meshes = partsById.get(partId);
    if (!meshes || meshes.length === 0) return null;
    const first = meshes[0];
    const expressID = first.userData.expressID;
    const totalElemTris = meshes.reduce((acc, m) => acc + (m.userData.triangleCount || 0), 0);

    const attributes = {
      ExpressID: `#${expressID}`,
      'IFC Sınıfı': first.userData.partType,
      Şema: schemaName,
      'Üçgen Sayısı': totalElemTris.toLocaleString('tr-TR'),
    };
    const propertySets = [];

    if (activeModelId === modelID && api.IsModelOpen(modelID)) {
      try {
        const line = api.GetLine(modelID, expressID, false);
        if (line) {
          if (line.GlobalId?.value) attributes.GlobalId = decodeIfcString(api, line.GlobalId);
          if (line.ObjectType?.value) attributes['Nesne Tipi'] = decodeIfcString(api, line.ObjectType);
          if (line.Tag?.value) attributes.Etiket = decodeIfcString(api, line.Tag);
          if (line.Description?.value) attributes.Açıklama = decodeIfcString(api, line.Description);
        }
      } catch {
        // yoksay
      }

      try {
        const psetRefs = psetIdsByElement.get(expressID) || [];
        for (const psetId of psetRefs) {
          const pset = api.GetLine(modelID, psetId, true);
          if (!pset) continue;
          const psetName = decodeIfcString(api, pset.Name) || 'Özellik Seti';
          const props = [];
          const rawList = pset.HasProperties || pset.Quantities || [];
          if (Array.isArray(rawList)) {
            for (const prop of rawList) {
              if (!prop) continue;
              const key = decodeIfcString(api, prop.Name);
              if (!key) continue;
              const rawVal =
                prop.NominalValue ??
                prop.LengthValue ??
                prop.AreaValue ??
                prop.VolumeValue ??
                prop.CountValue ??
                prop.WeightValue;
              const innerVal = typeof rawVal === 'object' && rawVal !== null && 'value' in rawVal ? rawVal.value : rawVal;
              let val = '';
              if (typeof innerVal === 'boolean') {
                val = innerVal ? 'Evet' : 'Hayır';
              } else {
                val = decodeIfcString(api, rawVal);
              }
              if (val !== '') {
                props.push({ key, value: val });
              }
            }
          }
          if (props.length > 0) {
            propertySets.push({ name: psetName, props });
          }
        }
      } catch {
        // yoksay
      }
    }

    return {
      name: first.userData.partName,
      type: first.userData.partType,
      attributes,
      propertySets,
    };
  }

  return {
    group,
    tree,
    partsById,
    stats: {
      format: schemaName,
      meshCount: partsById.size,
      triangleCount: totalTriangles,
      defaultUpAxis: 'y',
    },
    getDetails,
    dispose: () => {
      if (activeModelId === modelID) {
        closeActiveIfcModel();
      }
    },
  };
}
