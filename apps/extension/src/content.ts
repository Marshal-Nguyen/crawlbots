// Content script for Commerce Research Hub
// Only executes when requested by activeTab action to respect user privacy

function extractCurrentPagePayload() {
  const html = document.documentElement.outerHTML;
  const url = window.location.href;
  const title = document.title;

  return {
    url,
    title,
    html: html.slice(0, 150000), // Bounded slice to prevent huge memory spikes
  };
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'EXTRACT_PAGE') {
    const payload = extractCurrentPagePayload();
    sendResponse({ success: true, payload });
  }
  return true;
});

