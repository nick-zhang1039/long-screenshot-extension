// Background Service Worker (Manifest V3)
// Updated to use IndexedDB instead of chrome.storage.local for large screenshot data

// ============================================
// IndexedDB Helper (inline - no importScripts in MV3)
// ============================================

const DB_NAME = 'LongScreenshotDB';
const DB_VERSION = 1;
const STORE_NAME = 'screenshots';

class ScreenshotDB {
    constructor() {
        this.db = null;
    }

    async init() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                this.db = request.result;
                resolve();
            };

            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME, { keyPath: 'key' });
                }
            };
        });
    }

    async save(key, data) {
        if (!this.db) await this.init();

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([STORE_NAME], 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.put({ key, data, timestamp: Date.now() });

            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    }

    async get(key) {
        if (!this.db) await this.init();

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([STORE_NAME], 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.get(key);

            request.onsuccess = () => {
                const result = request.result;
                resolve(result ? result.data : null);
            };
            request.onerror = () => reject(request.error);
        });
    }
}

const screenshotDB = new ScreenshotDB();

// Initialize database
screenshotDB.init().then(() => {
    console.log('IndexedDB initialized successfully');
}).catch(error => {
    console.error('Failed to initialize IndexedDB:', error);
});

// ============================================
// Listen for messages from popup and content scripts
// ============================================
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'captureVisible') {
        handleCaptureVisible(message.tabId, sendResponse);
        return true; // Keep channel open for async response
    }

    if (message.action === 'captureFrame') {
        handleCaptureFrame(sender.tab.id, message.data, sendResponse);
        return true;
    }

    if (message.action === 'openEditor') {
        handleOpenEditor(message.screenshotKey);
        sendResponse({ success: true });
        return true;
    }
});

// Capture visible area only
async function handleCaptureVisible(tabId, sendResponse) {
    try {
        const dataUrl = await chrome.tabs.captureVisibleTab(null, { format: 'png' });

        // Store in IndexedDB (not chrome.storage.local!)
        const key = `screenshot_${Date.now()}`;
        await screenshotDB.save(key, {
            screenshots: [dataUrl],
            timestamp: Date.now(),
            type: 'visible'
        });

        // Open editor
        chrome.tabs.create({
            url: `editor.html?key=${key}`
        });

        sendResponse({ success: true });
    } catch (error) {
        console.error('Capture failed:', error);
        sendResponse({ success: false, error: error.message });
    }
}

// Capture a single frame during scroll
let captureData = {
    screenshots: [],
    key: null
};

async function handleCaptureFrame(tabId, data, sendResponse) {
    try {
        const dataUrl = await chrome.tabs.captureVisibleTab(null, { format: 'png' });

        // Initialize storage key on first capture
        if (!captureData.key) {
            captureData.key = `screenshot_${Date.now()}`;
            captureData.screenshots = [];
        }

        captureData.screenshots.push({
            dataUrl: dataUrl,
            scrollY: data.scrollY,
            viewportHeight: data.viewportHeight,
            index: data.index
        });

        // Send progress update to popup
        chrome.runtime.sendMessage({
            action: 'captureProgress',
            progress: `${data.index + 1} frames`
        }).catch(() => {
            // Popup might be closed, ignore error
        });

        sendResponse({ success: true, captured: captureData.screenshots.length });
    } catch (error) {
        console.error('Frame capture failed:', error);
        sendResponse({ success: false, error: error.message });
    }
}

// Open editor with captured screenshots
async function handleOpenEditor(screenshotKey) {
    try {
        // Save the accumulated screenshots to IndexedDB
        if (captureData.key && captureData.screenshots.length > 0) {
            console.log(`Saving ${captureData.screenshots.length} screenshots to IndexedDB...`);

            await screenshotDB.save(captureData.key, {
                screenshots: captureData.screenshots,
                timestamp: Date.now(),
                type: 'full'
            });

            console.log('Screenshots saved successfully');

            // Open editor (active)
            chrome.tabs.create({
                url: `editor.html?key=${captureData.key}`
            });

            // Open gallery (background tab, so user sees editor first but has gallery available)
            // User asked for "additionally open", implying both
            chrome.tabs.create({
                url: `gallery.html?key=${captureData.key}`,
                active: false // Open in background
            });

            // Notify popup
            chrome.runtime.sendMessage({
                action: 'captureComplete'
            }).catch(() => {
                // Popup might be closed, ignore error
            });

            // Reset
            captureData = { screenshots: [], key: null };
        }
    } catch (error) {
        console.error('Failed to open editor:', error);
        chrome.runtime.sendMessage({
            action: 'captureError',
            error: error.message
        }).catch(() => { });
    }
}
