export default function manifest() {
  return {
    name: 'Eventrix',
    short_name: 'Eventrix',
    description: 'Event registration, portal and event-day tools',
    start_url: '/',
    display: 'standalone',
    background_color: '#f6f3ec',
    theme_color: '#4f46e5',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
