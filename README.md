# Long Screenshot Pro - Chrome Extension

A powerful Chrome Extension for capturing full-page screenshots with advanced support for modern SPAs, virtual scrolling, and dynamic content.

## 🌟 Features

- **Capture Visible Area**: Quick screenshot of the current viewport
- **Capture Selection**: Draw a custom selection area to capture
- **Capture Entire Page**: Full-page screenshot with smart scrolling
  - ✅ Handles virtual scrolling (React Virtualized, infinite scroll)
  - ✅ DOM stability detection via MutationObserver
  - ✅ Hides fixed headers/footers during capture
  - ✅ Intelligent stitching of multiple frames

## 📸 How It Works

### The Smart Scrolling Algorithm

Unlike traditional screenshot tools, Long Screenshot Pro uses an advanced approach:

1. **Preparation**: Identifies and hides fixed/sticky elements to prevent duplication
2. **Incremental Scrolling**: Scrolls by viewport height instead of jumping to the bottom
3. **DOM Stability Detection**: Uses `MutationObserver` to wait for content to load
4. **Frame Capture**: Captures each viewport position as a separate frame
5. **Smart Stitching**: Combines all frames into a single seamless image

This approach ensures that:
- Virtual DOM elements (React Virtualized lists) are fully captured
- Lazy-loaded images have time to load
- Infinite scroll content is properly detected
- The final image is complete and artifact-free

## 🚀 Installation

### Load Unpacked Extension

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer mode** (toggle in top-right corner)
3. Click **Load unpacked**
4. Select the `long-screenshot-extension` directory
5. The extension icon should appear in your toolbar

## 📖 Usage

1. **Click the extension icon** in your toolbar
2. **Choose a capture mode**:
   - 📸 **Capture Visible**: Screenshot current viewport only
   - ✂️ **Capture Selection**: Draw a selection box
   - 📜 **Capture Entire Page**: Full-page capture with smart scrolling
3. **Wait for processing** (entire page may take a few seconds on long pages)
4. **The editor opens automatically** with your screenshot

## 🎨 Editor Features

- **Crop**: Click the crop button and draw a selection to crop
- **Draw**: Freehand drawing tool (red pen)
- **Save**: Download as PNG or JPG

## 🧪 Testing Recommendations

### Test on Different Page Types

1. **Static Pages**: Simple HTML pages (Wikipedia, blogs)
2. **Virtual Scrolling**: React Virtualized demos, Twitter feeds
3. **Infinite Scroll**: Reddit, Pinterest, social media feeds
4. **Heavy Dynamic Content**: Web apps with lots of lazy-loading

### Known Limitations

- Very long pages (>50,000px) may consume significant memory
- Some sites with aggressive anti-screenshot measures may not work
- Canvas size is limited by browser constraints

## 🛠️ Technical Details

### Key Technologies

- **Manifest V3**: Modern Chrome Extension API
- **MutationObserver**: DOM change detection
- **Canvas API**: Image stitching and editing
- **chrome.storage.local**: Large data storage
- **chrome.tabs.captureVisibleTab**: Screenshot capture

### File Structure

```
long-screenshot-extension/
├── manifest.json          # Extension configuration
├── popup.html/js/css      # Extension popup UI
├── background.js          # Service worker (orchestration)
├── content.js             # Page injection (scrolling & capture)
├── editor.html/js/css     # Screenshot editor
└── icons/                 # Extension icons
```

### The Critical Algorithm: waitForDOMStability()

Located in `content.js`, this function is the heart of the extension:

```javascript
function waitForDOMStability(maxTimeout = 5000, stabilityDelay = 300) {
  return new Promise((resolve) => {
    // Uses MutationObserver to detect when DOM stops changing
    // Only resolves after stabilityDelay ms of no mutations
    // Falls back to maxTimeout if page keeps mutating
  });
}
```

This ensures that dynamically loaded content (like virtual lists) is fully rendered before capture.

## 🐛 Troubleshooting

### Extension doesn't appear in toolbar
- Ensure it's enabled in `chrome://extensions/`
- Try reloading the extension

### Capture fails or hangs
- Check the browser console for errors (F12)
- Some pages may block screenshot APIs
- Try refreshing the page and capturing again

### Stitched image has gaps or overlaps
- This can happen on pages with very dynamic layouts
- Try adjusting the `scrollStep` in `content.js` (line 109)

## 📝 License

This extension is provided as-is for educational and personal use.

## 🙏 Credits

Built with ❤️ using Manifest V3 and modern web APIs.
