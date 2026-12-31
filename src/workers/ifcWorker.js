import {
  IfcAPI,
  LogLevel,
  IFCCOLUMN,
  IFCBEAM,
  IFCPLATE,
  IFCMEMBER,
  IFCSLAB,
  IFCWALL,
  IFCWALLSTANDARDCASE,
  IFCFOOTING,
  IFCSTAIR,
  IFCSTAIRFLIGHT,
  IFCRAILING,
  IFCROOF,
  IFCDOOR,
  IFCWINDOW,
  IFCCURTAINWALL,
  IFCBUILDINGELEMENTPROXY,
  IFCMECHANICALFASTENER,
  IFCRELDEFINESBYPROPERTIES,
} from 'web-ifc';

let api = null;
let activeModelID = null;
let cancelRequested = false;

async function getApi(wasmBaseUrl) {
  if (!api) {
    const inst = new IfcAPI();
    inst.SetWasmPath(wasmBaseUrl, true);
    await inst.Init(undefined, true);
    try {
      inst.SetLogLevel(LogLevel.LOG_LEVEL_OFF);
    } catch {
      // ignore
    }
    api = inst;
  }
  return api;
}

function closeActiveModel() {
  if (api && activeModelID !== null) {
    try {
      if (api.IsModelOpen(activeModelID)) api.CloseModel(activeModelID);
    } catch {
      // ignore
    }
    activeModelID = null;
  }
}

