// Content Script - The Critical Component
// Handles scrolling, DOM stability detection, and coordinate capture requests

// Listen for messages from popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'captureEntirePage') {
        startEntirePageCapture();
        sendResponse({ started: true });
        return true;
    }

    if (message.action === 'startSelection') {
        startSelectionMode();
        sendResponse({ started: true });
        return true;
    }
});

// ============================================
// CORE FUNCTION: Entire Page Capture
// ============================================

async function startEntirePageCapture() {
    try {
        console.log('Starting entire page capture...');

        // Phase 1: Preparation
        const cleanup = preparePageForCapture();

        // Phase 2: Scroll and Capture Loop
        await scrollToBottomAndCapture();

        // Phase 3: Cleanup
        cleanup();

        // Phase 4: Open Editor
        chrome.runtime.sendMessage({
            action: 'openEditor'
        });

    } catch (error) {
        console.error('Capture failed:', error);
        chrome.runtime.sendMessage({
            action: 'captureError',
            error: error.message
        });
    }
}

// ============================================
// Phase 1: Preparation
// ============================================

function preparePageForCapture() {
    // Inject CSS to hide scrollbars
    const styleEl = document.createElement('style');
    styleEl.id = 'long-screenshot-styles';
    styleEl.textContent = `
    ::-webkit-scrollbar {
      display: none !important;
    }
    * {
      scrollbar-width: none !important;
    }
  `;
    document.head.appendChild(styleEl);

    // Find and hide fixed/sticky elements
    const fixedElements = [];
    const allElements = document.querySelectorAll('*');

    allElements.forEach(el => {
        const style = window.getComputedStyle(el);
        if (style.position === 'fixed' || style.position === 'sticky') {
            fixedElements.push({
                element: el,
                originalDisplay: el.style.display,
                originalVisibility: el.style.visibility
            });
            el.style.visibility = 'hidden';
        }
    });

    console.log(`Hidden ${fixedElements.length} fixed/sticky elements`);

    // Return cleanup function
    return () => {
        // Remove injected styles
        const style = document.getElementById('long-screenshot-styles');
        if (style) style.remove();

        // Restore fixed elements
        fixedElements.forEach(({ element, originalDisplay, originalVisibility }) => {
            element.style.display = originalDisplay;
            element.style.visibility = originalVisibility;
        });
    };
}

// ============================================
// Phase 2: Scroll and Capture Loop
// ============================================

// Helper to find the main scroll container
function getScrollContainer() {
    // 1. Check if the document itself is scrollable (standard behavior)
    const docHeight = Math.max(
        document.body.scrollHeight, document.body.offsetHeight,
        document.documentElement.clientHeight, document.documentElement.scrollHeight, document.documentElement.offsetHeight
    );
    if (docHeight > window.innerHeight && (
        getComputedStyle(document.body).overflowY !== 'hidden' ||
        getComputedStyle(document.documentElement).overflowY !== 'hidden'
    )) {
        // If window scrolls, prefer window
        if (window.scrollY > 0 || document.documentElement.scrollTop > 0) return null; // null means window
        // Try scrolling window to test
        window.scrollTo(0, 1);
        if (window.scrollY > 0) {
            window.scrollTo(0, 0);
            return null;
        }
    }

    // 2. Find the largest scrollable element
    const allElements = document.querySelectorAll('*');
    let maxArea = 0;
    let mainContainer = null;

    for (const el of allElements) {
        // Must be visible
        if (el.offsetParent === null) continue;

        // Check overflow style
        const style = window.getComputedStyle(el);
        const overflowY = style.overflowY;
        const isScrollable = (overflowY === 'auto' || overflowY === 'scroll');

        // Check if actually scrollable content
        const canScroll = el.scrollHeight > el.clientHeight;

        if (isScrollable && canScroll) {
            const area = el.clientWidth * el.clientHeight;
            // Prefer larger area, but also consider scrollHeight if areas are similar
            if (area > maxArea) {
                maxArea = area;
                mainContainer = el;
            }
        }
    }

    return mainContainer;
}

