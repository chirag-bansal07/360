/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  outputFileTracingExcludes: { '/*': ['./data/**/*', './signup-code.txt'] }, // the projects of this computer are never part of a build
  // shared links are for the people they are sent to, not for search engines
  async headers() {
    const noIndex = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }, { key: 'Referrer-Policy', value: 'no-referrer' }];
    const safe = [
      { key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }, { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(self), xr-spatial-tracking=(self)' },
    ];
    // pages only: the picture routes under /api set a stricter rule of their own
    const pages = [{ key: 'Content-Security-Policy', value: "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'" }];
    return [{ source: '/:path*', headers: safe }, { source: '/((?!api/).*)', headers: pages }, { source: '/view/:path*', headers: noIndex }, { source: '/report/:path*', headers: noIndex }];
  },
};
export default nextConfig;
