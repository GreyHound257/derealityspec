import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";

const MAX_INLINE_IMAGES = 4;
const MAX_INLINE_IMAGE_BYTES = 2 * 1024 * 1024;

function normalizeBackendOrigin(raw?: string): string {
  let url = (raw || "").trim().replace(/^['"]|['"]$/g, "").replace(/\/+$/, "");
  if (!url) return "http://127.0.0.1:8000";
  if (!/^https?:\/\//i.test(url)) {
    const isLocal = url.startsWith("localhost") || url.startsWith("127.0.0.1");
    url = `${isLocal ? "http" : "https"}://${url}`;
  }
  return url;
}

async function resolveInlineBrandImages(htmlInput: string): Promise<{
  html: string;
  attachments: { filename: string; content: Buffer; contentType: string; cid: string }[];
}> {
  if (!htmlInput || !htmlInput.includes("<img")) {
    return { html: htmlInput, attachments: [] };
  }

  const regex = /src=(["'])(\/(?:images|uploads|api\/v1\/storage\/drive)\/[^"']+)\1/gi;
  const matches = Array.from(htmlInput.matchAll(regex));
  if (matches.length === 0) {
    return { html: htmlInput, attachments: [] };
  }

  const uniquePaths = Array.from(new Set(matches.map((m) => m[2]))).slice(0, MAX_INLINE_IMAGES);
  const cidMap = new Map<string, string>();
  const attachments: { filename: string; content: Buffer; contentType: string; cid: string }[] = [];
  const publicRoot = path.resolve(process.cwd(), "public");
  const backendOrigin = normalizeBackendOrigin(process.env.BACKEND_INTERNAL_URL);

  for (let i = 0; i < uniquePaths.length; i++) {
    const relUrl = uniquePaths[i];
    if (
      relUrl.includes("..") ||
      relUrl.includes("\\") ||
      relUrl.includes("?") ||
      relUrl.toLowerCase().includes("receipts")
    ) {
      continue;
    }
    try {
      let buf: Buffer | null = null;
      let contentType = "image/png";
      let filename = `brand-asset-${i + 1}.png`;

      if (relUrl.startsWith("/images/")) {
        const resolved = path.resolve(publicRoot, relUrl.slice(1));
        if (!resolved.startsWith(publicRoot + path.sep)) continue;
        const stat = await fs.stat(resolved);
        if (!stat.isFile() || stat.size > MAX_INLINE_IMAGE_BYTES) continue;
        buf = await fs.readFile(resolved);
        const ext = path.extname(resolved).toLowerCase();
        contentType =
          ext === ".jpg" || ext === ".jpeg"
            ? "image/jpeg"
            : ext === ".webp"
            ? "image/webp"
            : ext === ".gif"
            ? "image/gif"
            : "image/png";
        filename = path.basename(resolved);
      } else {
        const resp = await fetch(`${backendOrigin}${relUrl}`, {
          signal: AbortSignal.timeout(5000),
        });
        if (!resp.ok) continue;
        const ctype = (resp.headers.get("content-type") || "").toLowerCase();
        if (!ctype.startsWith("image/") || ctype.includes("svg")) continue;
        const arr = await resp.arrayBuffer();
        if (arr.byteLength === 0 || arr.byteLength > MAX_INLINE_IMAGE_BYTES) continue;
        buf = Buffer.from(arr);
        contentType = ctype.split(";")[0].trim();
        const ext = contentType.split("/")[1] || "png";
        filename = `brand-asset-${i + 1}.${ext}`;
      }

      if (buf) {
        const cid = `drs-brand-${i + 1}@derealityspec`;
        cidMap.set(relUrl, cid);
        attachments.push({ filename, content: buf, contentType, cid });
      }
    } catch {
      // Leave src untouched if asset cannot be embedded
    }
  }

  if (cidMap.size === 0) {
    return { html: htmlInput, attachments: [] };
  }

  const rewrittenHtml = htmlInput.replace(regex, (full, quote, relUrl) => {
    const cid = cidMap.get(relUrl);
    return cid ? `src=${quote}cid:${cid}${quote}` : full;
  });

  return { html: rewrittenHtml, attachments };
}

function buildTransporter() {
  const host = (process.env.SMTP_HOST || "smtp.gmail.com").trim();
  const port = Number(process.env.SMTP_PORT || "587");
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? process.env.SMTP_SECURE === "true"
      : port === 465;
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || "").trim();

  if (!user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });
}

function timingSafeBearerMatch(authHeader: string, expectedKey: string): boolean {
  const expected = `Bearer ${expectedKey}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET() {
  const configured = Boolean(
    process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()
  );
  return NextResponse.json({
    service: "nodemailer",
    configured,
  });
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = (process.env.NODEMAILER_API_KEY || "").trim();
    const isProd = process.env.NODE_ENV === "production";
    if (!apiKey && isProd) {
      return NextResponse.json(
        { detail: "Mail relay key is not configured on the server." },
        { status: 503 }
      );
    }
    if (apiKey) {
      const auth = req.headers.get("authorization") || "";
      if (!timingSafeBearerMatch(auth, apiKey)) {
        return NextResponse.json({ detail: "Unauthorized Nodemailer key" }, { status: 401 });
      }
    }

    const body = await req.json();
    const rawTo = body?.to;
    const subject = typeof body?.subject === "string" ? body.subject.replace(/[\r\n]+/g, " ").trim() : "";
    const html = typeof (body?.html || body?.text) === "string" ? (body?.html || body?.text) : "";

    if (!rawTo || !subject || typeof rawTo !== "string" || /[\r\n]/.test(rawTo)) {
      return NextResponse.json(
        { detail: "Missing or invalid required fields: to, subject" },
        { status: 400 }
      );
    }

    const transporter = buildTransporter();
    if (!transporter) {
      return NextResponse.json(
        {
          detail:
            "SMTP credentials missing. Configure SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS on the server.",
        },
        { status: 400 }
      );
    }

    const fromAddress =
      (process.env.SMTP_FROM || "").trim() ||
      `"De Reality Spec Ltd." <${process.env.SMTP_USER!.trim()}>`;

    const { html: preparedHtml, attachments } = await resolveInlineBrandImages(html);

    const info = await transporter.sendMail({
      from: fromAddress,
      to: rawTo.trim(),
      subject,
      html: preparedHtml,
      ...(attachments.length > 0 ? { attachments } : {}),
    });

    return NextResponse.json({
      ok: true,
      messageId: info.messageId,
      accepted: info.accepted,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Nodemailer dispatch error";
    return NextResponse.json({ detail: message }, { status: 500 });
  }
}
