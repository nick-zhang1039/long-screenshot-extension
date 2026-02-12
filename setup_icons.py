#!/usr/bin/env python3
import os
import shutil

# Get current directory
base_dir = "/Users/zhangshicheng/.gemini/antigravity/scratch/long-screenshot-extension"
icons_dir = os.path.join(base_dir, "icons")
source_icon = "/Users/zhangshicheng/.gemini/antigravity/brain/2f31f059-630a-4960-996a-0eae4db2f587/extension_icon_128_1770867313773.png"

print(f"Base directory: {base_dir}")
print(f"Icons directory: {icons_dir}")
print(f"Source icon: {source_icon}")

# Create icons directory
try:
    os.makedirs(icons_dir, exist_ok=True)
    print(f"✓ Created directory: {icons_dir}")
except Exception as e:
    print(f"✗ Failed to create directory: {e}")

# Check if source exists
if os.path.exists(source_icon):
    print(f"✓ Source icon exists")
else:
    print(f"✗ Source icon does not exist")
    exit(1)

# Copy to all three sizes
for size in ["16", "48", "128"]:
    dest = os.path.join(icons_dir, f"icon{size}.png")
    try:
        shutil.copy2(source_icon, dest)
        print(f"✓ Copied to icon{size}.png")
    except Exception as e:
        print(f"✗ Failed to copy icon{size}.png: {e}")

# Verify
if os.path.exists(icons_dir):
    files = os.listdir(icons_dir)
    print(f"\n✓ Icons directory contents: {files}")
else:
    print(f"\n✗ Icons directory not found!")

print("\nDone!")
