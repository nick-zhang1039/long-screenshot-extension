import urllib.request
import os

url = 'https://unpkg.com/jszip@3.10.1/dist/jszip.min.js'
dest = 'libs/jszip.min.js'

print(f"Downloading {url} to {dest}...")
try:
    if not os.path.exists('libs'):
        os.makedirs('libs')
    urllib.request.urlretrieve(url, dest)
    if os.path.exists(dest):
        size = os.path.getsize(dest)
        print(f"Success! File size: {size} bytes")
    else:
        print("Error: File not found after download attempt.")
except Exception as e:
    print(f"Error downloading: {e}")
