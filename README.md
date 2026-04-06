# 媒體文件服務器 (Media File Server)

A Node.js file server for browsing image galleries and watching videos in various formats.

## Features

- 📁 **Directory browsing** — navigate folders with breadcrumb navigation
- 🖼️ **Image gallery** — grid view with lightbox viewer, keyboard navigation (←/→/Esc)
- 🎬 **Video player** — HTML5 player with HTTP range-request support for smooth seeking; graceful download fallback for unsupported formats
- 🔄 **Grid / List view toggle** — switch between grid and list layouts
- 🔒 **Security** — path traversal protection; in-memory rate limiter (300 req/min/IP)

## Supported formats

| Type | Extensions |
|------|-----------|
| Images | jpg, jpeg, png, gif, webp, bmp, svg, tiff, heic, avif … |
| Videos | mp4, webm, mkv, avi, mov, wmv, flv, m4v, ts, 3gp … |

## Screenshots

| Home | Image Gallery | Video Player |
|------|--------------|--------------|
| ![Home](https://github.com/user-attachments/assets/4b662e37-36f2-48f1-a2fa-457dace75fa0) | ![Gallery](https://github.com/user-attachments/assets/45d40167-ef02-4d23-bbcb-f0f7e67a9f0c) | ![Video](https://github.com/user-attachments/assets/675751f4-988d-4387-aea1-14f5354dbbaf) |

## Quick start

```bash
npm install

# Serve files from the current directory
npm start

# Serve files from a custom directory
MEDIA_ROOT=/path/to/your/media PORT=3000 npm start
```

Then open <http://localhost:3000> in your browser.

## Environment variables

| Variable | Default | Description |
|----------|---------|-------------|
| `MEDIA_ROOT` | current working directory | Root directory to expose |
| `PORT` | `3000` | HTTP port |

## Running tests

```bash
npm test
```
