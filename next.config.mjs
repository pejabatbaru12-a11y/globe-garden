const nextConfig = {
  // GitHub Pages: static site only (no Node server, no API routes).
  output: 'export',
  // The site is served from https://<user>.github.io/globe-garden/ — every
  // generated asset URL must carry this prefix.
  basePath: process.env.NEXT_PUBLIC_BASE || '',
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
