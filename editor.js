// Screenshot Editor - Stitching and Editing Tools

const canvasListEl = document.getElementById('canvasList');
const loadingEl = document.getElementById('loading');
const infoEl = document.getElementById('info');

let screenshotData = null;
let canvases = []; // Store multiple canvases
let originalCanvases = []; // Store originals for reset
let currentTool = null;

// Config
const MAX_CANVAS_HEIGHT = 20000; // Split if taller than this (browser limit safe)

// ============================================
// Initialize Editor
// ============================================

async function init() {
    // Get the screenshot key from URL
    const urlParams = new URLSearchParams(window.location.search);
    const key = urlParams.get('key');

    if (!key) {
        showError('No screenshot key provided');
        return;
    }

    try {
        // Initialize IndexedDB
        const DB_NAME = 'LongScreenshotDB';
        const DB_VERSION = 1;
        const STORE_NAME = 'screenshots';

        const db = await new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => resolve(request.result);
            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) {
                    db.createObjectStore(STORE_NAME, { keyPath: 'key' });
                }
            };
        });

        // Load data from IndexedDB
        screenshotData = await new Promise((resolve, reject) => {
            const transaction = db.transaction([STORE_NAME], 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.get(key);
            request.onsuccess = () => {
                const result = request.result;
                resolve(result ? result.data : null);
            };
            request.onerror = () => reject(request.error);
        });

        if (!screenshotData || !screenshotData.screenshots) {
            showError('Screenshot data not found');
            return;
        }

        console.log(`Loaded ${screenshotData.screenshots.length} screenshots from IndexedDB`);

        // Stitch screenshots
        await stitchScreenshots();

        // Hide loading
        loadingEl.classList.add('hidden');

        // Setup download buttons
        setupDownloadButtons();

    } catch (error) {
        console.error('Failed to load screenshots:', error);
        showError('Failed to load: ' + error.message);
    }
}

// ============================================
// Core: Screenshot Stitching & Splitting
// ============================================

async function stitchScreenshots() {
    const screenshots = screenshotData.screenshots;

    if (screenshotData.type === 'visible') {
        // Simple case: single screenshot
        await loadSingleImage(screenshots[0]);
        return;
    }

    // Full page capture: stitch multiple frames
    console.log('Stitching', screenshots.length, 'frames...');

    // Load all images first
    const images = await Promise.all(
        screenshots.map(frame => loadImage(frame.dataUrl))
    );

    if (images.length === 0) {
        throw new Error('No images to stitch');
    }

    const width = images[0].width;

    // ------------------------------------------------
    // Calculate Chunks (Split Logic)
    // ------------------------------------------------

    let chunks = [];
    let currentChunk = { height: 0, ops: [] };

    // First frame always starts a chunk
    currentChunk.ops.push({
        image: images[0],
        sourceY: 0,
        destY: 0,
        height: images[0].height
    });
    currentChunk.height = images[0].height;

    // Process subsequent frames
    for (let i = 1; i < screenshots.length; i++) {
        const frame = screenshots[i];
        const prevFrame = screenshots[i - 1];
        const image = images[i];
        const viewportHeight = prevFrame.viewportHeight;

        // Ratio-based calculation
        const scrollDeltaCSS = frame.scrollY - prevFrame.scrollY;
        let scrollRatio = scrollDeltaCSS / viewportHeight;
        scrollRatio = Math.min(scrollRatio, 1.0);

        const heightToDraw = Math.round(image.height * scrollRatio);
        const sourceY = image.height - heightToDraw;

        // Check if adding this frame exceeds MAX_CANVAS_HEIGHT
        if (currentChunk.height + heightToDraw > MAX_CANVAS_HEIGHT) {
            // Push current chunk
            chunks.push(currentChunk);
            // Start new chunk
            currentChunk = { height: 0, ops: [] };
        }

        // Add op to current chunk
        currentChunk.ops.push({
            image: image,
            sourceY: sourceY,
            destY: currentChunk.height,
            height: heightToDraw
        });
        currentChunk.height += heightToDraw;
    }

    // Push the last chunk
    if (currentChunk.height > 0) {
        chunks.push(currentChunk);
    }

    console.log(`Split into ${chunks.length} parts. Heights:`, chunks.map(c => c.height));

    // ------------------------------------------------
    // Render Canvases
    // ------------------------------------------------

    canvasListEl.innerHTML = '';
    canvases = [];
    originalCanvases = [];

    chunks.forEach((chunk, index) => {
        // Create wrapper
        const wrapper = document.createElement('div');
        wrapper.className = 'canvas-wrapper';
        wrapper.style.marginBottom = '20px';
        wrapper.style.boxShadow = '0 4px 6px rgba(0,0,0,0.1)';

        // Label
        if (chunks.length > 1) {
            const label = document.createElement('div');
            label.textContent = `Part ${index + 1}`;
            label.style.padding = '5px 10px';
            label.style.background = '#eee';
            label.style.fontWeight = 'bold';
            label.style.color = '#555';
            wrapper.appendChild(label);
        }

        // Canvas
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = chunk.height;
        const ctx = canvas.getContext('2d');

        // Execute ops
        chunk.ops.forEach(op => {
            ctx.drawImage(
                op.image,
                0, op.sourceY,
                width, op.height,
                0, op.destY,
                width, op.height
            );
        });

        wrapper.appendChild(canvas);
        canvasListEl.appendChild(wrapper);

        canvases.push(canvas);

        // Setup interactive listeners
        setupCanvasListeners(canvas);

        // Store original
        const orig = document.createElement('canvas');
        orig.width = width;
        orig.height = chunk.height;
        orig.getContext('2d').drawImage(canvas, 0, 0);
        originalCanvases.push(orig);
    });

    // Update Info
    const totalH = chunks.reduce((sum, c) => sum + c.height, 0);
    infoEl.innerHTML = chunks.length > 1
        ? `${chunks.length} Parts | Total Height: ${totalH}px`
        : `${width} × ${totalH}px`;
}

