import html
import re
from typing import Any, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from core.sanitize import sanitize_html, sanitize_safe_url
from models.all import CmsSetting

DEFAULT_COMMISSION_TIERS = [{"tier": 1, "label": "Realtor", "pct": 10.0}]

HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")


def clean_hex_color(value: Optional[str], fallback: str) -> str:
    v = (value or "").strip()
    return v if HEX_COLOR_RE.match(v) else fallback


async def get_brand_settings(db: AsyncSession) -> dict[str, Any]:
    """Return active white-label company branding, bank vault, stationery, and commission defaults."""
    row = (await db.execute(select(CmsSetting).limit(1))).scalars().first()
    tiers = (
        row.default_commission_tiers_json
        if (row and isinstance(row.default_commission_tiers_json, list))
        else DEFAULT_COMMISSION_TIERS
    )
    return {
        "company_name": (row.company_name if row and row.company_name else "De Reality Spec Ltd."),
        "tagline": (row.tagline if row and row.tagline else "Real Estate | Investment | Property Development"),
        "contact_email": (row.contact_email if row and row.contact_email else "invest@derealityspec.com"),
        "contact_phone": (row.contact_phone if row and row.contact_phone else "+234 801 234 5678"),
        "office_address": (
            row.office_address
            if row and row.office_address
            else "14 Admiralty Way, Lekki Phase 1, Lagos, Nigeria"
        ),
        "logo_url": sanitize_safe_url(row.logo_url, allow_relative=True) if row and row.logo_url else None,
        "favicon_url": sanitize_safe_url(row.favicon_url, allow_relative=True) if row and row.favicon_url else None,
        "primary_color": clean_hex_color(row.primary_color if row else None, "#003366"),
        "accent_color": clean_hex_color(row.accent_color if row else None, "#DC2626"),
        "sidebar_color": clean_hex_color(row.sidebar_color if row else None, "#002244"),
        "referral_prefix": (
            re.sub(r"[^A-Z0-9]", "", (row.referral_prefix if row and row.referral_prefix else "DRS").upper())[:10]
            or "DRS"
        ),
        "currency_symbol": (row.currency_symbol if row and row.currency_symbol else "₦"),
        "currency_code": (row.currency_code if row and row.currency_code else "NGN"),
        "bank_name": (row.bank_name if row and row.bank_name else "Zenith Bank Plc"),
        "bank_account_name": (row.bank_account_name if row and row.bank_account_name else "De Reality Spec Ltd."),
        "bank_account_number": (row.bank_account_number if row and row.bank_account_number else "1017506001"),
        "secondary_bank_name": (row.secondary_bank_name if row else None),
        "secondary_bank_account_name": (row.secondary_bank_account_name if row else None),
        "secondary_bank_account_number": (row.secondary_bank_account_number if row else None),
        "letterhead_url": (
            sanitize_safe_url(row.letterhead_url, allow_relative=True) if row and row.letterhead_url else None
        ),
        "letterhead_mode": (
            row.letterhead_mode
            if row and row.letterhead_mode in {"none", "header_banner", "full_page_bg"}
            else "none"
        ),
        "letterhead_banner_align": (
            row.letterhead_banner_align
            if row and row.letterhead_banner_align in {"left", "center", "right", "full"}
            else "full"
        ),
        "letterhead_padding_top_mm": int(row.letterhead_padding_top_mm if row and row.letterhead_padding_top_mm is not None else 28),
        "letterhead_padding_bottom_mm": int(row.letterhead_padding_bottom_mm if row and row.letterhead_padding_bottom_mm is not None else 18),
        "letterhead_footer_text": (row.letterhead_footer_text if row else None),
        "email_banner_url": (
            sanitize_safe_url(row.email_banner_url, allow_relative=True) if row and row.email_banner_url else None
        ),
        "email_banner_mode": (
            row.email_banner_mode
            if row and row.email_banner_mode in {"brand_header", "banner_only", "banner_and_brand"}
            else "brand_header"
        ),
        "default_commission_tiers_json": tiers,
    }


