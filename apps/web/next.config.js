/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  // Docker builds set SKIP_DOCKER_TYPECHECK=1 — the remote builder spends
  // ~30min in `next build`'s tsc phase, while `pnpm check-types` (tsgo)
  // already gates locally in ~5s. Local `next build` still typechecks.
  typescript: {
    ignoreBuildErrors: process.env.SKIP_DOCKER_TYPECHECK === '1',
  },
  // Keep optional native packages out of Next.js route bundles when present.
  serverExternalPackages: ['@open-wallet-standard/core'],
  transpilePackages: [
    '@repo/ipfs-client',
    '@onpoint/shared-types',
    '@repo/ai-client',
    '@repo/shared-ui',
    '@repo/ui',
    '@repo/blockchain-client'
  ],
  images: {
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    formats: ['image/webp'],
    // NOTE: this file previously declared `images` twice — the second key
    // silently overwrote the first, dropping WebP + deviceSizes site-wide.
    // Remote images (R2, API host) optimize through Next; data:/blob: URLs
    // stay unoptimized (see SafeImage.isOptimizableImageSrc).
    remotePatterns: [
      { protocol: 'https', hostname: 'api.onpoint.famile.xyz' },
      { protocol: 'https', hostname: '**.r2.dev' },
    ],
  },
  experimental: {
    agentUpgrade: 'security',
    prefetchInlining: true,
    appNewScrollHandler: true,
    // Cap static-generation workers: multiple workers each holding a 6GB heap
    // cap OOMs the shared remote builder (SIGKILL 137 during page data).
    cpus: 1,
  },
  turbopack: {
    resolveAlias: {
      'pino-pretty': './lib/shims/empty-module.ts',
      '@react-native-async-storage/async-storage': './lib/shims/empty-module.ts',
    },
  },
  // Add a webpack configuration to polyfill indexedDB in server environments
  webpack: (config, { isServer }) => {
    if (isServer) {
      // Polyfill indexedDB for server-side rendering
      config.resolve.fallback = {
        ...config.resolve.fallback,
        indexedDB: false,
        IDBKeyRange: false,
      };
    }
    
    // Alias missing modules for MetaMask/WalletConnect
    config.resolve.alias = {
      ...config.resolve.alias,
      'pino-pretty': false,
      '@react-native-async-storage/async-storage': false,
    };

    return config;
  },
  async rewrites() {
    const hetzner = process.env.NEXT_PUBLIC_AGENT_API_URL;
    if (!hetzner) return [];
    return [
      // Routes fully implemented on Hetzner — files deleted from Next.js
      { source: '/api/ai/virtual-tryon', destination: `${hetzner}/api/ai/virtual-tryon` },
      { source: '/api/ai/analyze-person', destination: `${hetzner}/api/ai/analyze-person` },
      { source: '/api/ai/venice-analyze', destination: `${hetzner}/api/ai/venice-analyze` },
      { source: '/api/ai/agent', destination: `${hetzner}/api/ai/agent` },
      { source: '/api/agent/catalog', destination: `${hetzner}/api/agent/catalog` },
      { source: '/api/agent/curated-shop', destination: `${hetzner}/api/agent/curated-shop` },
      { source: '/api/agent/heartbeat', destination: `${hetzner}/api/agent/heartbeat` },
      { source: '/api/agent/dashboard', destination: `${hetzner}/api/agent/dashboard` },
      { source: '/api/agent/identity', destination: `${hetzner}/api/agent/identity` },
      { source: '/api/market-intelligence/search', destination: `${hetzner}/api/market-intelligence/search` },
      { source: '/api/runway/:path*', destination: `${hetzner}/api/runway/:path*` },
      // Runway share-card PNGs are served at /runway/card/ on the API host.
      { source: '/runway/card/:path*', destination: `${hetzner}/runway/card/:path*` },
      { source: '/api/curator/:slug/storefront', destination: `${hetzner}/api/curator/:slug/storefront` },
      // Prava agent checkout (ADR 0017) — public-facing endpoints proxied to the API.
      { source: '/prava/search', destination: `${hetzner}/prava/search` },
      { source: '/prava/order', destination: `${hetzner}/prava/order` },
      { source: '/prava/order/:id', destination: `${hetzner}/prava/order/:id` },
      { source: '/prava/order/:id/try-on', destination: `${hetzner}/prava/order/:id/try-on` },
      { source: '/prava/order/:id/session', destination: `${hetzner}/prava/order/:id/session` },
      { source: '/prava/order/:id/poll', destination: `${hetzner}/prava/order/:id/poll` },
      { source: '/prava/order/:id/approve', destination: `${hetzner}/prava/order/:id/approve` },
      { source: '/prava/order/:id/checkout', destination: `${hetzner}/prava/order/:id/checkout` },
      { source: '/prava/orders/recent', destination: `${hetzner}/prava/orders/recent` },
      { source: '/linq/health', destination: `${hetzner}/linq/health` },
      { source: '/linq/mission/:id', destination: `${hetzner}/linq/mission/:id` },
    ];
  },
  async headers() {
    const headers = [];
    const tokens = [];
    if (process.env.ORIGIN_TRIAL_TOKEN) tokens.push(process.env.ORIGIN_TRIAL_TOKEN);
    if (process.env.ORIGIN_TRIAL_TOKENS) {
      process.env.ORIGIN_TRIAL_TOKENS.split(',').map(t => t.trim()).filter(Boolean).forEach(t => tokens.push(t));
    }

    if (tokens.length > 0) {
      headers.push({
        source: '/:path*',
        headers: tokens.map((token) => ({ key: 'Origin-Trial', value: token })),
      });
    }
    return headers;
  },
  async redirects() {
    // PHASE1_AUDIT: kill collage/style playgrounds; keep Lab as power surface.
    return [
      { source: '/style', destination: '/lab?tab=try-on', permanent: true },
      { source: '/style/:path*', destination: '/lab?tab=try-on', permanent: true },
      { source: '/collage', destination: '/lab?tab=try-on', permanent: true },
      { source: '/collage/:path*', destination: '/lab?tab=try-on', permanent: true },
      { source: '/social', destination: '/curators', permanent: true },
      { source: '/social/:path*', destination: '/curators', permanent: true },
      { source: '/guides/agents', destination: '/developers', permanent: true },
      // Pricing model is pay-per-use; the legacy subscription page is dead.
      { source: '/account/subscription', destination: '/pricing', permanent: true },
      { source: '/account/subscription/:path*', destination: '/pricing', permanent: true },
      // The lab flattened to one surface: these slugs used to name a tab, and
      // the panel they opened is now a disclosure on the fitting room. Here
      // rather than in the page's permanentRedirect() because /lab/* renders
      // inside the consumer layout, whose shell flushes before the page runs —
      // Next then degrades the 308 to a 200 + <meta http-equiv="refresh">.
      // A config entry is matched by the router before rendering, so the status
      // is really permanent. The hash is read client-side and opens the panel.
      { source: '/lab/stylist', destination: '/lab/try-on#ask-stylist', permanent: true },
      { source: '/lab/saved', destination: '/lab/try-on#your-try-ons', permanent: true },
      { source: '/lab/settings', destination: '/lab/try-on#settings', permanent: true },
      { source: '/lab/dashboard', destination: '/lab/try-on', permanent: true },
      { source: '/lab/shop', destination: '/shop', permanent: true },
      // The design-system demo page was 337 lines of mock inventory with
      // hardcoded ratings and try-on counts — the worst honest-metrics surface
      // in the app, and the sitemap published it. Here rather than in a page
      // calling permanentRedirect(): a synchronous redirect during static
      // generation prerenders Next's error shell as a 200, which a crawler
      // reads as the page still existing. A config entry is a real 308.
      { source: '/style-guide', destination: '/about', permanent: true },
      { source: '/runway/tiktok', destination: '/runway?src=tiktok&camp=breakthefeed&creative=comment-example', permanent: false },
      // Pricing folded into /developers — agents, not consumers, are the
      // audience (consumers never see prices).
      { source: '/pricing', destination: '/developers#pricing', permanent: true },
    ];
  },
};

export default nextConfig;