async function scrollToBottomAndCapture() {
    const scrollContainer = getScrollContainer();
    const isWindow = !scrollContainer;

    // Scroll to top first
    if (isWindow) {
        window.scrollTo(0, 0);
        console.log('Using Window scroll');
    } else {
        scrollContainer.scrollTop = 0;
        console.log('Using Container scroll:', scrollContainer);
    }

    await waitForDOMStability(1000, 300);

    const viewportHeight = window.innerHeight;
    // Scroll by 80% of viewport to create 20% overlap between frames
    const scrollStep = Math.floor(viewportHeight * 0.8);
    let currentScrollPosition = 0;
    let frameIndex = 0;

    // Helper functions for the active container
    const getScrollTop = () => isWindow ? window.scrollY : scrollContainer.scrollTop;
    const getScrollHeight = () => isWindow ? Math.max(
        document.body.scrollHeight, document.body.offsetHeight,
        document.documentElement.clientHeight, document.documentElement.scrollHeight, document.documentElement.offsetHeight
    ) : scrollContainer.scrollHeight;

    const setScrollTop = (y) => {
        if (isWindow) window.scrollTo(0, y);
        else scrollContainer.scrollTop = y;
    };

    console.log(`Starting scroll capture. Viewport: ${viewportHeight}px, Step: ${scrollStep}px (20% overlap)`);

    // Initial delay to ensure we don't hit rate limit on first capture
    await new Promise(resolve => setTimeout(resolve, 500));

    while (true) {
        const totalHeight = getScrollHeight();
        // Calculate max scroll position (scrollable distance)
        // For window: totalHeight - viewport
        // For container: scrollHeight - clientHeight
        const maxScroll = isWindow ?
            (totalHeight - window.innerHeight) :
            (scrollContainer.scrollHeight - scrollContainer.clientHeight);

        console.log(`Frame ${frameIndex}: scrollY=${currentScrollPosition}, max=${maxScroll}, viewportHeight=${viewportHeight}`);

        // Capture current viewport
        const captureResult = await new Promise((resolve) => {
            chrome.runtime.sendMessage({
                action: 'captureFrame',
                data: {
                    scrollY: currentScrollPosition,
                    viewportHeight: viewportHeight,
                    index: frameIndex
                }
            }, resolve);
        });

        if (!captureResult.success) {
            throw new Error('Failed to capture frame: ' + captureResult.error);
        }

        console.log(`✓ Captured frame ${frameIndex}`);

        frameIndex++;

        // IMPORTANT: Throttle to respect Chrome's MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND quota
        // Chrome has a STRICT limit - we need 1 second between captures to be safe
        await new Promise(resolve => setTimeout(resolve, 1000));

        // Check if we've reached the bottom
        // Important: Check AFTER capturing, not before
        if (currentScrollPosition >= maxScroll - 10) {  // -10 for small rounding errors
            console.log('Reached bottom of page');
            break;
        }

        // Scroll down
        const nextScrollPosition = Math.min(
            currentScrollPosition + scrollStep,
            maxScroll
        );

        console.log(`Scrolling from ${currentScrollPosition} to ${nextScrollPosition}`);
        setScrollTop(nextScrollPosition);

        // Wait for DOM to stabilize (critical for virtual scrolling)
        await waitForDOMStability(5000, 300);

        // Update position (might have changed due to dynamic content)
        const previousPosition = currentScrollPosition;
        currentScrollPosition = getScrollTop();

        console.log(`After scroll: actualScrollY=${currentScrollPosition}`);

        // Safety check: if we haven't moved, break to avoid infinite loop
        if (Math.abs(currentScrollPosition - previousPosition) < 5 && frameIndex > 1) {
            console.log('Scroll position unchanged, stopping');
            break;
        }

        // Safety limit: prevent infinite loops
        if (frameIndex > 100) {
            console.log('Safety limit reached (100 frames), stopping');
            break;
        }
    }

    console.log(`Captured ${frameIndex} frames total`);
}

