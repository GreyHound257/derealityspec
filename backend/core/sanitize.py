import re
from typing import Optional
from urllib.parse import urlparse
import xml.etree.ElementTree as StdET
import defusedxml.ElementTree as SafeET
import nh3

ALLOWED_HTML_TAGS = {
    "a", "abbr", "b", "blockquote", "br", "caption", "code", "div", "em",
    "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "img", "li", "ol",
    "p", "pre", "s", "small", "span", "strong", "sub", "sup", "table",
    "tbody", "td", "tfoot", "th", "thead", "tr", "u", "ul",
}

ALLOWED_HTML_ATTRS = {
    "*": {"class", "id", "title", "dir", "lang"},
    "a": {"href", "target"},
    "img": {"src", "alt", "width", "height", "loading"},
    "td": {"colspan", "rowspan", "align"},
    "th": {"colspan", "rowspan", "align", "scope"},
    "table": {"border", "cellpadding", "cellspacing"},
}

ALLOWED_URL_SCHEMES = {"http", "https", "mailto", "tel"}


def sanitize_html(raw_html: Optional[str]) -> str:
    """Strict allowlist HTML sanitization blocking scripts, iframes, event handlers, and javascript: URIs."""
    if not raw_html:
        return ""
    return nh3.clean(
        raw_html,
        tags=ALLOWED_HTML_TAGS,
        attributes=ALLOWED_HTML_ATTRS,
        url_schemes=ALLOWED_URL_SCHEMES,
        link_rel="noopener noreferrer",
        strip_comments=True,
    )


def sanitize_safe_url(raw_url: Optional[str], allow_relative: bool = True) -> Optional[str]:
    """Validate URL scheme against http/https (or internal '/' path), rejecting XSS/protocol-relative schemes."""
    if raw_url is None:
        return None
    cleaned = raw_url.strip()
    if not cleaned:
        return None
    if any(ord(c) < 32 for c in cleaned):
        return None
    if cleaned.startswith("//"):
        return None
    if cleaned.startswith("/"):
        return cleaned if allow_relative else None
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() in {"http", "https"} and parsed.netloc:
        return cleaned
    return None


ALLOWED_SVG_TAGS = {
    "svg", "g", "path", "rect", "polygon", "polyline", "circle", "ellipse",
    "line", "text", "tspan", "title", "desc", "defs", "lineargradient",
    "radialgradient", "stop", "clippath",
}

ALLOWED_SVG_ATTRS = {
    "id", "class", "viewbox", "width", "height", "xmlns", "fill", "fill-opacity",
    "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap",
    "stroke-linejoin", "stroke-dasharray", "opacity", "d", "points", "x", "y",
    "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "transform",
    "text-anchor", "dominant-baseline", "font-size", "font-weight",
    "font-family", "offset", "stop-color", "stop-opacity", "clip-path",
    "preserveaspectratio",
}

DANGEROUS_CSS_RE = re.compile(r"(javascript:|vbscript:|expression\s*\(|@import|url\s*\()", re.IGNORECASE)


def sanitize_svg(raw_svg: str) -> str:
    """Parse and strictly sanitize an SVG document using defusedxml, blocking XSS vectors."""
    if not raw_svg or not raw_svg.strip():
        raise ValueError("Empty SVG content.")
    try:
        root = SafeET.fromstring(raw_svg.encode("utf-8"))
    except Exception as exc:
        raise ValueError(f"Invalid or unsafe XML/SVG payload: {exc}") from exc

    root_tag = root.tag.split("}")[-1].lower()
    if root_tag != "svg":
        raise ValueError("Root XML element must be <svg>.")

    def _clean_elem(elem: StdET.Element) -> None:
        elem.tag = elem.tag.split("}")[-1]
        # Clean attributes on this element
        new_attrib: dict[str, str] = {}
        for raw_k, raw_v in list(elem.attrib.items()):
            k = raw_k.split("}")[-1]
            kl = k.lower()
            if kl.startswith("on"):
                continue
            if kl not in ALLOWED_SVG_ATTRS:
                continue
            val = (raw_v or "").strip()
            if DANGEROUS_CSS_RE.search(val):
                continue
            if kl in {"clip-path"} and not re.fullmatch(r"url\(#[-a-zA-Z0-9_]+\)", val):
                continue
            new_attrib[k] = val
        elem.attrib = new_attrib

        kept_children: list[StdET.Element] = []
        for child in list(elem):
            child_tag = child.tag.split("}")[-1].lower()
            if child_tag not in ALLOWED_SVG_TAGS:
                continue
            _clean_elem(child)
            kept_children.append(child)
        elem[:] = kept_children

    _clean_elem(root)
    if "xmlns" not in root.attrib:
        root.attrib["xmlns"] = "http://www.w3.org/2000/svg"
    return StdET.tostring(root, encoding="unicode")
