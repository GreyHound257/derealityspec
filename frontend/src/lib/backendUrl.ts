export function normalizeBackendOrigin(raw?: string): string {
  let url = (raw || "").trim().replace(/^['"]|['"]$/g, "").replace(/\/+$/, "");
  if (!url) return "http://127.0.0.1:8000";
  if (!/^https?:\/\//i.test(url)) {
    const isLocal = url.startsWith("localhost") || url.startsWith("127.0.0.1");
    url = `${isLocal ? "http" : "https"}://${url}`;
  }
  return url;
}
