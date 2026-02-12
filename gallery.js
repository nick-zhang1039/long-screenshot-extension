// Gallery View Script
// displaying thumbnails from IndexedDB

// ============================================
// IndexedDB Helper (Copied from background.js/editor.js)
// ============================================
const DB_NAME = 'LongScreenshotDB';
const DB_VERSION = 1;
const STORE_NAME = 'screenshots';

function getScreenshotData(key) {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const db = request.result;
            const transaction = db.transaction([STORE_NAME], 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            const getRequest = store.get(key);

            getRequest.onsuccess = () => {
                const result = getRequest.result;
                resolve(result ? result.data : null);
            };
            getRequest.onerror = () => reject(getRequest.error);
        };
    });
}

// ============================================
// Main Logic
// ============================================

const galleryGrid = document.getElementById('galleryGrid');
const statsEl = document.getElementById('stats');
const editorLink = document.getElementById('editorLink');
const loadingEl = document.getElementById('loading');

async function init() {
    const urlParams = new URLSearchParams(window.location.search);
    const key = urlParams.get('key');

    if (!key) {
        showError('No screenshot key provided');
        return;
    }

    // Set up editor link
    editorLink.href = `editor.html?key=${key}`;

    try {
        const data = await getScreenshotData(key);

        if (!data || !data.screenshots) {
            showError('Data not found');
            return;
        }

        renderGallery(data.screenshots);
        updateStats(data.screenshots.length);

        // Setup Zip Download
        setupDownloadButton(data.screenshots);

    } catch (error) {
        console.error('Error loading gallery:', error);
        showError('Failed to load gallery: ' + error.message);
    }
}

function setupDownloadButton(screenshots) {
    const btn = document.getElementById('downloadZip');

    btn.onclick = async () => {
        try {
            btn.textContent = '⏳ Zipping...';
            btn.disabled = true;

            const zip = new JSZip();
            const date = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "");
            const folder = zip.folder(`screenshots_${date}`);

            // Add images to zip
            screenshots.forEach((frame, index) => {
                // Remove data URL prefix to get raw base64
                const base64Data = frame.dataUrl.replace(/^data:image\/(png|jpeg);base64,/, "");
                const filename = `frame_${String(index + 1).padStart(3, '0')}.png`;
                folder.file(filename, base64Data, { base64: true });
            });

            // Add metadata text file
            const metadata = `Source: Long Screenshot Extended\nDate: ${new Date().toLocaleString()}\nTotal Frames: ${screenshots.length}\n`;
            folder.file("info.txt", metadata);

            // Generate and save
            const content = await zip.generateAsync({ type: "blob" });

            // Create download link
            const url = URL.createObjectURL(content);
            const link = document.createElement('a');
            link.download = `screenshots_${date}.zip`;
            link.href = url;
            link.click();

            // Cleanup
            setTimeout(() => URL.revokeObjectURL(url), 1000);

            btn.textContent = '📦 Download ZIP';
            btn.disabled = false;

        } catch (error) {
            console.error('Zip failed:', error);
            btn.textContent = '❌ Error';
            alert('Failed to create zip: ' + error.message);
            btn.disabled = false;
        }
    };
}

function renderGallery(screenshots) {
    galleryGrid.innerHTML = ''; // Clear loading

    screenshots.forEach((frame, index) => {
        const card = document.createElement('div');
        card.className = 'frame-card';

        // Image
        const img = document.createElement('img');
        img.src = frame.dataUrl;
        img.className = 'frame-image';
        img.alt = `Frame ${index}`;
        img.loading = 'lazy'; // Performance

        // Info
        const info = document.createElement('div');
        info.className = 'frame-info';
        info.innerHTML = `
            <div class="frame-details">
                <strong>Frame ${index + 1}</strong>
                <span>Y: ${frame.scrollY}px</span>
            </div>
            <div style="font-size: 0.75rem; color: #9ca3af; margin-top: 4px;">
                Height: ${frame.viewportHeight}px
            </div>
        `;

        card.appendChild(img);
        card.appendChild(info);
        galleryGrid.appendChild(card);
    });
}

function updateStats(count) {
    statsEl.textContent = `${count} Frames Captured`;
}

function showError(msg) {
    loadingEl.textContent = msg;
    loadingEl.style.color = 'red';
}

// Init
init();
