// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://geniusgarage.org',
  // Astro's HTML compression drops the line break between text and a following link ("looking for<a").
  compressHTML: false,
  // The CSP (deploy/nginx.conf) allows no inline style: the stylesheet ships as a file, never as <style>.
  build: { inlineStylesheets: 'never' },
  vite: { plugins: [tailwindcss()] },
});
