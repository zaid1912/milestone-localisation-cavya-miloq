/**
 * Custom Express server for Miloq Frontend
 * Serves the built Vite app with proper CSP headers for iframe embedding
 */

import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Get port from environment or default to 8080
const PORT = process.env.PORT || 8080;

// Get allowed parent domains for iframe embedding
const ALLOWED_PARENT_DOMAINS = process.env.ALLOWED_PARENT_DOMAINS || 'https://cavya-ai.vercel.app http://localhost:3000 http://localhost:3001';

// Parse comma or space-separated domains
const allowedDomains = ALLOWED_PARENT_DOMAINS.split(/[\s,]+/).filter(Boolean);

console.log('🚀 Starting Miloq Frontend Server');
console.log('📋 Allowed parent domains for iframe embedding:', allowedDomains);

// Security headers middleware
app.use((req, res, next) => {
  // Allow iframe embedding from specified domains
  // Using frame-ancestors CSP directive (more modern than X-Frame-Options)
  const frameAncestors = allowedDomains.join(' ');

  res.setHeader(
    'Content-Security-Policy',
    `frame-ancestors ${frameAncestors}`
  );

  // Note: We intentionally don't set X-Frame-Options because it conflicts with CSP frame-ancestors
  // CSP frame-ancestors takes precedence in modern browsers

  // Other security headers
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  next();
});

// Serve static files from the dist directory
app.use(express.static(path.join(__dirname, 'dist'), {
  // Disable directory listing
  index: false,
  // Set cache control headers
  setHeaders: (res, filePath) => {
    // Cache static assets (JS, CSS, images) for 1 year
    if (filePath.match(/\.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$/)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  }
}));

// Handle client-side routing - serve index.html for all non-file routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ Miloq Frontend server running on port ${PORT}`);
  console.log(`🌐 Access at: http://localhost:${PORT}`);
  console.log(`🔒 Iframe embedding allowed from: ${frameAncestors}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('⚠️  SIGTERM signal received: closing HTTP server');
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('⚠️  SIGINT signal received: closing HTTP server');
  process.exit(0);
});
