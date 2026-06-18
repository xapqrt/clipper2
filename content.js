const NOISE_SELECTORS = [
  'nav', 'header', 'footer', 'aside',
  '.nav', '.navigation', '.menu', '.sidebar',
  '#nav', '#navigation', '#menu', '#sidebar',
  '.advertisement', '.ad', '.ads', '.social-share',
  'script', 'style', 'noscript', 'iframe'
];

function stripNoise(element) {
  const clone = element.cloneNode(true);
  NOISE_SELECTORS.forEach(selector => {
    clone.querySelectorAll(selector).forEach(el => el.remove());
  });
  return clone;
}

function extractTextFromPage() {
  const body = document.body;
  if (!body) {
    console.error('NO BODY FOUND');
    return '';
  }

  const cleaned = stripNoise(body);
  const text = cleaned.innerText || cleaned.textContent || '';

  const cleanedText = text
    .replace(/\s+/g, ' ')
    .replace(/\n+/g, '\n')
    .trim();

  console.log('EXTRACTED TEXT LENGTH:', cleanedText.length);
  return cleanedText;
}

function chunkText(text, wordsPerChunk = 500) {
  const words = text.split(/\s+/);
  const chunks = [];

  console.log('TOTAL WORDS:', words.length);

  for (let i = 0; i < words.length; i += wordsPerChunk) {
    const chunk = words.slice(i, i + wordsPerChunk).join(' ');
    chunks.push(chunk);
    console.log('CHUNK', chunks.length, 'WORDS:', chunk.split(/\s+/).length);
  }

  console.log('TOTAL CHUNKS CREATED:', chunks.length);
  return chunks;
}

function getPageMetadata() {
  const title = document.title || 'Untitled';
  const url = window.location.href;

  const metaDesc = document.querySelector('meta[name="description"]');
  const description = metaDesc ? metaDesc.content : '';

  return { title, url, description };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('CONTENT SCRIPT GOT MESSAGE:', message.action);

  if (message.action === 'clipPage') {
    try {
      const raw_text = extractTextFromPage();
      const chunks = chunkText(raw_text);

      const metadata = getPageMetadata();
      console.log('METADATA:', metadata);

      const pageData = {
        url: metadata.url,
        title: metadata.title,
        description: metadata.description,
        fullText: raw_text,
        chunks: chunks,
        timestamp: Date.now()
      };

      console.log('SENDING PAGE DATA BACK, CHUNKS:', chunks.length);
      sendResponse({ success: true, data: pageData });

    } catch (err) {
      console.error('CLIP PAGE ERROR:', err);
      sendResponse({ success: false, error: err.message });
    }
  }

  return true;
});

console.log('CONTENT SCRIPT LOADED');