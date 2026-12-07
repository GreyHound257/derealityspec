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

export async function GET() {
  const configured = Boolean(
    process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()
  );
  return NextResponse.json({
    service: "nodemailer",
    configured,
    smtp_host: process.env.SMTP_HOST || "smtp.gmail.com",
    smtp_port: Number(process.env.SMTP_PORT || "587"),
    from: process.env.SMTP_FROM || process.env.SMTP_USER || null,
  });
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = (process.env.NODEMAILER_API_KEY || "").trim();
    if (apiKey) {
      const auth = req.headers.get("authorization") || "";
      if (auth !== `Bearer ${apiKey}`) {
        return NextResponse.json({ detail: "Unauthorized Nodemailer key" }, { status: 401 });
      }
    }

    const body = await req.json();
    const to = body?.to;
    const subject = body?.subject;
    const html = body?.html || body?.text || "";

    if (!to || !subject) {
      return NextResponse.json(
        { detail: "Missing required fields: to, subject" },
        { status: 400 }
      );
    }

    const transporter = buildTransporter();
    if (!transporter) {
      return NextResponse.json(
        {
          detail:
            "SMTP credentials missing. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (and optional SMTP_FROM) in frontend/.env.local or Vercel Environment Variables.",
        },
        { status: 400 }
      );
    }

    const fromAddress =
      (process.env.SMTP_FROM || "").trim() ||
      `"De Reality Spec Ltd." <${process.env.SMTP_USER!.trim()}>`;

    const info = await transporter.sendMail({
      from: fromAddress,
      to,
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
