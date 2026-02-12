// Screenshot Editor - Stitching and Editing Tools

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const loadingEl = document.getElementById('loading');
const infoEl = document.getElementById('info');

let screenshotData = null;
let originalCanvas = null; // Store original for reset
let currentTool = null;

// ============================================
// Initialize Editor
// ============================================

async function init() {
    // Get the screenshot key from URL
    const urlParams = new URLParams(window.location.search);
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

    } catch (error) {
        console.error('Failed to load screenshots:', error);
        showError('Failed to load: ' + error.message);
    }
}

// ============================================
// Core: Screenshot Stitching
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

    // Calculate total height by APPENDING frames
    let totalHeight = 0;
    const drawPositions = [];

    // Detailed stats for debugging
    const debugStats = {
        frames: [],
        totalScrollCSS: 0,
        expectedHeight: 0
    };

    for (let i = 0; i < screenshots.length; i++) {
        const frame = screenshots[i];
        const image = images[i];

        if (i === 0) {
            // First frame: use full image
            drawPositions.push({ y: 0, sourceY: 0, height: image.height });
            totalHeight = image.height;
            debugStats.expectedHeight += image.height;
            debugStats.frames.push({ index: 0, type: 'Full', height: image.height });
        } else {
            // Subsequent frames: use Ratio-based calculation (most robust)
            const prevFrame = screenshots[i - 1];
            const viewportHeight = prevFrame.viewportHeight;

            // 1. Calculate scroll distance (CSS pixels)
            const scrollDeltaCSS = frame.scrollY - prevFrame.scrollY;
            debugStats.totalScrollCSS += scrollDeltaCSS;

            // 2. Calculate Scroll Ratio (fraction of viewport moved)
            // e.g. 800px / 1000px = 0.8
            let scrollRatio = scrollDeltaCSS / viewportHeight;

            // Safety cap: cannot scroll more than 100% of viewport
            scrollRatio = Math.min(scrollRatio, 1.0);

            // 3. Calculate New Content Height in Image Pixels
            // e.g. 2000px * 0.8 = 1600px
            const heightToDraw = Math.round(image.height * scrollRatio);

            // 4. Calculate Skip/Overlap
            // e.g. 2000px - 1600px = 400px
            const sourceY = image.height - heightToDraw;

            drawPositions.push({
                y: totalHeight,
                sourceY: sourceY,
                height: heightToDraw
            });

            totalHeight += heightToDraw;
            debugStats.expectedHeight += heightToDraw;

            debugStats.frames.push({
                index: i,
                scrollDeltaCSS,
                viewportHeight,
                ratio: scrollRatio.toFixed(3),
                imgHeight: image.height,
                skipTop: sourceY,
                drawHeight: heightToDraw
            });
        }
    }

    // Log detailed stats for user
    console.table(debugStats.frames);
    console.log('Final Canvas Height:', totalHeight);

    // Display stats on UI
    const frameCount = screenshots.length;
    const avgHeight = Math.round(totalHeight / frameCount);
    const infoText = `
        ${frameCount} Frames  |  Total Height: ${totalHeight}px  |  Avg/Frame: ${avgHeight}px
        <br><small style="color:#666">Check console for overlap details</small>
    `;
    infoEl.innerHTML = infoText;

    // Set canvas dimensions
    canvas.width = width;
    canvas.height = totalHeight;

    // Draw images onto canvas
    for (let i = 0; i < images.length; i++) {
        const pos = drawPositions[i];
        ctx.drawImage(
            images[i],
            0, pos.sourceY,           // Source: x=0, y=sourceY (skip overlap)
            width, pos.height,        // Source: width x height
            0, pos.y,                 // Dest: x=0, y=position
            width, pos.height         // Dest: width x height
        );
    }

    // Store original for reset
    originalCanvas = document.createElement('canvas');
    originalCanvas.width = canvas.width;
    originalCanvas.height = canvas.height;
    originalCanvas.getContext('2d').drawImage(canvas, 0, 0);
}

function loadImage(dataUrl) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = dataUrl;
    });
}

// ============================================
// UI Updates
// ============================================

function updateInfo() {
    const mb = (canvas.width * canvas.height * 4 / 1024 / 1024).toFixed(2);
    infoEl.textContent = `${canvas.width} × ${canvas.height}px (${mb} MB)`;
}

function showError(message) {
    loadingEl.innerHTML = `
    <div style="color: #f56565; font-size: 18px;">❌ ${message}</div>
  `;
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

let isDrawing = false;
let lastX = 0;
let lastY = 0;

document.getElementById('drawBtn').addEventListener('click', () => {
    if (currentTool === 'draw') {
        currentTool = null;
        document.getElementById('drawBtn').classList.remove('active');
        canvas.style.cursor = 'crosshair';
        return;
    }

    currentTool = 'draw';
    document.getElementById('drawBtn').classList.add('active');
    canvas.style.cursor = 'crosshair';
});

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

// ============================================
// Tools: Download
// ============================================

document.getElementById('downloadPNG').addEventListener('click', () => {
    downloadCanvas('png');
});

document.getElementById('downloadJPG').addEventListener('click', () => {
    downloadCanvas('jpeg');
});

function downloadCanvas(format) {
    canvas.toBlob((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `screenshot_${Date.now()}.${format === 'jpeg' ? 'jpg' : 'png'}`;
        a.click();
        URL.revokeObjectURL(url);
    }, `image/${format}`);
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
