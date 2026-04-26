import withPWAInit from '@ducanh2912/next-pwa';

const withPWA = withPWAInit({
  dest: 'public',
  register: true,
  skipWaiting: true,
  workboxOptions: {
    runtimeCaching: [
      {
        urlPattern: /^https:\/\/api\.maptiler\.com\/.*/i,
        handler: 'CacheFirst',
        options: {
          cacheName: 'maptiler-tiles',
          expiration: { maxEntries: 5000, maxAgeSeconds: 60 * 60 * 24 * 30 },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      {
        urlPattern: /^https:\/\/api\.tomtom\.com\/traffic\/.*/i,
        handler: 'NetworkFirst',
        options: {
          cacheName: 'tomtom-traffic',
          expiration: { maxEntries: 50, maxAgeSeconds: 60 * 5 },
        },
      },
    ],
  },
});

export default withPWA({});
