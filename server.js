'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const mime = require('mime-types');

const app = express();
const PORT = process.env.PORT || 3000;

// Root directory to serve files from — configurable via env var MEDIA_ROOT
const MEDIA_ROOT = path.resolve(process.env.MEDIA_ROOT || process.cwd());

// ── Simple in-memory rate limiter ─────────────────────────────────────────────

const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX = 300;             // requests per window per IP

const rateLimitMap = new Map();

function rateLimit(req, res, next) {
  const ip = req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  let entry = rateLimitMap.get(ip);

  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    entry = { windowStart: now, count: 0 };
    rateLimitMap.set(ip, entry);
  }

  entry.count += 1;

  if (entry.count > RATE_LIMIT_MAX) {
    return res.status(429).json({ error: 'Too many requests' });
  }

  next();
}

// Periodically clean up stale rate-limit entries to avoid memory growth
setInterval(() => {
  const cutoff = Date.now() - RATE_LIMIT_WINDOW_MS;
  for (const [ip, entry] of rateLimitMap) {
    if (entry.windowStart < cutoff) rateLimitMap.delete(ip);
  }
}, RATE_LIMIT_WINDOW_MS);

// ── File-type helpers ─────────────────────────────────────────────────────────

const IMAGE_EXTS = new Set([
  '.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.svg',
  '.tiff', '.tif', '.heic', '.heif', '.avif',
]);

const VIDEO_EXTS = new Set([
  '.mp4', '.webm', '.ogg', '.ogv', '.mkv', '.avi', '.mov',
  '.wmv', '.flv', '.m4v', '.ts', '.mts', '.m2ts', '.3gp', '.rmvb',
]);

function isImage(filename) {
  return IMAGE_EXTS.has(path.extname(filename).toLowerCase());
}

function isVideo(filename) {
  return VIDEO_EXTS.has(path.extname(filename).toLowerCase());
}

function fileType(filename) {
  if (isImage(filename)) return 'image';
  if (isVideo(filename)) return 'video';
  return 'other';
}

// ── Security helper ───────────────────────────────────────────────────────────

/**
 * Resolve `rel` relative to MEDIA_ROOT and verify it doesn't escape the root.
 * Returns the resolved absolute path or null when the path is unsafe.
 * Uses path.relative() for cross-platform robustness.
 */
function safePath(rel) {
  const resolved = path.resolve(MEDIA_ROOT, rel || '');
  const relative = path.relative(MEDIA_ROOT, resolved);
  // Reject paths that escape MEDIA_ROOT (start with '..' or are absolute)
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    return null;
  }
  return resolved;
}

// ── Static files (frontend) ───────────────────────────────────────────────────

app.use(express.static(path.join(__dirname, 'public')));

// ── API: list directory ───────────────────────────────────────────────────────

app.get('/api/files', rateLimit, (req, res) => {
  const rel = req.query.path || '';
  const absPath = safePath(rel);

  if (!absPath) {
    return res.status(400).json({ error: 'Invalid path' });
  }

  fs.stat(absPath, (err, stat) => {
    if (err) {
      return res.status(404).json({ error: 'Path not found' });
    }
    if (!stat.isDirectory()) {
      return res.status(400).json({ error: 'Not a directory' });
    }

    fs.readdir(absPath, { withFileTypes: true }, (err2, entries) => {
      if (err2) {
        return res.status(500).json({ error: 'Failed to read directory' });
      }

      const items = entries
        .filter((e) => !e.name.startsWith('.')) // hide hidden files
        .map((e) => {
          const entryRel = path.join(rel, e.name);
          if (e.isDirectory()) {
            return { name: e.name, path: entryRel, type: 'directory' };
          }
          return {
            name: e.name,
            path: entryRel,
            type: fileType(e.name),
            mimeType: mime.lookup(e.name) || 'application/octet-stream',
          };
        })
        .sort((a, b) => {
          // directories first, then alphabetical
          if (a.type === 'directory' && b.type !== 'directory') return -1;
          if (a.type !== 'directory' && b.type === 'directory') return 1;
          return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
        });

      res.json({
        path: rel,
        items,
      });
    });
  });
});

// ── API: stream / download a file ─────────────────────────────────────────────

app.get('/api/stream', rateLimit, (req, res) => {
  const rel = req.query.path || '';
  const absPath = safePath(rel);

  if (!absPath) {
    return res.status(400).json({ error: 'Invalid path' });
  }

  fs.stat(absPath, (err, stat) => {
    if (err || !stat.isFile()) {
      return res.status(404).json({ error: 'File not found' });
    }

    const mimeType = mime.lookup(absPath) || 'application/octet-stream';
    const fileSize = stat.size;
    const rangeHeader = req.headers.range;

    if (rangeHeader) {
      // Support HTTP range requests for video seeking
      const parts = rangeHeader.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

      if (start >= fileSize || end >= fileSize) {
        res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
        return;
      }

      const chunkSize = end - start + 1;
      const fileStream = fs.createReadStream(absPath, { start, end });

      res.status(206).set({
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': mimeType,
      });

      fileStream.pipe(res);
    } else {
      res.set({
        'Content-Length': fileSize,
        'Content-Type': mimeType,
        'Accept-Ranges': 'bytes',
      });
      fs.createReadStream(absPath).pipe(res);
    }
  });
});

// ── Start ─────────────────────────────────────────────────────────────────────

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`File server running at http://localhost:${PORT}`);
    console.log(`Serving files from: ${MEDIA_ROOT}`);
  });
}

module.exports = { app, rateLimitMap, RATE_LIMIT_MAX }; // exported for tests
