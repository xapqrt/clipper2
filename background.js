let embedding_pipeline = null;

let vector_db_ref = null;

const DB_NAME = 'brain_sync_db';
const STORE_NAME = 'clips';

async function initDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);

    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      vector_db_ref = request.result;
      resolve(vector_db_ref);
    };

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
  });
}

async function dbAdd(clip) {
  return new Promise((resolve, reject) => {
    const tx = vector_db_ref.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.add(clip);
    req.onsuccess = () => resolve(clip.id);
    req.onerror = () => reject(req.error);
  });
}

async function dbGetAll() {
  return new Promise((resolve, reject) => {
    const tx = vector_db_ref.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

await initDB();
console.log('BACKGROUND SERVICE WORKER STARTED');

let transformers = null;

async function loadTransformers() {
  if (transformers) return transformers;

  console.log('LOADING TRANSFORMERS.JS...');

  try {
    const onnxWasm = chrome.runtime.getURL('wasm/onnxruntime.wasm');

    console.log('WASM URL:', onnxWasm);

    const { pipeline, env } = await import('./transformers.module.js');

    env.allowLocalModels = false;
    env.useBrowserCache = true;

    if (!env.backends) env.backends = {};
    if (!env.backends.onnx) env.backends.onnx = {};
    if (!env.backends.onnx.wasm) env.backends.onnx.wasm = {};

    env.backends.onnx.wasm.wasmPaths = {
      'onnxruntime.wasm': onnxWasm,
      'onnxruntime-memory.wasm': chrome.runtime.getURL('wasm/onnxruntime-memory.wasm')
    };

    console.log('ENV CONFIGURED');
    transformers = { pipeline, env };
    return transformers;

  } catch (err) {
    console.error('TRANSFORMERS LOAD FAILED:', err);
    throw err;
  }
}

async function loadModel() {
  if (embedding_pipeline) return embedding_pipeline;

  console.log('LOADING EMBEDDING MODEL...');

  const { pipeline } = await loadTransformers();
  embedding_pipeline = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');

  console.log('MODEL READY');
  return embedding_pipeline;
}

async function generateEmbedding(text) {
  const extractor = await loadModel();

  console.log('GENERATING EMBEDDING, TEXT LEN:', text.length);

  const result = await extractor(text, {
    pooling: 'mean',
    normalize: true
  });

  const embedding = result.tolist()[0];
  console.log('EMBEDDING SIZE:', embedding.length);

  return embedding;
}

function cosineSimilarity(vecA, vecB) {

  if (vecA.length !== vecB.length) {
    console.error('VECTOR LENGTH MISMATCH');
    return 0;
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  normA = Math.sqrt(normA);
  normB = Math.sqrt(normB);

  if (normA === 0 || normB === 0) {
    console.error('ZERO NORM - BAD VECTOR');
    return 0;
  }

  const sim_score = dotProduct / (normA * normB);
  console.log('COSINE SCORE:', sim_score);

  return sim_score;
}

chrome.runtime.onMessage.addListener(async (message, sender, sendResponse) => {
  console.log('BG MESSAGE:', message.action);

  if (message.action === 'clipAndEmbed') {
    try {
      const { data } = message;
      console.log('CLIP AND EMBED:', data.url, 'CHUNKS:', data.chunks.length);

      const embeddings = [];

      for (let i = 0; i < data.chunks.length; i++) {
        console.log('PROCESSING CHUNK', i + 1, 'OF', data.chunks.length);

        const emb = await generateEmbedding(data.chunks[i]);
        embeddings.push(emb);

        const pct = Math.round(((i + 1) / data.chunks.length) * 100);
        chrome.runtime.sendMessage({ action: 'embeddingProgress', progress: pct }).catch(() => {});
      }

      console.log('SAVING TO INDEXEDDB');

      for (let i = 0; i < data.chunks.length; i++) {
        const clip = {
          id: `${data.url}-${i}-${Date.now()}`,
          url: data.url,
          title: data.title,
          text_chunk: data.chunks[i],
          embedding: new Float32Array(embeddings[i]),
          timestamp: data.timestamp || Date.now()
        };

        await dbAdd(clip);
        console.log('SAVED CHUNK', i + 1);
      }

      sendResponse({ success: true, chunksSaved: data.chunks.length });

    } catch (err) {
      console.error('CLIP/EMBED ERROR:', err);
      sendResponse({ success: false, error: err.message });
    }
  }

  if (message.action === 'search') {
    try {
      const { query } = message;
      console.log('SEARCH QUERY:', query);

      const queryEmb = await generateEmbedding(query);
      const allClips = await dbGetAll();

      console.log('COMPARING WITH', allClips.length, 'CLIPS');

      const scored = allClips.map(clip => {
        const stored = Array.from(clip.embedding);
        const score = cosineSimilarity(queryEmb, stored);
        return { ...clip, score };
      });

      scored.sort((a, b) => b.score - a.score);

      const top3 = scored.slice(0, 3);
      console.log('TOP 3 RESULTS');

      sendResponse(top3);

    } catch (err) {
      console.error('SEARCH FAILED:', err);
      sendResponse([]);
    }
  }

  if (message.action === 'getAllClips') {
    try {
      const clips = await dbGetAll();
      sendResponse(clips);
    } catch (err) {
      console.error('GET CLIPS FAILED:', err);
      sendResponse([]);
    }
  }

  return true;
});

chrome.contextMenus.create({
  id: 'brainSyncClip',
  title: 'Clip to Brain-Sync',
  contexts: ['page']
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'brainSyncClip') {
    console.log('CONTEXT MENU CLP:', tab.url);

    try {
      const response = await chrome.tabs.sendMessage(tab.id, { action: 'clipPage' });

      if (response.success) {
        const emb = await generateEmbedding(response.data.fullText);

        const clip = {
          id: `${response.data.url}-${Date.now()}`,
          url: response.data.url,
          title: response.data.title,
          text_chunk: response.data.fullText.substring(0, 2000),
          embedding: new Float32Array(emb),
          timestamp: Date.now()
        };

        await dbAdd(clip);
        console.log('CONTEXT MENU CLIP SAVED');
      }
    } catch (err) {
      console.error('CONTEXT MENU ERROR:', err);
    }
  }
});

console.log('SERVICE WORKER READY');