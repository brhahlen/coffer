import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Coffer',
    short_name: 'Coffer',
    description: 'Self-hosted personal and household finances',
    start_url: '/',
    display: 'standalone',
    background_color: '#f8fafc',
    theme_color: '#047857',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