// ============================================
// CRITICAL: DOM Stability Detection
// ============================================

/**
 * Waits for the DOM to stop mutating
 * This is essential for virtual scrolling where elements are added/removed dynamically
 * 
 * @param {number} maxTimeout - Maximum time to wait (ms)
 * @param {number} stabilityDelay - Time of no mutations to consider stable (ms)
 * @returns {Promise<void>}
 */
function waitForDOMStability(maxTimeout = 5000, stabilityDelay = 300) {
    return new Promise((resolve) => {
        let stabilityTimer = null;
        let maxTimer = null;
        let observer = null;

        const cleanup = () => {
            if (observer) observer.disconnect();
            if (stabilityTimer) clearTimeout(stabilityTimer);
            if (maxTimer) clearTimeout(maxTimer);
        };

        const onStable = () => {
            cleanup();
            resolve();
        };

        // Reset stability timer on any mutation
        const resetStabilityTimer = () => {
            if (stabilityTimer) clearTimeout(stabilityTimer);
            stabilityTimer = setTimeout(onStable, stabilityDelay);
        };

        // Create MutationObserver
        observer = new MutationObserver((mutations) => {
            // Only reset if there are significant mutations
            const significantMutation = mutations.some(mutation =>
                mutation.type === 'childList' && (mutation.addedNodes.length > 0 || mutation.removedNodes.length > 0)
            );

            if (significantMutation) {
                resetStabilityTimer();
            }
        });

        // Observe the entire document
        observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: false, // Ignore attribute changes to reduce noise
            characterData: false
        });

        // Start initial stability timer
        resetStabilityTimer();

        // Set maximum timeout as fallback
        maxTimer = setTimeout(() => {
            console.log('DOM stability max timeout reached');
            onStable();
        }, maxTimeout);
    });
}

// ============================================
// Selection Mode (Bonus Feature)
// ============================================

function startSelectionMode() {
    // Create overlay for selection
    const overlay = document.createElement('div');
    overlay.id = 'screenshot-selection-overlay';
    overlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.3);
    cursor: crosshair;
    z-index: 999999;
  `;

    const selectionBox = document.createElement('div');
    selectionBox.style.cssText = `
    position: absolute;
    border: 2px dashed #4facfe;
    background: rgba(79, 172, 254, 0.1);
    pointer-events: none;
  `;
    overlay.appendChild(selectionBox);

    let startX, startY, isDrawing = false;

    overlay.addEventListener('mousedown', (e) => {
        isDrawing = true;
        startX = e.clientX;
        startY = e.clientY;
        selectionBox.style.left = startX + 'px';
        selectionBox.style.top = startY + 'px';
        selectionBox.style.width = '0px';
        selectionBox.style.height = '0px';
    });

    overlay.addEventListener('mousemove', (e) => {
        if (!isDrawing) return;

        const currentX = e.clientX;
        const currentY = e.clientY;

        const width = Math.abs(currentX - startX);
        const height = Math.abs(currentY - startY);
        const left = Math.min(startX, currentX);
        const top = Math.min(startY, currentY);

        selectionBox.style.left = left + 'px';
        selectionBox.style.top = top + 'px';
        selectionBox.style.width = width + 'px';
        selectionBox.style.height = height + 'px';
    });

    overlay.addEventListener('mouseup', async (e) => {
        if (!isDrawing) return;
        isDrawing = false;

        const rect = selectionBox.getBoundingClientRect();

        // Remove overlay
        overlay.remove();

        // Capture and crop (simplified - would need canvas processing)
        chrome.runtime.sendMessage({
            action: 'captureVisible',
            crop: {
                x: rect.left,
                y: rect.top,
                width: rect.width,
                height: rect.height
            }
        });
    });

    document.body.appendChild(overlay);
}
