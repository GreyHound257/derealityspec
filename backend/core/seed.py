from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy import func
from models.all import (
    Role,
    User,
    Estate,
    EstatePrototype,
    Plot,
    PlotStatus,
    LetterTemplate,
    LetterType,
    CmsSetting,
    CmsPage,
    CrmSetting,
)

ALL_PERMISSION_KEYS = [
    "admin_manager",
    "assign_task",
    "business_strategist",
    "change_plot_price",
    "content_creator",
    "delete",
    "delete_sale",
    "director",
    "edit_sales_date",
    "estate_features",
    "head_of_department",
    "head_of_marketing",
    "human_resources",
    "marketer",
    "messengers",
    "payment_authorization",
    "approve_payments",
    "can_revoke_plot",
    "can_manage_estates",
    "can_manage_cms",
    "can_view_audit",
    "can_manage_letters",
    "can_manage_expenses",
    "can_settle_commissions",
    "can_export_reports",
]

PERMISSION_GROUPS = [
    {
        "id": "full_control",
        "label": "Full System Control",
        "description": "Grants complete control over all REMS modules, pricing, payments, staff, and CMS.",
        "keys": ["admin_manager"],
    },
    {
        "id": "finance_accounting",
        "label": "Finance & Accounting",
        "description": "Set plot prices, approve/reject payments, record expenses, settle commissions, and export financial reports.",
        "keys": [
            "change_plot_price",
            "approve_payments",
            "payment_authorization",
            "can_manage_expenses",
            "can_settle_commissions",
            "edit_sales_date",
            "delete_sale",
            "can_export_reports",
        ],
    },
    {
        "id": "estates_inventory",
        "label": "Estates & Inventory",
        "description": "Manage estates, SVG master plans, prototypes, plot revocations, and record deletion.",
        "keys": [
            "can_manage_estates",
            "estate_features",
            "can_revoke_plot",
            "delete",
        ],
    },
    {
        "id": "sales_marketing",
        "label": "Sales & Marketing",
        "description": "Access marketer referral workspace, agent network leaderboard, and business strategy.",
        "keys": [
            "marketer",
            "head_of_marketing",
            "business_strategist",
        ],
    },
    {
        "id": "staff_operations",
        "label": "Staff, HR & Operations",
        "description": "Manage staff accounts, roles, attendance, task assignments, executive oversight, and audit logs.",
        "keys": [
            "human_resources",
            "assign_task",
            "head_of_department",
            "director",
            "can_view_audit",
        ],
    },
    {
        "id": "crm_cms",
        "label": "CRM, Letters & Website (CMS)",
        "description": "Dispatch Nodemailer campaigns, generate legal letters, and manage website CMS setup.",
        "keys": [
            "messengers",
            "can_manage_letters",
            "content_creator",
            "can_manage_cms",
        ],
    },
]


