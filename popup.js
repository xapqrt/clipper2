const searchInput = document.getElementById('searchInput');
const searchBtn = document.getElementById('searchBtn');
const clipBtn = document.getElementById('clipBtn');
const resultsDiv = document.getElementById('results');
const toast = document.getElementById('toast');
const toastText = document.getElementById('toastText');
const progressFill = document.getElementById('progressFill');

function showToast(msg, progress = false) {
  toastText.textContent = msg;
  toast.classList.add('show');
  if (progress) {
    document.querySelector('.progress-bar').style.display = 'block';
  } else {
    document.querySelector('.progress-bar').style.display = 'none';
    progressFill.style.width = '0%';
  }
}

function hideToast() {
  setTimeout(() => toast.classList.remove('show'), 1500);
}

function updateProgress(pct) {
  progressFill.style.width = pct + '%';
}

function renderResults(clips) {
  if (!clips || clips.length === 0) {
    resultsDiv.innerHTML = '<div class="empty-state">No matches found</div>';
    return;
  }
  resultsDiv.innerHTML = clips.map(clip => `
    <div class="result-item" data-url="${clip.url}">
      <div class="result-title">${clip.title || 'Untitled'}</div>
      <div class="result-snippet">${clip.text_chunk.substring(0, 120)}...</div>
      <a href="${clip.url}" class="result-url" target="_blank">${new URL(clip.url).hostname}</a>
      <div class="result-score">score: ${(clip.score || 0).toFixed(3)}</div>
    </div>
  `).join('');
}

clipBtn.addEventListener('click', async () => {
  clipBtn.disabled = true;
  showToast('Extracting page content...', true);

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    updateProgress(30);
    showToast('Embedding (Local AI)...', true);

    const response = await chrome.tabs.sendMessage(tab.id, { action: 'clipPage' });
    updateProgress(100);
    showToast('Saved to Brain-Sync');
    hideToast();
  } catch (err) {
    console.error('CLIP ERROR:', err);
    showToast('Failed to clip page');
    hideToast();
  } finally {
    clipBtn.disabled = false;
  }
});

searchBtn.addEventListener('click', async () => {
  const query = searchInput.value.trim();
  if (!query) return;

  showToast('Searching...');
  try {
    const clips = await chrome.runtime.sendMessage({ action: 'search', query });
    renderResults(clips);
    showToast(`Found ${clips.length} results`);
    hideToast();
  } catch (err) {
    console.error('SEARCH ERROR:', err);
    showToast('Search failed');
    hideToast();
  }
});

searchInput.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') searchBtn.click();
});

document.addEventListener('DOMContentLoaded', async () => {
  try {
    const clips = await chrome.runtime.sendMessage({ action: 'getAllClips' });
    if (clips && clips.length > 0) {
      renderResults(clips.slice(0, 5).map(c => ({ ...c, score: 1 })));
    }
  } catch (err) {
    console.log('init check failed, probably fresh install');
  }
});