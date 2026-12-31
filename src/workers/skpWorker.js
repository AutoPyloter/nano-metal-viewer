import { SkpFile, toInstancedGLB } from 'openskp';

const STAGE_LABELS = {
  tlv_walk: 'SketchUp verisi okunuyor',
  legacy_defs: 'Bileşen tanımları çözümleniyor',
  build_scene: '3B sahne ve bileşenler oluşturuluyor',
};

self.onmessage = async (event) => {
  const msg = event.data;
  if (msg.type !== 'load') return;

  try {
    const bytes = new Uint8Array(msg.buffer);
    const sizeMB = (bytes.byteLength / (1024 * 1024)).toFixed(1);
    self.postMessage({
      type: 'progress',
      text: `SketchUp (.skp) açılıyor (${sizeMB} MB)...`,
    });

    const skp = SkpFile.fromBuffer(bytes);
    let lastReport = 0;

    const instScene = skp.buildInstancedScene({
      onProgress: (info) => {
        const now = performance.now();
        if (now - lastReport < 120 && info.current < info.total) return;
        lastReport = now;
        const label = STAGE_LABELS[info.stage] || 'SketchUp işleniyor';
        const pct =
          info.total > 0 ? Math.min(100, Math.round((info.current / info.total) * 100)) : 0;
        self.postMessage({
          type: 'progress',
          text:
            info.total > 0
              ? `${label}: %${pct} (${info.current.toLocaleString('tr-TR')} / ${info.total.toLocaleString('tr-TR')})`
              : `${label}...`,
        });
      },
    });

    self.postMessage({
      type: 'progress',
      text: '3B geometri paketleniyor (GLB)...',
    });

    const glb = toInstancedGLB(instScene);
    const glbBytes = glb instanceof Uint8Array ? glb : new Uint8Array(glb);
    // Transferable ArrayBuffer (zero-copy)
    const outBuffer =
      glbBytes.byteOffset === 0 && glbBytes.byteLength === glbBytes.buffer.byteLength
        ? glbBytes.buffer
        : glbBytes.slice().buffer;

    self.postMessage(
      {
        type: 'done',
        glbBuffer: outBuffer,
        materialCount: instScene.gltfMaterials?.length || 0,
        meshResourceCount: instScene.meshResources?.length || 0,
        pageCount: instScene.pages?.length || 0,
      },
      [outBuffer]
    );
  } catch (err) {
    self.postMessage({
      type: 'error',
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