async def run_seed(db: AsyncSession):
    """Idempotently seed baseline roles, CMS, CRM, letters, and starter estates if empty."""

    # 1. Roles
    role_count = (await db.execute(select(func.count(Role.id)))).scalar() or 0
    super_admin_role = None
    if role_count == 0:
        super_admin_role = Role(
            name="Super Admin",
            permissions={k: True for k in ALL_PERMISSION_KEYS},
        )
        accountant_role = Role(
            name="Accountant",
            permissions={
                **{k: False for k in ALL_PERMISSION_KEYS},
                "change_plot_price": True,
                "payment_authorization": True,
                "approve_payments": True,
                "can_manage_expenses": True,
                "can_settle_commissions": True,
                "edit_sales_date": True,
                "can_export_reports": True,
            },
        )
        marketer_role = Role(
            name="Marketer / Agent",
            permissions={
                **{k: False for k in ALL_PERMISSION_KEYS},
                "marketer": True,
            },
        )
        hr_role = Role(
            name="Human Resources",
            permissions={
                **{k: False for k in ALL_PERMISSION_KEYS},
                "human_resources": True,
                "assign_task": True,
                "messengers": True,
            },
        )
        db.add_all([super_admin_role, accountant_role, marketer_role, hr_role])
        await db.flush()
    else:
        res = await db.execute(select(Role).where(Role.name == "Super Admin"))
        super_admin_role = res.scalars().first()

    # Attach Super Admin role to existing users without a role
    if super_admin_role:
        users_res = await db.execute(select(User).where(User.role_id.is_(None)))
        for u in users_res.scalars().all():
            u.role_id = super_admin_role.id
            if not u.identities:
                u.identities = ["Staff", "Agent"]

    # 2. CMS Settings
    cms_count = (await db.execute(select(func.count(CmsSetting.id)))).scalar() or 0
    if cms_count == 0:
        db.add(
            CmsSetting(
                company_name="De Reality Spec Ltd.",
                tagline="Real Estate | Investment | Property Development",
                contact_email="invest@derealityspec.com",
                contact_phone="+234 801 234 5678",
                office_address="14 Admiralty Way, Lekki Phase 1, Lagos, Nigeria",
                hero_title="Secure Your Land Today",
                hero_subtitle="De Reality Spec offers premium land banking opportunities across strategically located estates. Invest in verified, survey-backed plots with transparent allocation.",
                about_html="De Reality Spec Ltd. bridges high-ticket land banking, transparent property development, and verified title allocation across Nigeria's fastest growing corridors.",
                services_json=[
                    {"title": "Survey-Backed Titles", "description": "Every plot carries verified C of O, Governor's Consent, or Excision documentation."},
                    {"title": "Flexible Payment Plans", "description": "Outright and milestone-based installment plans tailored to investors."},
                    {"title": "Transparent Allocation", "description": "Digital receipt verification and instant allocation documentation."},
                ],
                testimonials_json=[
                    {"name": "Engr. Tunde Adebayo", "role": "Property Investor", "quote": "Seamless allocation and complete documentation on my two plots at Royal Gardens."},
                    {"name": "Dr. Ngozi Nwosu", "role": "Diaspora Client", "quote": "Transparent tracking and responsive updates from inspection to deed of assignment."},
                ],
                notification_prefs={
                    "email_on_new_sale": True,
                    "email_payment_reminder": True,
                    "email_agent_commission": True,
                    "email_birthday_greetings": True,
                },
            )
        )

    # 3. Sample CMS Pages
    pages_count = (await db.execute(select(func.count(CmsPage.id)))).scalar() or 0
    if pages_count == 0:
        db.add_all([
            CmsPage(
                title="Site Inspection Booking",
                slug="site-inspection",
                content_html="<p>Book a guided physical or virtual inspection of our estates in Lagos and Abuja every Wednesday and Saturday at 10:00 AM.</p>",
                is_published=True,
                submissions=[],
            ),
            CmsPage(
                title="Careers at De Reality Spec",
                slug="careers",
                content_html="<p>Join our fast-growing real estate advisory, surveying, and project development team.</p>",
                is_published=True,
                submissions=[],
            ),
        ])

    # 4. CRM Settings
    crm_count = (await db.execute(select(func.count(CrmSetting.id)))).scalar() or 0
    if crm_count == 0:
        db.add_all([
            CrmSetting(
                key="debtors_automation",
                value={
                    "welcome_message": "Your account is ready. Thank you for choosing De Reality Spec Ltd. To access your portfolio details, contact us at {{contact_email}}.",
                    "payment_notification": "We acknowledge the receipt of your payment of {{amount}} on {{payment_date}} for {{plot_number}} at {{estate_name}}. Thank you for trusting De Reality Spec Ltd.",
                    "debtor_reminder_message": "Dear {{client_name}}, this is a friendly reminder that your installment balance of {{balance}} for {{plot_number}} ({{estate_name}}) was due on {{due_date}}.",
                    "notify_on_price_review": True,
                    "notify_debtors_on_due_date": True,
                    "days_before_due": 7,
                    "default_interest_rate_pct": 5.0,
                },
            ),
            CrmSetting(
                key="birthday_automation",
                value={
                    "enabled": True,
                    "subject": "Happy Birthday from De Reality Spec Ltd.!",
                    "message": "We at De Reality Spec Ltd. wish you a very happy birthday, {{client_name}}! May this new year bring continued prosperity and landmark achievements.",
                },
            ),
        ])

    # 5. Letter Templates
    letter_count = (await db.execute(select(func.count(LetterTemplate.id)))).scalar() or 0
    if letter_count == 0:
        db.add_all([
            LetterTemplate(
                name="Land Allocation Letter",
                letter_type=LetterType.ALLOCATION,
                audience="Clients",
                made_for=["Land", "Land Bank"],
                body_html="""<div style="font-family: Georgia, serif; max-width: 720px; margin: 0 auto; color: #1f2937; line-height: 1.7;">
<p style="text-align: right; color: #6b7280;">Date: {{date}}</p>
<p><strong>Dear {{client_name}},</strong></p>
<h2 style="color: #003366; text-transform: uppercase; letter-spacing: 1px;">LETTER OF PLOT ALLOCATION</h2>
<p>Following the successful verification of your payment totaling <strong>{{amount}}</strong>, we are pleased to formally allocate <strong>Plot {{plot_number}}</strong> situated at <strong>{{estate_name}}</strong> to you.</p>
<p>Your physical survey plan and Deed of Assignment documentation are being finalized by our legal department in accordance with the estate covenants.</p>
<p>Congratulations on securing your asset with <strong>De Reality Spec Ltd.</strong></p>
<br/>
<p>Yours faithfully,<br/><strong>Management, De Reality Spec Ltd.</strong></p>
</div>""",
                terms_html="1. Development levy and survey fees must be settled prior to physical beacon erection.\n2. Building plans must conform to estate zoning guidelines.",
            ),
            LetterTemplate(
                name="Provisional Offer Letter",
                letter_type=LetterType.OFFER,
                audience="Clients",
                made_for=["Land", "House"],
                body_html="""<div style="font-family: Georgia, serif; max-width: 720px; margin: 0 auto; color: #1f2937; line-height: 1.7;">
<p style="text-align: right; color: #6b7280;">Date: {{date}}</p>
<p><strong>Dear {{client_name}},</strong></p>
<h2 style="color: #003366;">PROVISIONAL OFFER OF ALLOCATION</h2>
<p>We are delighted to offer you <strong>Plot {{plot_number}}</strong> at <strong>{{estate_name}}</strong> at the agreed consideration of <strong>{{amount}}</strong>.</p>
<p>This offer remains valid for 14 working days from the date above. Payment should be made solely to De Reality Spec Ltd. corporate bank accounts.</p>
<br/>
<p>Sincerely,<br/><strong>Sales & Allocations, De Reality Spec Ltd.</strong></p>
</div>""",
                terms_html="Offer expires after 14 days if initial deposit is not confirmed.",
            ),
            LetterTemplate(
                name="Staff Employment Letter",
                letter_type=LetterType.EMPLOYMENT,
                audience="Staff",
                made_for=["Land"],
                body_html="""<div style="font-family: Georgia, serif; max-width: 720px; margin: 0 auto; color: #1f2937; line-height: 1.7;">
<p style="text-align: right; color: #6b7280;">Date: {{date}}</p>
<p><strong>Dear {{client_name}},</strong></p>
<h2 style="color: #003366;">OFFER OF EMPLOYMENT</h2>
<p>We are pleased to offer you employment with <strong>De Reality Spec Ltd.</strong> effective <strong>{{date}}</strong>, assigned to <strong>{{estate_name}}</strong> operations.</p>
<p>Compensation package: <strong>{{amount}}</strong> per annum, subject to standard statutory deductions and 3-month probation.</p>
<br/>
<p><strong>Human Resources, De Reality Spec Ltd.</strong></p>
</div>""",
                terms_html="Subject to satisfactory reference verification.",
            ),
        ])

    # 6. Starter Estates, Prototypes & Plots (only if zero estates exist)
    estate_count = (await db.execute(select(func.count(Estate.id)))).scalar() or 0
    if estate_count == 0:
        rg = Estate(
            name="Royal Gardens Estate",
            location="Ibeju-Lekki, Lagos",
            total_land_size_sqm=60000,
            size_unit="SQM",
            title_document="Governor's Consent",
            description="Flagship residential and land banking estate along the Lekki-Epe expressway corridor.",
            detailed_address="Km 38 Lekki-Epe Expressway, Ibeju-Lekki, Lagos",
            made_for=["Land", "House", "Land Banking"],
            features=["Gated Community", "Perimeter Fencing", "Good Road Network", "24/7 Security"],
            image_url="/images/estate-showcase.jpg",
            is_public=True,
            status="active",
        )
        ec = Estate(
            name="Emerald City Estate",
            location="Epe, Lagos",
            total_land_size_sqm=100000,
            size_unit="SQM",
            title_document="Government Allocation / C of O",
            description="High-yield dry land development situated minutes from the proposed Lekki International Airport.",
            detailed_address="Ketun-Epe Axis, Epe, Lagos",
            made_for=["Land", "Land Banking", "Commercial"],
            features=["Dry Land", "Survey-Backed", "Drainage System", "Instant Allocation"],
            image_url="/images/hero-estate.jpg",
            is_public=True,
            status="active",
        )
        db.add_all([rg, ec])
        await db.flush()

        rg_proto = EstatePrototype(
            estate_id=rg.id,
            name="500 SQM Residential Plot",
            nickname="RES-500",
            plot_size_sqm=500,
            rate_per_sqm=17000,
            base_price=8500000,
            development_levy=500000,
            infrastructure_levy=350000,
        )
        ec_proto = EstatePrototype(
            estate_id=ec.id,
            name="500 SQM Land Banking Plot",
            nickname="LB-500",
            plot_size_sqm=500,
            rate_per_sqm=10400,
            base_price=5200000,
            development_levy=350000,
            infrastructure_levy=250000,
        )
        db.add_all([rg_proto, ec_proto])
        await db.flush()

        # Generate 24 plots for Royal Gardens and 24 plots for Emerald City
        for i in range(1, 25):
            block = "A" if i <= 12 else "B"
            num = f"{block}{i:02d}"
            db.add(
                Plot(
                    estate_id=rg.id,
                    prototype_id=rg_proto.id,
                    plot_number=f"RG-{num}",
                    street_name=f"Block {block} Crescent",
                    svg_id=f"RG-{num}",
                    size_sqm=500,
                    rate_per_sqm=17000,
                    total_price=8500000,
                    status=PlotStatus.AVAILABLE,
                )
            )
            db.add(
                Plot(
                    estate_id=ec.id,
                    prototype_id=ec_proto.id,
                    plot_number=f"EC-{num}",
                    street_name=f"Emerald Avenue {block}",
                    svg_id=f"EC-{num}",
                    size_sqm=500,
                    rate_per_sqm=10400,
                    total_price=5200000,
                    status=PlotStatus.AVAILABLE,
                )
            )

    await db.commit()
