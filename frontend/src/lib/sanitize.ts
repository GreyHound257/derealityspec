const ALLOWED_HTML_TAGS = new Set([
  "A", "ABBR", "B", "BLOCKQUOTE", "BR", "CAPTION", "CODE", "DIV", "EM",
  "H1", "H2", "H3", "H4", "H5", "H6", "HR", "I", "IMG", "LI", "OL",
  "P", "PRE", "S", "SMALL", "SPAN", "STRONG", "SUB", "SUP", "TABLE",
  "TBODY", "TD", "TFOOT", "TH", "THEAD", "TR", "U", "UL",
]);

const ALLOWED_SVG_TAGS = new Set([
  "svg", "g", "path", "rect", "polygon", "polyline", "circle", "ellipse",
  "line", "text", "tspan", "title", "desc", "defs", "linearGradient",
  "radialGradient", "stop", "clipPath",
]);

function isSafeUrl(url: string): boolean {
  const cleaned = url.trim();
  if (!cleaned) return false;
  if (cleaned.startsWith("/")) return !cleaned.startsWith("//");
  try {
    const parsed = new URL(cleaned, "https://derealityspec.local");
    return ["http:", "https:", "mailto:", "tel:"].includes(parsed.protocol);
  } catch {
    return false;
  }
}

export function sanitizeHtmlClient(rawHtml: string): string {
  if (!rawHtml) return "";
  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return rawHtml.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "");
  }
  const doc = new DOMParser().parseFromString(rawHtml, "text/html");
  const walk = (node: Element) => {
    for (const child of Array.from(node.children)) {
      if (!ALLOWED_HTML_TAGS.has(child.tagName)) {
        child.remove();
        continue;
      }
      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith("on") || name === "srcdoc" || name === "style") {
          child.removeAttribute(attr.name);
          continue;
        }
        if ((name === "href" || name === "src") && !isSafeUrl(attr.value)) {
          child.removeAttribute(attr.name);
          continue;
        }
      }
      if (child.tagName === "A" && child.getAttribute("target") === "_blank") {
        child.setAttribute("rel", "noopener noreferrer");
      }
      walk(child);
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}

export function sanitizeSvgClient(rawSvg: string): string {
  if (!rawSvg) return "";
  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return rawSvg.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "");
  }
  const doc = new DOMParser().parseFromString(rawSvg, "image/svg+xml");
  if (doc.querySelector("parsererror")) {
    return "";
  }
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== "svg") {
    return "";
  }
  const walk = (el: Element) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || /javascript:|vbscript:|expression\s*\(/i.test(attr.value)) {
        el.removeAttribute(attr.name);
      }
    }
    for (const child of Array.from(el.children)) {
      if (!ALLOWED_SVG_TAGS.has(child.tagName)) {
        child.remove();
        continue;
      }
      walk(child);
    }
  };
  walk(root);
  return new XMLSerializer().serializeToString(root);
}
