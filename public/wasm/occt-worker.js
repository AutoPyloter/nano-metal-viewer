/* global importScripts, occtimportjs */
importScripts('./occt-import-js.js');

let occtPromise = null;

function getOcct() {
  if (!occtPromise) {
    occtPromise = occtimportjs({
      locateFile: (filePath) => `./${filePath}`,
    });
  }
  return occtPromise;
}

self.onmessage = async (event) => {
  const { id, format, buffer, params } = event.data;
  try {
    const occt = await getOcct();
    const bytes = new Uint8Array(buffer);

    let result;
    if (format === 'step') {
      result = occt.ReadStepFile(bytes, params || null);
    } else if (format === 'iges') {
      result = occt.ReadIgesFile(bytes, params || null);
    } else if (format === 'brep') {
      result = occt.ReadBrepFile(bytes, params || null);
    } else {
      throw new Error(`Desteklenmeyen CAD formati: ${format}`);
    }

    if (!result || !result.success) {
      throw new Error('CAD dosyasi okunamadi veya gecerli kati/yuzey geometri icermiyor.');
    }

    const transferables = [];
    const meshes = (result.meshes || []).map((mesh) => {
      const posArr = mesh.attributes?.position?.array;
      const normArr = mesh.attributes?.normal?.array;
      const idxArr = mesh.index?.array;

      const position = posArr ? new Float32Array(posArr) : new Float32Array(0);
      const normal = normArr && normArr.length === position.length ? new Float32Array(normArr) : null;
      const index = idxArr ? new Uint32Array(idxArr) : null;

      if (position.byteLength) transferables.push(position.buffer);
      if (normal && normal.byteLength) transferables.push(normal.buffer);
      if (index && index.byteLength) transferables.push(index.buffer);

      return {
        name: mesh.name || '',
        color: mesh.color || null,
        brep_faces: mesh.brep_faces || [],
        position,
        normal,
        index,
      };
    });

    self.postMessage(
      {
        id,
        ok: true,
        root: result.root || null,
        meshes,
      },
      transferables
    );
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