// ============================================
// Helpers
// ============================================

function loadSingleImage(frame) {
    return loadImage(frame.dataUrl).then(img => {
        canvasListEl.innerHTML = '';
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        canvas.getContext('2d').drawImage(img, 0, 0);

        const wrapper = document.createElement('div');
        wrapper.className = 'canvas-wrapper';
        wrapper.appendChild(canvas);
        canvasListEl.appendChild(wrapper);

        canvases = [canvas];

        infoEl.textContent = `${img.width} × ${img.height}px`;
    });
}

function loadImage(dataUrl) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = dataUrl;
    });
}

function showError(message) {
    loadingEl.innerHTML = `<div style="color: #f56565; font-size: 18px;">❌ ${message}</div>`;
}

// ============================================
// Tools: Crop
// ============================================

document.getElementById('cropBtn').addEventListener('click', () => {
    if (currentTool === 'crop') {
        currentTool = null;
        document.getElementById('cropBtn').classList.remove('active');
        return;
    }

    currentTool = 'crop';
    document.getElementById('cropBtn').classList.add('active');

    // Create overlay
    const overlay = document.createElement('div');
    overlay.className = 'crop-overlay';

    const cropBox = document.createElement('div');
    cropBox.className = 'crop-box';
    overlay.appendChild(cropBox);

    let startX, startY, isDrawing = false;

    overlay.addEventListener('mousedown', (e) => {
        isDrawing = true;
        startX = e.clientX;
        startY = e.clientY;
        cropBox.style.left = startX + 'px';
        cropBox.style.top = startY + 'px';
        cropBox.style.width = '0px';
        cropBox.style.height = '0px';
    });

    overlay.addEventListener('mousemove', (e) => {
        if (!isDrawing) return;

        const width = Math.abs(e.clientX - startX);
        const height = Math.abs(e.clientY - startY);
        const left = Math.min(startX, e.clientX);
        const top = Math.min(startY, e.clientY);

        cropBox.style.left = left + 'px';
        cropBox.style.top = top + 'px';
        cropBox.style.width = width + 'px';
        cropBox.style.height = height + 'px';
    });

    overlay.addEventListener('mouseup', (e) => {
        if (!isDrawing) return;

        const rect = cropBox.getBoundingClientRect();
        const canvasRect = canvas.getBoundingClientRect();

        // Calculate relative position
        const x = (rect.left - canvasRect.left) * (canvas.width / canvasRect.width);
        const y = (rect.top - canvasRect.top) * (canvas.height / canvasRect.height);
        const width = rect.width * (canvas.width / canvasRect.width);
        const height = rect.height * (canvas.height / canvasRect.height);

        // Crop canvas
        const imageData = ctx.getImageData(x, y, width, height);
        canvas.width = width;
        canvas.height = height;
        ctx.putImageData(imageData, 0, 0);

        updateInfo();
        overlay.remove();
        currentTool = null;
        document.getElementById('cropBtn').classList.remove('active');
    });

    document.body.appendChild(overlay);
});

