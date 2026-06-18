const DB_NAME = 'brain_sync_db';
const DB_VERSION = 1;
const STORE_NAME = 'clips';

let vector_db = null;

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
      console.error('INDEXEDDB OPEN FAILED:', request.error);
      reject(request.error);
    };

    request.onsuccess = () => {
      vector_db = request.result;
      console.log('DB CONNECTED');
      resolve(vector_db);
    };

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      console.log('UPGRADING DB SCHEMA');

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('url', 'url', { unique: false });
        store.createIndex('title', 'title', { unique: false });
        console.log('CREATED CLIP STORE');
      }
    };
  });
}

function addClip(clip) {
  return new Promise((resolve, reject) => {
    if (!vector_db) {
      console.error('DB NOT OPEN YET');
      reject(new Error('DB not initialized'));
      return;
    }

    const tx = vector_db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.add(clip);

    request.onsuccess = () => {
      console.log('CLIP ADDED:', clip.id);
      resolve(clip.id);
    };

    request.onerror = () => {
      console.error('ADD CLIP FAILED:', request.error);
      reject(request.error);
    };
  });
}

function getAllClips() {
  return new Promise((resolve, reject) => {
    if (!vector_db) {
      console.error('DB NOT OPEN YET');
      reject(new Error('DB not initialized'));
      return;
    }

    const tx = vector_db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.getAll();

    request.onsuccess = () => {
      console.log('FETCHED CLIPS:', request.result.length);
      resolve(request.result);
    };

    request.onerror = () => {
      console.error('GET ALL CLIPS FAILED:', request.error);
      reject(request.error);
    };
  });
}

function getClip(id) {
  return new Promise((resolve, reject) => {
    if (!vector_db) {
      reject(new Error('DB not initialized'));
      return;
    }

    const tx = vector_db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.get(id);

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function deleteClip(id) {
  return new Promise((resolve, reject) => {
    if (!vector_db) {
      reject(new Error('DB not initialized'));
      return;
    }

    const tx = vector_db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.delete(id);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

function clearAllClips() {
  return new Promise((resolve, reject) => {
    if (!vector_db) {
      reject(new Error('DB not initialized'));
      return;
    }

    const tx = vector_db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.clear();

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

export { openDB, addClip, getAllClips, getClip, deleteClip, clearAllClips };