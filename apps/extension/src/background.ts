// Background service worker for Chrome Extension MV3
chrome.runtime.onInstalled.addListener(() => {
  console.log('[CRH Extension] Tiện ích Commerce Research Hub đã cài đặt thành công.');
});

// Listener for messages from popup or content script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'PING') {
    sendResponse({ status: 'PONG', timestamp: Date.now() });
  }
  return true;
});

