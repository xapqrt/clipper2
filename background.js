import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.0';

let model_thing = null;
let embedding_pipeline = null;

const { openDB, addClip, getAllClips } = await import('./db.js');

await openDB();
console.log('BACKGROUND SERVICE WORKER STARTED');

env.allowLocalModels = false;
env.useBrowserCache = true;

const wasmPaths = {
  'onnxruntime.wasm': chrome.runtime.getURL('wasm/onnxruntime.wasm'),
  'onnxruntime-memory.wasm': chrome.runtime.getURL('wasm/onnxruntime-memory.wasm')
};

env.backends = env.backends || {};
env.backends.onnx = env.backends.onnx || {};
env.backends.onnx.wasm = env.backends.onnx.wasm || {};
env.backends.onnx.wasm.wasmPaths = wasmPaths;

console.log('WASM PATHS CONFIGURED:', wasmPaths);

async function loadModel() {
  if (embedding_pipeline) return embedding_pipeline;

  console.log('LOADING EMBEDDING MODEL...');
  try {
    embedding_pipeline = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
    console.log('MODEL LOADED SUCCESSFULLY');
    return embedding_pipeline;
  } catch (err) {
    console.error('MODEL LOAD FAILED:', err);
    throw err;
  }
}

async function generateEmbedding(text) {
  const extractor = await loadModel();

  console.log('GENERATING EMBEDDING FOR TEXT LENGTH:', text.length);

  const result = await extractor(text, {
    pooling: 'mean',
    normalize: true
  });

  const embedding = result.tolist()[0];
  console.log('EMBEDDING DIMENSIONS:', embedding.length);

  return embedding;
}

function cosineSimilarity(vecA, vecB) {
  if (vecA.length !== vecB.length) {
    console.error('VECTOR LENGTH MISMATCH:', vecA.length, vecB.length);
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
    console.error('ZERO NORM DETECTED');
    return 0;
  }

  const sim_score = dotProduct / (normA * normB);
  console.log('COSINE SIMILARITY:', sim_score);

  return sim_score;
}

chrome.runtime.onMessage.addListener(async (message, sender, sendResponse) => {
  console.log('BG GOT MESSAGE:', message.action);

  if (message.action === 'clipAndEmbed') {
    try {
      const { data } = message;
      console.log('PROCESSING PAGE:', data.url, 'CHUNKS:', data.chunks.length);

      const allEmbeddings = [];

      for (let i = 0; i < data.chunks.length; i++) {
        const chunk = data.chunks[i];
        console.log('EMBEDDING CHUNK', i + 1, 'OF', data.chunks.length);

        const embedding = await generateEmbedding(chunk);
        allEmbeddings.push(embedding);

        const progress = Math.round(((i + 1) / data.chunks.length) * 100);
        chrome.runtime.sendMessage({
          action: 'embeddingProgress',
          progress
        }).catch(() => {});
      }

      console.log('ALL CHUNKS EMBEDDED, SAVING TO DB');

      for (let i = 0; i < data.chunks.length; i++) {
        const clip = {
          id: `${data.url}-${i}-${Date.now()}`,
          url: data.url,
          title: data.title,
          text_chunk: data.chunks[i],
          embedding: new Float32Array(allEmbeddings[i]),
          timestamp: data.timestamp || Date.now()
        };

        await addClip(clip);
        console.log('SAVED CHUNK', i + 1);
      }

      sendResponse({ success: true, chunksSaved: data.chunks.length });

    } catch (err) {
      console.error('CLIP AND EMBED FAILED:', err);
      sendResponse({ success: false, error: err.message });
    }
  }

  if (message.action === 'search') {
    try {
      const { query } = message;
      console.log('SEARCHING FOR:', query);

      const queryEmbedding = await generateEmbedding(query);
      const allClips = await getAllClips();

      console.log('COMPARING AGAINST', allClips.length, 'CLIPS');

      const scoredClips = allClips.map(clip => {
        const storedEmbedding = Array.from(clip.embedding);
        const score = cosineSimilarity(queryEmbedding, storedEmbedding);
        return { ...clip, score };
      });

      scoredClips.sort((a, b) => b.score - a.score);

      const topResults = scoredClips.slice(0, 3);
      console.log('TOP RESULTS:', topResults.length);

      sendResponse(topResults);

    } catch (err) {
      console.error('SEARCH FAILED:', err);
      sendResponse([]);
    }
  }

  if (message.action === 'getAllClips') {
    try {
      const clips = await getAllClips();
      sendResponse(clips);
    } catch (err) {
      console.error('GET ALL CLIPS FAILED:', err);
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
    console.log('CONTEXT MENU CLICL:', tab.url);

    try {
      const response = await chrome.tabs.sendMessage(tab.id, { action: 'clipPage' });

      if (response.success) {
        const embedding = await generateEmbedding(response.data.fullText);

        const clip = {
          id: `${response.data.url}-${Date.now()}`,
          url: response.data.url,
          title: response.data.title,
          text_chunk: response.data.fullText.substring(0, 2000),
          embedding: new Float32Array(embedding),
          timestamp: Date.now()
        };

        await addClip(clip);
        console.log('CONTEXT MENU CLIP SAVED');
      }
    } catch (err) {
      console.error('CONTEXT MENU CLIP FAILED:', err);
    }
  }
});

console.log('BACKGROUND SERVICE WORKER INITIALIZED');