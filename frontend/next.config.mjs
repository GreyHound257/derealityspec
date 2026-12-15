function normalizeBackendOrigin(raw) {
  let url = (raw || "").trim().replace(/^['"]|['"]$/g, "").replace(/\/+$/, "");
  if (!url) return "http://127.0.0.1:8000";
  if (!/^https?:\/\//i.test(url)) {
    const isLocal = url.startsWith("localhost") || url.startsWith("127.0.0.1");
    url = `${isLocal ? "http" : "https"}://${url}`;
  }
  return url;
}

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https: http:",
      "connect-src 'self' https: http:",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; "),
  },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  skipTrailingSlashRedirect: true,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: SECURITY_HEADERS,
      },
    ];
  },
  async rewrites() {
    const backendOrigin = normalizeBackendOrigin(process.env.BACKEND_INTERNAL_URL);
    return [
      {
        source: "/api/v1/:path*/",
        destination: `${backendOrigin}/api/v1/:path*/`,
      },
      {
        source: "/api/v1/:path*",
        destination: `${backendOrigin}/api/v1/:path*`,
      },
      {
        source: "/uploads/:path*",
        destination: `${backendOrigin}/uploads/:path*`,
      },
    ];
  },
};

export default nextConfig;
