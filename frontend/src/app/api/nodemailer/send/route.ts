import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";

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

    const info = await transporter.sendMail({
      from: fromAddress,
      to: rawTo.trim(),
      subject,
      html,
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