// ============================================
// Tools: Draw
// ============================================

// ============================================
// Tools: Draw
// ============================================

let isDrawing = false;
let lastX = 0;
let lastY = 0;

document.getElementById('drawBtn').addEventListener('click', () => {
    const btn = document.getElementById('drawBtn');
    if (currentTool === 'draw') {
        currentTool = null;
        btn.classList.remove('active');
        canvases.forEach(c => c.style.cursor = 'default');
    } else {
        currentTool = 'draw';
        btn.classList.add('active');
        canvases.forEach(c => c.style.cursor = 'crosshair');
    }
});

function setupCanvasListeners(canvas) {
    const ctx = canvas.getContext('2d');

    canvas.addEventListener('mousedown', (e) => {
        if (currentTool !== 'draw') return;
        isDrawing = true;
        const rect = canvas.getBoundingClientRect();
        lastX = (e.clientX - rect.left) * (canvas.width / rect.width);
        lastY = (e.clientY - rect.top) * (canvas.height / rect.height);
    });

    canvas.addEventListener('mousemove', (e) => {
        if (!isDrawing || currentTool !== 'draw') return;

        const rect = canvas.getBoundingClientRect();
        const x = (e.clientX - rect.left) * (canvas.width / rect.width);
        const y = (e.clientY - rect.top) * (canvas.height / rect.height);

        ctx.strokeStyle = '#ff0000';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(lastX, lastY);
        ctx.lineTo(x, y);
        ctx.stroke();

        lastX = x;
        lastY = y;
    });

    canvas.addEventListener('mouseup', () => {
        isDrawing = false;
    });

    canvas.addEventListener('mouseleave', () => {
        isDrawing = false;
    });
}

// ============================================
// Tools: Download
// ============================================

function setupDownloadButtons() {
    document.getElementById('downloadPNG').addEventListener('click', () => {
        downloadAll('png');
    });

    document.getElementById('downloadJPG').addEventListener('click', () => {
        downloadAll('jpeg');
    });
}

function downloadAll(format) {
    canvases.forEach((canvas, index) => {
        // Create a temporary link
        const link = document.createElement('a');
        const suffix = canvases.length > 1 ? `_part${index + 1}` : '';
        // Use a timestamp for unique filenames
        const date = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "");

        link.download = `screenshot_${date}${suffix}.${format === 'jpeg' ? 'jpg' : 'png'}`;

        // Convert canvas to blob/url
        if (format === 'jpeg') {
            link.href = canvas.toDataURL('image/jpeg', 0.9);
        } else {
            link.href = canvas.toDataURL('image/png');
        }

        // Trigger download with a small delay to prevent browser throttling
        setTimeout(() => {
            link.click();
        }, index * 250);
    });
}

// ============================================
// Polyfill for URLSearchParams (if needed)
// ============================================

class URLParams {
    constructor(search) {
        this.params = {};
        if (search.startsWith('?')) search = search.substring(1);
        search.split('&').forEach(pair => {
            const [key, value] = pair.split('=');
            if (key) this.params[key] = decodeURIComponent(value || '');
        });
    }
    get(key) {
        return this.params[key] || null;
    }
}

// ============================================
// Initialize on load
// ============================================

init();
