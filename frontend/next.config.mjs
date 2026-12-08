function normalizeBackendOrigin(raw) {
  let url = (raw || "").trim().replace(/^['"]|['"]$/g, "").replace(/\/+$/, "");
  if (!url) return "http://127.0.0.1:8000";
  if (!/^https?:\/\//i.test(url)) {
    const isLocal = url.startsWith("localhost") || url.startsWith("127.0.0.1");
    url = `${isLocal ? "http" : "https"}://${url}`;
  }
  return url;
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  skipTrailingSlashRedirect: true,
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
