#!/bin/bash

# Create icons directory
mkdir -p icons

# Copy icon to all three required sizes
cp /Users/zhangshicheng/.gemini/antigravity/brain/2f31f059-630a-4960-996a-0eae4db2f587/extension_icon_128_1770867313773.png icons/icon16.png
cp /Users/zhangshicheng/.gemini/antigravity/brain/2f31f059-630a-4960-996a-0eae4db2f587/extension_icon_128_1770867313773.png icons/icon48.png
cp /Users/zhangshicheng/.gemini/antigravity/brain/2f31f059-630a-4960-996a-0eae4db2f587/extension_icon_128_1770867313773.png icons/icon128.png

# Verify
ls -la icons/

echo "Icon setup complete!"