def wrap_branded_email_html(
    brand: dict[str, Any],
    raw_body_html: str,
    badge_label: str = "Official Notice",
) -> str:
    """Wrap sanitized HTML body in an executive, responsive company-branded email template."""
    safe_inner = sanitize_html(raw_body_html)
    company = html.escape(brand.get("company_name") or "Real Estate Portal")
    tagline = html.escape(brand.get("tagline") or "")
    email = html.escape(brand.get("contact_email") or "")
    phone = html.escape(brand.get("contact_phone") or "")
    address = html.escape(brand.get("office_address") or "")
    primary = clean_hex_color(brand.get("primary_color"), "#003366")
    accent = clean_hex_color(brand.get("accent_color"), "#DC2626")
    badge = html.escape(badge_label)

    effective_logo = brand.get("logo_url") or "/images/logo-mark.png"
    logo_html = (
        f'<div style="display:inline-block;background:#ffffff;padding:5px 9px;border-radius:8px;margin-bottom:10px;">'
        f'<img src="{html.escape(effective_logo)}" alt="{company}" style="height:36px;max-width:150px;width:auto;object-fit:contain;display:block;" />'
        "</div>"
    )

    banner_url = brand.get("email_banner_url")
    banner_mode = brand.get("email_banner_mode") or "brand_header"

    brand_header_row = f"""          <tr>
            <td style="background:{primary};padding:20px 28px;border-bottom:4px solid {accent};">
              {logo_html}
              <div style="font-size:18px;font-weight:700;color:#ffffff;letter-spacing:-0.01em;">{company}</div>
              {f'<div style="font-size:12px;color:rgba(255,255,255,0.78);margin-top:3px;">{tagline}</div>' if tagline else ''}
            </td>
          </tr>"""

    if banner_url and banner_mode == "banner_only":
        email_header_rows = f"""          <tr>
            <td style="padding:0;background:{primary};border-bottom:4px solid {accent};">
              <img src="{html.escape(banner_url)}" alt="{company}" style="width:100%;max-width:600px;height:auto;display:block;" />
            </td>
          </tr>"""
    elif banner_url and banner_mode == "banner_and_brand":
        email_header_rows = f"""{brand_header_row}
          <tr>
            <td style="padding:0;border-bottom:1px solid #e5e7eb;">
              <img src="{html.escape(banner_url)}" alt="{company}" style="width:100%;max-width:600px;height:auto;display:block;" />
            </td>
          </tr>"""
    else:
        email_header_rows = brand_header_row

    return f"""<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:0;background-color:#f3f4f6;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2937;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f3f4f6;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e7eb;box-shadow:0 4px 18px rgba(0,0,0,0.05);">
{email_header_rows}
          <tr>
            <td style="padding:26px 28px 10px;">
              <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:#f3f4f6;color:{primary};font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;margin-bottom:14px;">{badge}</span>
              <div style="font-size:15px;line-height:1.68;color:#1f2937;">
                {safe_inner}
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 24px;background-color:#f9fafb;border-top:1px solid #e5e7eb;font-size:12px;line-height:1.6;color:#6b7280;">
              <strong style="color:#374151;">{company}</strong><br/>
              {f'{address}<br/>' if address else ''}
              {f'Email: <a href="mailto:{email}" style="color:{primary};text-decoration:none;">{email}</a>' if email else ''}
              {f' &nbsp;|&nbsp; Tel: {phone}' if phone else ''}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""


def render_letter_with_stationery(
    brand: dict[str, Any],
    rendered_body_html: str,
    terms_text: Optional[str] = None,
    reg_no: Optional[str] = None,
    date_str: Optional[str] = None,
) -> str:
    """Wrap sanitized legal letter content in an executive A4 stationery frame (or uploaded company letterhead)."""
    company = html.escape(brand.get("company_name") or "Real Estate Portal")
    tagline = html.escape(brand.get("tagline") or "")
    email = html.escape(brand.get("contact_email") or "")
    phone = html.escape(brand.get("contact_phone") or "")
    address = html.escape(brand.get("office_address") or "")
    primary = clean_hex_color(brand.get("primary_color"), "#003366")
    accent = clean_hex_color(brand.get("accent_color"), "#DC2626")
    mode = brand.get("letterhead_mode") or "none"
    lh_url = brand.get("letterhead_url")
    top_mm = max(10, min(80, int(brand.get("letterhead_padding_top_mm") or 28)))
    bottom_mm = max(10, min(60, int(brand.get("letterhead_padding_bottom_mm") or 18)))
    footer_note = html.escape(brand.get("letterhead_footer_text") or f"{company} • {address} • {phone} • {email}")

    ref_line = (
        f'<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#4b5563;border-bottom:1px solid #e5e7eb;padding-bottom:10px;margin-bottom:18px;">'
        f'<span><strong>Our Ref:</strong> {html.escape(reg_no) if reg_no else "Official Allocation Record"}</span>'
        f'<span><strong>Date:</strong> {html.escape(date_str or "")}</span>'
        f'</div>'
    )

    terms_block = ""
    if terms_text:
        safe_terms = html.escape(terms_text).replace("\n", "<br/>")
        terms_block = (
            '<div style="margin-top:26px;padding-top:14px;border-top:1px solid #d1d5db;font-size:11.5px;line-height:1.55;color:#4b5563;">'
            f'<strong style="color:#111827;text-transform:uppercase;letter-spacing:0.04em;">Terms &amp; Conditions</strong><br/>{safe_terms}'
            "</div>"
        )

    is_pdf_lh = bool(lh_url and lh_url.lower().endswith(".pdf"))
    effective_logo = brand.get("logo_url") or "/images/logo-mark.png"
    align = brand.get("letterhead_banner_align") or "full"

    if mode == "full_page_bg" and lh_url and not is_pdf_lh:
        bg_style = f"background-image:url('{html.escape(lh_url)}');background-size:100% 100%;background-repeat:no-repeat;background-position:top center;"
        header_block = ""
        footer_block = ""
    elif mode == "header_banner" and lh_url and not is_pdf_lh:
        bg_style = "background:#ffffff;"
        if align == "left":
            img_style = "max-width:65%;width:auto;max-height:130px;object-fit:contain;display:block;margin:0 auto 0 0;"
        elif align == "center":
            img_style = "max-width:65%;width:auto;max-height:130px;object-fit:contain;display:block;margin:0 auto;"
        elif align == "right":
            img_style = "max-width:65%;width:auto;max-height:130px;object-fit:contain;display:block;margin:0 0 0 auto;"
        else:
            img_style = "width:100%;max-height:130px;object-fit:contain;display:block;"
        header_block = (
            f'<div style="margin-bottom:18px;border-bottom:2px solid {primary};padding-bottom:10px;">'
            f'<img src="{html.escape(lh_url)}" alt="{company} Letterhead" style="{img_style}" />'
            "</div>"
        )
        footer_block = (
            f'<div style="margin-top:28px;padding-top:10px;border-top:2px solid {primary};font-size:11px;color:#6b7280;text-align:center;">{footer_note}</div>'
        )
    else:
        bg_style = "background:#ffffff;"
        logo_img = f'<img src="{html.escape(effective_logo)}" alt="{company}" style="height:48px;width:auto;object-fit:contain;" />'
        if align == "center":
            contact_parts = " &nbsp;•&nbsp; ".join(p for p in (address, phone, email) if p)
            header_block = f"""
            <div style="text-align:center;padding-bottom:14px;border-bottom:3px solid {primary};margin-bottom:16px;">
              <div style="display:inline-flex;align-items:center;justify-content:center;gap:10px;margin-bottom:6px;">
                {logo_img}
              </div>
              <div style="font-size:19px;font-weight:700;color:{primary};letter-spacing:-0.01em;">{company}</div>
              {f'<div style="font-size:11.5px;color:#6b7280;margin-top:2px;">{tagline}</div>' if tagline else ''}
              {f'<div style="font-size:10.5px;color:#4b5563;margin-top:6px;">{contact_parts}</div>' if contact_parts else ''}
            </div>
            """
        elif align == "right":
            header_block = f"""
            <div style="display:flex;justify-content:space-between;align-items:center;gap:16px;padding-bottom:14px;border-bottom:3px solid {primary};margin-bottom:16px;">
              <div style="text-align:left;font-size:11px;line-height:1.5;color:#4b5563;border-right:3px solid {accent};padding-right:12px;">
                {f'<div>{address}</div>' if address else ''}
                {f'<div>{phone}</div>' if phone else ''}
                {f'<div>{email}</div>' if email else ''}
              </div>
              <div style="display:flex;align-items:center;gap:12px;text-align:right;">
                <div>
                  <div style="font-size:19px;font-weight:700;color:{primary};letter-spacing:-0.01em;">{company}</div>
                  {f'<div style="font-size:11.5px;color:#6b7280;">{tagline}</div>' if tagline else ''}
                </div>
                {logo_img}
              </div>
            </div>
            """
        else:
            header_block = f"""
            <div style="display:flex;justify-content:space-between;align-items:center;gap:16px;padding-bottom:14px;border-bottom:3px solid {primary};margin-bottom:16px;">
              <div style="display:flex;align-items:center;gap:12px;">
                {logo_img}
                <div>
                  <div style="font-size:19px;font-weight:700;color:{primary};letter-spacing:-0.01em;">{company}</div>
                  {f'<div style="font-size:11.5px;color:#6b7280;">{tagline}</div>' if tagline else ''}
                </div>
              </div>
              <div style="text-align:right;font-size:11px;line-height:1.5;color:#4b5563;border-left:3px solid {accent};padding-left:12px;">
                {f'<div>{address}</div>' if address else ''}
                {f'<div>{phone}</div>' if phone else ''}
                {f'<div>{email}</div>' if email else ''}
              </div>
            </div>
            """
        footer_block = (
            f'<div style="margin-top:32px;padding-top:10px;border-top:1.5px solid {primary};font-size:11px;color:#6b7280;display:flex;justify-content:space-between;">'
            f'<span>{footer_note}</span><span style="color:{primary};font-weight:600;">Official Document</span>'
            "</div>"
        )

    pad_style = f"padding:{top_mm}mm 18mm {bottom_mm}mm 18mm;"

    return (
        f'<div class="drs-letter-sheet" style="{bg_style}{pad_style}min-height:260mm;box-sizing:border-box;font-family:Georgia, \'Times New Roman\', serif;color:#111827;font-size:14px;line-height:1.7;">'
        f"{header_block}"
        f"{ref_line}"
        f'<div style="font-family:\'Segoe UI\',Arial,sans-serif;font-size:13.5px;line-height:1.72;color:#1f2937;">{rendered_body_html}</div>'
        f"{terms_block}"
        f"{footer_block}"
        "</div>"
    )
