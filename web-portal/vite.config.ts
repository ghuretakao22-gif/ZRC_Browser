import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const gscToken = (process.env.GOOGLE_SITE_VERIFICATION || process.env.VITE_GOOGLE_SITE_VERIFICATION || '').trim();

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'inject-google-site-verification',
      transformIndexHtml(html) {
        if (!gscToken) return html;
        const safe = gscToken.replace(/"/g, '&quot;');
        return html.replace('</head>', `  <meta name="google-site-verification" content="${safe}" />\n  </head>`);
      },
    },
  ],
});
