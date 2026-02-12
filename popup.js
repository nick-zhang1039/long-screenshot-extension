// Popup UI controller
const statusEl = document.getElementById('status');

function showStatus(message, type = 'loading') {
  statusEl.textContent = message;
  statusEl.className = `status ${type}`;
}

function clearStatus() {
  statusEl.textContent = '';
  statusEl.className = 'status';
}

// Capture Visible Area
document.getElementById('captureVisible').addEventListener('click', async () => {
  showStatus('Capturing visible area...', 'loading');
  
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    chrome.runtime.sendMessage({
      action: 'captureVisible',
      tabId: tab.id
    }, (response) => {
      if (response.success) {
        showStatus('✓ Captured!', 'success');
        setTimeout(clearStatus, 2000);
      } else {
        showStatus('✗ Failed to capture', 'error');
      }
    });
  } catch (error) {
    showStatus('✗ Error: ' + error.message, 'error');
  }
});

// Capture Selection
document.getElementById('captureSelection').addEventListener('click', async () => {
  showStatus('Select area on page...', 'loading');
  
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js']
    });
    
    chrome.tabs.sendMessage(tab.id, { action: 'startSelection' }, (response) => {
      if (response?.started) {
        showStatus('Draw selection area...', 'loading');
      }
    });
  } catch (error) {
    showStatus('✗ Error: ' + error.message, 'error');
  }
});

// Capture Entire Page (Most Complex)
document.getElementById('captureEntire').addEventListener('click', async () => {
  showStatus('Starting full page capture...', 'loading');
  
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    // Inject content script
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js']
    });
    
    // Start the scroll and capture process
    chrome.tabs.sendMessage(tab.id, { action: 'captureEntirePage' }, (response) => {
      if (response?.started) {
        showStatus('Scrolling and capturing...', 'loading');
      }
    });
    
    // Listen for completion from background
    chrome.runtime.onMessage.addListener(function listener(message) {
      if (message.action === 'captureComplete') {
        showStatus('✓ Opening editor...', 'success');
        chrome.runtime.onMessage.removeListener(listener);
        setTimeout(() => window.close(), 1000);
      } else if (message.action === 'captureProgress') {
        showStatus(`Capturing... ${message.progress}`, 'loading');
      } else if (message.action === 'captureError') {
        showStatus('✗ ' + message.error, 'error');
        chrome.runtime.onMessage.removeListener(listener);
      }
    });
  } catch (error) {
    showStatus('✗ Error: ' + error.message, 'error');
  }
});