function decodeIfcString(inst, val) {
  if (val === null || val === undefined) return '';
  const raw = typeof val === 'object' && 'value' in val ? val.value : val;
  if (raw === null || raw === undefined) return '';
  const str = String(raw);
  try {
    return inst.DecodeText ? inst.DecodeText(str) : str;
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

// Öncelik sırasına göre yapısal tipler (kolon/kiriş/plaka önce, cıvatalar en son)
const STRUCTURAL_TYPES = [
  ['IfcColumn', IFCCOLUMN],
  ['IfcBeam', IFCBEAM],
  ['IfcPlate', IFCPLATE],
  ['IfcMember', IFCMEMBER],
  ['IfcSlab', IFCSLAB],
  ['IfcWall', IFCWALL],
  ['IfcWallStandardCase', IFCWALLSTANDARDCASE],
  ['IfcFooting', IFCFOOTING],
  ['IfcStair', IFCSTAIR],
  ['IfcStairFlight', IFCSTAIRFLIGHT],
  ['IfcRailing', IFCRAILING],
  ['IfcRoof', IFCROOF],
  ['IfcDoor', IFCDOOR],
  ['IfcWindow', IFCWINDOW],
  ['IfcCurtainWall', IFCCURTAINWALL],
  ['IfcBuildingElementProxy', IFCBUILDINGELEMENTPROXY],
];

function applyMat4ToPosNormal(srcV, vertexCount, mat, outPos, outNrm) {
  const m0 = mat[0], m1 = mat[1], m2 = mat[2];
  const m4 = mat[4], m5 = mat[5], m6 = mat[6];
  const m8 = mat[8], m9 = mat[9], m10 = mat[10];
  const m12 = mat[12], m13 = mat[13], m14 = mat[14];

  for (let v = 0; v < vertexCount; v++) {
    const s = v * 6;
    const d = v * 3;
    const x = srcV[s], y = srcV[s + 1], z = srcV[s + 2];
    const nx = srcV[s + 3], ny = srcV[s + 4], nz = srcV[s + 5];

    outPos[d] = m0 * x + m4 * y + m8 * z + m12;
    outPos[d + 1] = m1 * x + m5 * y + m9 * z + m13;
    outPos[d + 2] = m2 * x + m6 * y + m10 * z + m14;

    let rnx = m0 * nx + m4 * ny + m8 * nz;
    let rny = m1 * nx + m5 * ny + m9 * nz;
    let rnz = m2 * nx + m6 * ny + m10 * nz;
    const len = Math.hypot(rnx, rny, rnz) || 1;
    outNrm[d] = rnx / len;
    outNrm[d + 1] = rny / len;
    outNrm[d + 2] = rnz / len;
  }
}

self.onmessage = async (event) => {
  const msg = event.data;

  if (msg.type === 'cancel') {
    cancelRequested = true;
    return;
  }

  if (msg.type === 'getDetails') {
    const { reqId, expressID } = msg;
    try {
      if (!api || activeModelID === null || !api.IsModelOpen(activeModelID)) {
        self.postMessage({ type: 'details', reqId, details: null });
        return;
      }
      const line = api.GetLine(activeModelID, expressID, false);
      const typeCode = api.GetLineType(activeModelID, expressID);
      const typeName = formatIfcType(api.GetNameFromTypeCode(typeCode));
      const name =
        decodeIfcString(api, line?.Name) ||
        decodeIfcString(api, line?.LongName) ||
        `${typeName} #${expressID}`;

      const attributes = {
        ExpressID: `#${expressID}`,
        'IFC Sınıfı': typeName,
      };
      if (line?.GlobalId?.value) attributes.GlobalId = decodeIfcString(api, line.GlobalId);
      if (line?.ObjectType?.value) attributes['Nesne Tipi'] = decodeIfcString(api, line.ObjectType);
      if (line?.Tag?.value) attributes.Etiket = decodeIfcString(api, line.Tag);
      if (line?.Description?.value) attributes.Açıklama = decodeIfcString(api, line.Description);

      self.postMessage({
        type: 'details',
        reqId,
        details: { name, type: typeName, attributes, propertySets: [] },
      });
    } catch {
      self.postMessage({ type: 'details', reqId, details: null });
    }
    return;
  }

  if (msg.type === 'load') {
    cancelRequested = false;
    const { buffer, wasmBaseUrl, includeFasteners } = msg;
    try {
      self.postMessage({ type: 'progress', text: 'IFC WASM motoru hazırlanıyor...' });
      const inst = await getApi(wasmBaseUrl);
      closeActiveModel();

      const bytes = new Uint8Array(buffer);
      const sizeMB = bytes.byteLength / (1024 * 1024);
      const isLarge = sizeMB >= 25;
      const circleSegs = sizeMB >= 50 ? 6 : sizeMB >= 15 ? 10 : 18;

      self.postMessage({
        type: 'progress',
        text: `IFC dosyası ayrıştırılıyor (${sizeMB.toFixed(1)} MB)...`,
      });

      const modelID = inst.OpenModel(bytes, {
        COORDINATE_TO_ORIGIN: true,
        CIRCLE_SEGMENTS: circleSegs,
        USE_FAST_BOOLS: true,
      });

      if (modelID < 0) {
        throw new Error('IFC dosyası açılamadı veya geçersiz şemaya sahip.');
      }
      activeModelID = modelID;

      let schemaName = 'IFC';
      try {
        schemaName = inst.GetModelSchema(modelID) || 'IFC';
      } catch {
        // ignore
      }

      // 1) Küçük/orta modellerde (< 20 MB) klasik tam akış hızlıdır;
      //    büyük tesis modellerinde (> 20 MB) öncelikli yapısal tipleri parça parça (batch) akıt!
      const typesToLoad = [...STRUCTURAL_TYPES];
      if (!isLarge || includeFasteners) {
        typesToLoad.push(['IfcMechanicalFastener', IFCMECHANICALFASTENER]);
      }

      const workList = []; // { typeName, expressID }
      const typeCounts = {};
      for (const [tName, tCode] of typesToLoad) {
        try {
          const ids = inst.GetLineIDsWithType(modelID, tCode);
          const n = ids.size();
          if (n > 0) {
            typeCounts[tName] = n;
            for (let i = 0; i < n; i++) {
              workList.push({ typeName: tName, expressID: ids.get(i) });
            }
          }
        } catch {
          // ignore unsupported type in schema
        }
      }

      // Eğer bilinen yapısal tiplerde eleman yoksa (özel IFC) StreamAllMeshes fallback
      if (workList.length === 0) {
        self.postMessage({ type: 'progress', text: 'IFC geometrisi çıkarılıyor...' });
        const buckets = new Map();
        let totalTris = 0;
        let elemCount = 0;
        inst.StreamAllMeshes(modelID, (flatMesh) => {
          elemCount++;
          const geoms = flatMesh.geometries;
          const n = geoms.size();
          for (let i = 0; i < n; i++) {
            const placed = geoms.get(i);
            const gd = inst.GetGeometry(modelID, placed.geometryExpressID);
            try {
              const vSize = gd.GetVertexDataSize();
              const iSize = gd.GetIndexDataSize();
              if (vSize < 18 || iSize < 3) continue;
              const vView = inst.GetVertexArray(gd.GetVertexData(), vSize);
              const iView = inst.GetIndexArray(gd.GetIndexData(), iSize);
              const vCount = Math.floor(vView.length / 6);
              const pos = new Float32Array(vCount * 3);
              const nrm = new Float32Array(vCount * 3);
              applyMat4ToPosNormal(vView, vCount, placed.flatTransformation, pos, nrm);
              const idx = new Uint32Array(iView);
              totalTris += Math.floor(idx.length / 3);
              const c = placed.color;
              const key = `${Math.round((c?.x ?? 0.78) * 255)}_${Math.round((c?.y ?? 0.8) * 255)}_${Math.round((c?.z ?? 0.84) * 255)}_${Math.round((c?.w ?? 1) * 100)}`;
              if (!buckets.has(key)) buckets.set(key, { color: [c?.x ?? 0.78, c?.y ?? 0.8, c?.z ?? 0.84, c?.w ?? 1], parts: [] });
              buckets.get(key).parts.push({ pos, nrm, idx });
            } finally {
              if (typeof gd.delete === 'function') gd.delete();
            }
          }
          if (typeof flatMesh.delete === 'function') flatMesh.delete();
        });

        const mergedBatches = packColorBuckets(buckets, 'IfcModel');
        const transfers = [];
        for (const b of mergedBatches) {
          transfers.push(b.position.buffer, b.normal.buffer, b.index.buffer);
        }
        self.postMessage(
          { type: 'done', schemaName, totalElements: elemCount, totalTriangles: totalTris, typeCounts: { IfcElement: elemCount }, batches: mergedBatches, skippedFasteners: 0 },
          transfers
        );
        return;
      }

      // Büyük modellerde atlanan cıvata sayısını bildir
      let skippedFasteners = 0;
      if (isLarge && !includeFasteners) {
        try {
          skippedFasteners = inst.GetLineIDsWithType(modelID, IFCMECHANICALFASTENER).size();
        } catch {
          skippedFasteners = 0;
        }
      }

      const totalWork = workList.length;
      // Büyük modellerde makul süre için eleman başına geometriyi hızlı renk kovalarında topla
      const BATCH_SIZE = isLarge ? 350 : 250;
      let processed = 0;
      let totalTriangles = 0;
      let loadedElements = 0;

      for (let start = 0; start < totalWork; start += BATCH_SIZE) {
        if (cancelRequested) break;

        const end = Math.min(start + BATCH_SIZE, totalWork);
        const buckets = new Map();
        const batchTypeName = workList[start].typeName;

        for (let k = start; k < end; k++) {
          const { expressID, typeName } = workList[k];
          let fm;
          try {
            fm = inst.GetFlatMesh(modelID, expressID);
          } catch {
            continue;
          }
          if (!fm || !fm.geometries) continue;
          const gCount = fm.geometries.size();
          if (gCount === 0) continue;
          loadedElements++;

          for (let i = 0; i < gCount; i++) {
            const placed = fm.geometries.get(i);
            const gd = inst.GetGeometry(modelID, placed.geometryExpressID);
            try {
              const vSize = gd.GetVertexDataSize();
              const iSize = gd.GetIndexDataSize();
              if (vSize < 18 || iSize < 3) continue;
              const vView = inst.GetVertexArray(gd.GetVertexData(), vSize);
              const iView = inst.GetIndexArray(gd.GetIndexData(), iSize);
              const vCount = Math.floor(vView.length / 6);
              const pos = new Float32Array(vCount * 3);
              const nrm = new Float32Array(vCount * 3);
              applyMat4ToPosNormal(vView, vCount, placed.flatTransformation, pos, nrm);
              const idx = new Uint32Array(iView);
              totalTriangles += Math.floor(idx.length / 3);

              const c = placed.color;
              const r = c ? c.x : 0.78;
              const g = c ? c.y : 0.80;
              const b = c ? c.z : 0.84;
              const a = c ? c.w : 1.0;
              const key = `${typeName}|${Math.round(r * 255)}_${Math.round(g * 255)}_${Math.round(b * 255)}_${Math.round(a * 100)}`;
              if (!buckets.has(key)) {
                buckets.set(key, { typeName, color: [r, g, b, a], parts: [] });
              }
              buckets.get(key).parts.push({ pos, nrm, idx });
            } finally {
              if (typeof gd.delete === 'function') gd.delete();
            }
          }
          if (typeof fm.delete === 'function') fm.delete();
        }

        processed = end;
        const pct = Math.round((processed / totalWork) * 100);
        const packed = packColorBuckets(buckets, batchTypeName);
        const transfers = [];
        for (const p of packed) {
          transfers.push(p.position.buffer, p.normal.buffer, p.index.buffer);
        }

        self.postMessage(
          {
            type: 'batch',
            batches: packed,
            processed,
            totalWork,
            pct,
            totalTriangles,
            text: `IFC yükleniyor: %${pct} (${processed.toLocaleString('tr-TR')} / ${totalWork.toLocaleString('tr-TR')} eleman · ${(totalTriangles / 1000).toFixed(0)}k üçgen)`,
          },
          transfers
        );

        // Event loop'a nefes aldır ki 'cancel' mesajı anında işlensin
        await new Promise((resolve) => setTimeout(resolve, 0));
      }

      self.postMessage({
        type: 'done',
        schemaName,
        totalElements: loadedElements,
        totalTriangles,
        typeCounts,
        skippedFasteners,
        wasCancelled: cancelRequested,
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
};

function packColorBuckets(buckets, fallbackType) {
  const out = [];
  for (const [, bucket] of buckets.entries()) {
    let totalV = 0;
    let totalI = 0;
    for (const p of bucket.parts) {
      totalV += p.pos.length;
      totalI += p.idx.length;
    }
    if (totalV === 0 || totalI === 0) continue;

    const position = new Float32Array(totalV);
    const normal = new Float32Array(totalV);
    const index = new Uint32Array(totalI);

    let vOff = 0;
    let iOff = 0;
    let vertBase = 0;
    for (const p of bucket.parts) {
      position.set(p.pos, vOff);
      normal.set(p.nrm, vOff);
      for (let j = 0; j < p.idx.length; j++) {
        index[iOff + j] = p.idx[j] + vertBase;
      }
      vOff += p.pos.length;
      iOff += p.idx.length;
      vertBase += p.pos.length / 3;
    }

    out.push({
      typeName: bucket.typeName || fallbackType,
      color: bucket.color,
      position,
      normal,
      index,
      triangleCount: Math.floor(totalI / 3),
    });
  }
  return out;
}
