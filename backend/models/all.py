import enum
import uuid
from sqlalchemy import Column, String, Float, ForeignKey, DateTime, Enum, Boolean, Integer, Text, CheckConstraint, UniqueConstraint, Index
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from core.database import Base


class Role(Base):
    __tablename__ = "roles"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    name = Column(String, unique=True, index=True, nullable=False)
    permissions = Column(JSONB, default=dict, nullable=False)

    users = relationship("User", back_populates="role")


class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    full_name = Column(String, nullable=False)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    role_id = Column(UUID(as_uuid=True), ForeignKey("roles.id"), nullable=True)
    referral_code = Column(String, unique=True, index=True, nullable=True)
    referred_by_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    phone = Column(String, nullable=True)
    address = Column(String, nullable=True)
    department = Column(String, nullable=True)
    identities = Column(JSONB, default=list, nullable=True)
    dob = Column(String, nullable=True)
    salary_monthly = Column(Float, nullable=True)
    employment_type = Column(String, default="Full-Time", nullable=True)
    is_active = Column(Boolean, default=True, nullable=False, server_default="true")
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    role = relationship("Role", back_populates="users")
    referred_by = relationship("User", remote_side=[id], backref="referrals")


class PlotStatus(str, enum.Enum):
    AVAILABLE = "available"
    RESERVED = "reserved"
    PENDING = "pending"
    SOLD = "sold"
    REVOKED = "revoked"


class PaymentStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class Estate(Base):
    __tablename__ = "estates"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    name = Column(String, index=True, nullable=False)
    total_land_size_sqm = Column(Float, nullable=False)
    size_unit = Column(String, default="SQM", nullable=False, server_default="SQM")
    title_document = Column(String, nullable=True)
    location = Column(String, nullable=True)
    description = Column(Text, nullable=True)
    detailed_address = Column(String, nullable=True)
    made_for = Column(JSONB, default=list, nullable=True)
    features = Column(JSONB, default=list, nullable=True)
    image_url = Column(String, nullable=True)
    svg_master_plan = Column(Text, nullable=True)
    is_public = Column(Boolean, default=True, nullable=False, server_default="true")
    status = Column(String, default="active", nullable=False, server_default="active")
    commission_tiers_json = Column(JSONB, nullable=True)  # None = inherit company default; [] = 0 commission tiers
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    plots = relationship("Plot", back_populates="estate", cascade="all, delete-orphan")
    prototypes = relationship("EstatePrototype", back_populates="estate", cascade="all, delete-orphan")


class EstatePrototype(Base):
    __tablename__ = "estate_prototypes"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    estate_id = Column(UUID(as_uuid=True), ForeignKey("estates.id", ondelete="CASCADE"), nullable=False)
    name = Column(String, nullable=False)
    nickname = Column(String, nullable=True)
    bedspace = Column(Integer, nullable=True)
    bathroom = Column(Integer, nullable=True)
    parking_space = Column(Integer, nullable=True)
    kitchen = Column(Integer, nullable=True)
    plot_size_sqm = Column(Float, default=500.0, nullable=False)
    rate_per_sqm = Column(Float, default=0.0, nullable=False)
    base_price = Column(Float, default=0.0, nullable=False)
    development_levy = Column(Float, default=0.0, nullable=False)
    infrastructure_levy = Column(Float, default=0.0, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    estate = relationship("Estate", back_populates="prototypes")
    plots = relationship("Plot", back_populates="prototype")


class ClientStatus(str, enum.Enum):
    REGISTERED = "registered"
    PENDING_PAYMENT = "pending_payment"
    VERIFIED = "verified"


class Client(Base):
    __tablename__ = "clients"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    full_name = Column(String, nullable=False)
    email = Column(String, unique=True, index=True, nullable=False)
    phone = Column(String, nullable=True)
    address = Column(String, nullable=True)
    permanent_address = Column(String, nullable=True)
    office_address = Column(String, nullable=True)
    marital_status = Column(String, nullable=True)
    occupation = Column(String, nullable=True)
    next_of_kin_name = Column(String, nullable=True)
    next_of_kin_phone = Column(String, nullable=True)
    next_of_kin_address = Column(String, nullable=True)
    dob = Column(String, nullable=True)
    referred_by_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    external_referrer_id = Column(UUID(as_uuid=True), ForeignKey("external_referrers.id"), nullable=True)
    referred_by_text = Column(String, nullable=True)
    estate_id = Column(UUID(as_uuid=True), ForeignKey("estates.id"), nullable=True)
    status = Column(Enum(ClientStatus), default=ClientStatus.REGISTERED, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    referred_by = relationship("User", foreign_keys=[referred_by_id])
    external_referrer = relationship("ExternalReferrer", foreign_keys=[external_referrer_id])
    estate = relationship("Estate")


class Plot(Base):
    __tablename__ = "plots"
    __table_args__ = (
        UniqueConstraint("estate_id", "plot_number", name="uq_plots_estate_plot_number"),
        CheckConstraint("size_sqm >= 0", name="ck_plots_size_nonneg"),
        CheckConstraint("rate_per_sqm >= 0", name="ck_plots_rate_nonneg"),
        CheckConstraint("total_price >= 0", name="ck_plots_total_nonneg"),
        CheckConstraint("discount >= 0", name="ck_plots_discount_nonneg"),
        CheckConstraint("interest >= 0", name="ck_plots_interest_nonneg"),
        CheckConstraint("markup >= 0", name="ck_plots_markup_nonneg"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    plot_number = Column(String, index=True, nullable=False)
    allocation_ref = Column(String, index=True, nullable=True)
    estate_id = Column(UUID(as_uuid=True), ForeignKey("estates.id", ondelete="CASCADE"), nullable=False)
    prototype_id = Column(UUID(as_uuid=True), ForeignKey("estate_prototypes.id"), nullable=True)
    street_name = Column(String, nullable=True)
    svg_id = Column(String, index=True, nullable=True)
    size_sqm = Column(Float, default=500.0, nullable=False, server_default="500")
    rate_per_sqm = Column(Float, nullable=False)
    total_price = Column(Float, nullable=False)
    discount = Column(Float, default=0.0, nullable=False, server_default="0")
    interest = Column(Float, default=0.0, nullable=False, server_default="0")
    markup = Column(Float, default=0.0, nullable=False, server_default="0")
    client_id = Column(UUID(as_uuid=True), ForeignKey("clients.id"), nullable=True)
    status = Column(Enum(PlotStatus), default=PlotStatus.AVAILABLE, nullable=False)

    estate = relationship("Estate", back_populates="plots")
    prototype = relationship("EstatePrototype", back_populates="plots")
    payments = relationship("Payment", back_populates="plot")
    installments = relationship("PlotInstallment", back_populates="plot", cascade="all, delete-orphan")
    client = relationship("Client", foreign_keys=[client_id])


class PlotInstallment(Base):
    __tablename__ = "plot_installments"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    plot_id = Column(UUID(as_uuid=True), ForeignKey("plots.id", ondelete="CASCADE"), nullable=False)
    client_id = Column(UUID(as_uuid=True), ForeignKey("clients.id", ondelete="CASCADE"), nullable=False)
    due_date = Column(String, nullable=False)
    percentage = Column(Float, nullable=False)
    amount_due = Column(Float, nullable=False)
    is_paid = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    plot = relationship("Plot", back_populates="installments")
    client = relationship("Client")


class Payment(Base):
    __tablename__ = "payments"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_payments_amount_positive"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    plot_id = Column(UUID(as_uuid=True), ForeignKey("plots.id"), nullable=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    client_id = Column(UUID(as_uuid=True), ForeignKey("clients.id"), nullable=True)
    amount = Column(Float, nullable=False)
    payment_method = Column(String, default="Bank Transfer", nullable=False, server_default="Bank Transfer")
    bank_description = Column(String, nullable=True)
    payment_date = Column(String, nullable=True)
    status = Column(Enum(PaymentStatus), default=PaymentStatus.PENDING, nullable=False)
    korapay_reference = Column(String, unique=True, index=True, nullable=True)
    proof_of_receipt_url = Column(String, nullable=True)
    verified_by_admin_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    plot = relationship("Plot", back_populates="payments")
    user = relationship("User", foreign_keys=[user_id])
    payment_client = relationship("Client", foreign_keys=[client_id])
    verified_by = relationship("User", foreign_keys=[verified_by_admin_id])


class ServicePayment(Base):
    __tablename__ = "service_payments"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    client_id = Column(UUID(as_uuid=True), ForeignKey("clients.id", ondelete="CASCADE"), nullable=False)
    estate_id = Column(UUID(as_uuid=True), ForeignKey("estates.id"), nullable=True)
    plot_id = Column(UUID(as_uuid=True), ForeignKey("plots.id"), nullable=True)
    service_type = Column(String, nullable=False)
    amount = Column(Float, nullable=False)
    payment_method = Column(String, default="Bank Transfer", nullable=False)
    notes = Column(String, nullable=True)
    status = Column(String, default="paid", nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    client = relationship("Client")
    estate = relationship("Estate")
    plot = relationship("Plot")


class OfficeExpense(Base):
    __tablename__ = "office_expenses"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    expense_type = Column(String, nullable=False)
    item = Column(String, nullable=False)
    given_to_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    amount = Column(Float, nullable=False)
    expense_date = Column(String, nullable=False)
    description = Column(Text, nullable=True)
    approved_by_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    given_to = relationship("User", foreign_keys=[given_to_id])
    approved_by = relationship("User", foreign_keys=[approved_by_id])


class AgentPay(Base):
    __tablename__ = "agent_pay"
    __table_args__ = (
        UniqueConstraint("payment_id", "tier", name="uq_agent_pay_payment_tier"),
        CheckConstraint("commission_percentage >= 0 AND commission_percentage <= 100", name="ck_agent_pay_pct_bounds"),
        CheckConstraint("payout_amount >= 0", name="ck_agent_pay_amount_nonneg"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    agent_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    external_referrer_id = Column(UUID(as_uuid=True), ForeignKey("external_referrers.id"), nullable=True)
    payment_id = Column(UUID(as_uuid=True), ForeignKey("payments.id"), nullable=False)
    tier = Column(Integer, default=1, nullable=False, server_default="1")
    tier_label = Column(String, nullable=True)
    recipient_name = Column(String, nullable=True)
    commission_percentage = Column(Float, nullable=False)
    payout_amount = Column(Float, nullable=False)
    status = Column(String, default="unpaid", nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    agent = relationship("User", foreign_keys=[agent_id])
    external_referrer = relationship("ExternalReferrer", foreign_keys=[external_referrer_id])
    payment = relationship("Payment")


class LetterType(str, enum.Enum):
    ALLOCATION = "allocation"
    APPOINTMENT = "appointment"
    PROVISIONAL_ALLOCATION = "provisional_allocation"
    OFFER = "offer"
    EMPLOYMENT = "employment"
    HOUSE_ALLOCATION = "house_allocation"
    HOUSE_PROVISIONAL = "house_provisional"


class LetterTemplate(Base):
    __tablename__ = "letter_templates"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    name = Column(String, nullable=False)
    letter_type = Column(Enum(LetterType), nullable=False)
    audience = Column(String, default="Clients", nullable=False)
    made_for = Column(JSONB, default=list, nullable=True)
    body_html = Column(Text, nullable=False)
    terms_html = Column(Text, nullable=True)
    created_by_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    created_by = relationship("User", foreign_keys=[created_by_id])


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    actor_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    actor_name = Column(String, nullable=False)
    action = Column(String, nullable=False)
    entity_type = Column(String, nullable=False)
    entity_id = Column(String, nullable=True)
    details = Column(JSONB, default=dict)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    actor = relationship("User", foreign_keys=[actor_id])


class StaffAttendance(Base):
    __tablename__ = "staff_attendance"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    clock_in = Column(DateTime(timezone=True), nullable=False)
    clock_out = Column(DateTime(timezone=True), nullable=True)
    date = Column(String, nullable=False)
    notes = Column(String, nullable=True)

    user = relationship("User", foreign_keys=[user_id])


class StaffRoutine(Base):
    __tablename__ = "daily_routines"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    routine_date = Column(String, nullable=False)
    summary = Column(Text, nullable=False)
    hours_worked = Column(Float, default=8.0, nullable=False, server_default="8.0")
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", foreign_keys=[user_id])


class LeaveRequest(Base):
    __tablename__ = "leave_requests"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    leave_type = Column(String, default="Annual Leave", nullable=False)
    start_date = Column(String, nullable=False)
    end_date = Column(String, nullable=False)
    reason = Column(Text, nullable=False)
    status = Column(String, default="pending", nullable=False, server_default="pending")
    reviewed_by_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", foreign_keys=[user_id])
    reviewed_by = relationship("User", foreign_keys=[reviewed_by_id])


class Task(Base):
    __tablename__ = "tasks"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    title = Column(String, nullable=False)
    instructions = Column(Text, nullable=True)
    goals = Column(Text, nullable=True)
    assigned_to_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    assigned_by_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    priority = Column(String, default="normal", nullable=False)
    start_date = Column(DateTime(timezone=True), nullable=True)
    due_date = Column(DateTime(timezone=True), nullable=True)
    status = Column(String, default="pending", nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    assigned_to = relationship("User", foreign_keys=[assigned_to_id])
    assigned_by = relationship("User", foreign_keys=[assigned_by_id])


class Memo(Base):
    __tablename__ = "memos"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    sender_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    recipient_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    subject = Column(String, nullable=False)
    body = Column(Text, nullable=False)
    is_read = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    sender = relationship("User", foreign_keys=[sender_id])
    recipient = relationship("User", foreign_keys=[recipient_id])


class EmailLog(Base):
    __tablename__ = "email_logs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    recipient_email = Column(String, nullable=False)
    recipient_name = Column(String, nullable=True)
    subject = Column(String, nullable=False)
    body_html = Column(Text, nullable=False)
    category = Column(String, default="manual", nullable=False)
    status = Column(String, default="queued", nullable=False)
    provider_response = Column(String, nullable=True)
    sent_by_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    sent_by = relationship("User", foreign_keys=[sent_by_id])


class CrmSetting(Base):
    __tablename__ = "crm_settings"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    key = Column(String, unique=True, index=True, nullable=False)
    value = Column(JSONB, default=dict, nullable=False)
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())


class CmsSetting(Base):
    __tablename__ = "cms_settings"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    company_name = Column(String, default="De Reality Spec Ltd.", nullable=False)
    tagline = Column(String, default="Real Estate | Investment | Property Development", nullable=False)
    contact_email = Column(String, default="invest@derealityspec.com", nullable=False)
    contact_phone = Column(String, default="+234 801 234 5678", nullable=False)
    office_address = Column(String, default="14 Admiralty Way, Lekki Phase 1, Lagos, Nigeria", nullable=False)
    hero_title = Column(String, default="Secure Your Land Today", nullable=False)
    hero_subtitle = Column(Text, default="De Reality Spec offers premium land banking opportunities across strategically located estates. Invest in verified, survey-backed plots with transparent allocation.", nullable=False)
    about_html = Column(Text, default="De Reality Spec Ltd. bridges high-ticket land banking, transparent property development, and verified title allocation across Nigeria's fastest growing corridors.", nullable=False)
    services_json = Column(JSONB, default=list, nullable=False)
    testimonials_json = Column(JSONB, default=list, nullable=False)
    sliders_json = Column(JSONB, default=list, nullable=False, server_default="[]")
    slider_interval_seconds = Column(Integer, default=6, nullable=False, server_default="6")
    management_json = Column(JSONB, default=list, nullable=False, server_default="[]")
    notification_prefs = Column(JSONB, default=dict, nullable=False)
    # White-Label Branding, Bank Vault, Letterhead Stationery & Default Commission Tiers
    logo_url = Column(String, nullable=True)
    favicon_url = Column(String, nullable=True)
    primary_color = Column(String, default="#003366", nullable=True, server_default="#003366")
    accent_color = Column(String, default="#DC2626", nullable=True, server_default="#DC2626")
    sidebar_color = Column(String, default="#002244", nullable=True, server_default="#002244")
    referral_prefix = Column(String, default="DRS", nullable=False, server_default="DRS")
    currency_symbol = Column(String, default="₦", nullable=False, server_default="₦")
    currency_code = Column(String, default="NGN", nullable=False, server_default="NGN")
    bank_name = Column(String, default="Zenith Bank Plc", nullable=True, server_default="Zenith Bank Plc")
    bank_account_name = Column(String, default="De Reality Spec Ltd.", nullable=True, server_default="De Reality Spec Ltd.")
    bank_account_number = Column(String, default="1017506001", nullable=True, server_default="1017506001")
    secondary_bank_name = Column(String, nullable=True)
    secondary_bank_account_name = Column(String, nullable=True)
    secondary_bank_account_number = Column(String, nullable=True)
    letterhead_url = Column(String, nullable=True)
    letterhead_mode = Column(String, default="none", nullable=False, server_default="none")
    letterhead_banner_align = Column(String, default="full", nullable=False, server_default="full")
    letterhead_padding_top_mm = Column(Integer, default=28, nullable=False, server_default="28")
    letterhead_padding_bottom_mm = Column(Integer, default=18, nullable=False, server_default="18")
    letterhead_footer_text = Column(String, nullable=True)
    email_banner_url = Column(String, nullable=True)
    email_banner_mode = Column(String, default="brand_header", nullable=False, server_default="brand_header")
    default_commission_tiers_json = Column(
        JSONB,
        default=lambda: [{"tier": 1, "label": "Realtor", "pct": 10.0}],
        nullable=True,
    )
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())


class CmsPost(Base):
    __tablename__ = "cms_posts"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    title = Column(String, nullable=False)
    slug = Column(String, unique=True, index=True, nullable=False)
    summary = Column(Text, default="", nullable=False)
    content_html = Column(Text, default="", nullable=False)
    cover_image_url = Column(String, nullable=True)
    is_published = Column(Boolean, default=True, nullable=False, server_default="true")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())


class CmsPage(Base):
    __tablename__ = "cms_pages"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    title = Column(String, nullable=False)
    slug = Column(String, unique=True, index=True, nullable=False)
    content_html = Column(Text, default="", nullable=False)
    is_published = Column(Boolean, default=True, nullable=False)
    submissions = Column(JSONB, default=list, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())


class ExternalReferrer(Base):
    __tablename__ = "external_referrers"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    full_name = Column(String, nullable=False)
    email = Column(String, unique=True, index=True, nullable=False)
    phone = Column(String, nullable=True)
    referral_code = Column(String, unique=True, index=True, nullable=False)
    notes = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False, server_default="true")
    created_by_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    created_by = relationship("User", foreign_keys=[created_by_id])


class EventCampaign(Base):
    __tablename__ = "events_campaigns"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    title = Column(String, nullable=False)
    slug = Column(String, unique=True, index=True, nullable=False)
    entry_type = Column(String, default="event", nullable=False, server_default="event")  # event | campaign
    layout_preset = Column(String, default="webinar", nullable=False, server_default="webinar")  # webinar | campaign
    theme_preset = Column(String, default="drs_purple", nullable=False, server_default="drs_purple")  # drs_purple | navy_cyan | crimson_promo | custom
    accent_color = Column(String, default="#6B21A8", nullable=False, server_default="#6B21A8")
    surface_mode = Column(String, default="dark", nullable=False, server_default="dark")  # light | dark
    badge_text = Column(String, default="EXCLUSIVE EVENT", nullable=False, server_default="EXCLUSIVE EVENT")
    event_date_label = Column(String, nullable=True)
    countdown_at = Column(DateTime(timezone=True), nullable=True)
    show_countdown = Column(Boolean, default=False, nullable=False, server_default="false")
    headline = Column(String, nullable=False)
    subtitle = Column(Text, default="", nullable=False, server_default="")
    cover_image_url = Column(String, nullable=True)
    highlights_json = Column(JSONB, default=list, nullable=False, server_default="[]")
    is_paid = Column(Boolean, default=False, nullable=False, server_default="false")
    ticket_price = Column(Float, default=0.0, nullable=False, server_default="0")
    max_slots = Column(Integer, nullable=True)
    whatsapp_group_url = Column(String, nullable=True)
    meeting_url = Column(String, nullable=True)
    brochure_url = Column(String, nullable=True)
    auto_email_enabled = Column(Boolean, default=True, nullable=False, server_default="true")
    email_subject = Column(String, nullable=True)
    email_body_html = Column(Text, nullable=True)
    require_occupation = Column(Boolean, default=True, nullable=False, server_default="true")
    require_heard_from = Column(Boolean, default=True, nullable=False, server_default="true")
    enable_referral_step = Column(Boolean, default=True, nullable=False, server_default="true")
    estate_id = Column(UUID(as_uuid=True), ForeignKey("estates.id"), nullable=True)
    show_on_website = Column(Boolean, default=True, nullable=False, server_default="true")
    is_published = Column(Boolean, default=True, nullable=False, server_default="true")
    created_by_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    estate = relationship("Estate")
    created_by = relationship("User", foreign_keys=[created_by_id])
    registrations = relationship("EventRegistration", back_populates="event", cascade="all, delete-orphan")


class EventRegistration(Base):
    __tablename__ = "event_registrations"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    event_id = Column(UUID(as_uuid=True), ForeignKey("events_campaigns.id", ondelete="CASCADE"), nullable=False, index=True)
    full_name = Column(String, nullable=False)
    email = Column(String, index=True, nullable=False)
    phone = Column(String, nullable=True)
    occupation = Column(String, nullable=True)
    heard_from = Column(String, nullable=True)
    referral_code_used = Column(String, nullable=True)
    referrer_user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    external_referrer_id = Column(UUID(as_uuid=True), ForeignKey("external_referrers.id"), nullable=True)
    referred_by_text = Column(String, nullable=True)
    payment_status = Column(String, default="free", nullable=False, server_default="free")  # free | pending | verified | rejected
    amount_paid = Column(Float, default=0.0, nullable=False, server_default="0")
    proof_receipts_json = Column(JSONB, default=list, nullable=False, server_default="[]")
    verified_by_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    verified_at = Column(DateTime(timezone=True), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    event = relationship("EventCampaign", back_populates="registrations")
    referrer_user = relationship("User", foreign_keys=[referrer_user_id])
    external_referrer = relationship("ExternalReferrer", foreign_keys=[external_referrer_id])
    verified_by = relationship("User", foreign_keys=[verified_by_id])


class ShortLink(Base):
    __tablename__ = "short_links"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    code = Column(String, unique=True, index=True, nullable=False)
    target_path = Column(Text, nullable=False)
    label = Column(String, nullable=True)
    event_id = Column(UUID(as_uuid=True), ForeignKey("events_campaigns.id", ondelete="SET NULL"), nullable=True)
    clicks = Column(Integer, default=0, nullable=False, server_default="0")
    is_active = Column(Boolean, default=True, nullable=False, server_default="true")
    created_by_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    event = relationship("EventCampaign")
    created_by = relationship("User", foreign_keys=[created_by_id])


class UserSession(Base):
    __tablename__ = "user_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role_rank = Column(Integer, default=20, nullable=False, server_default="20")
    idle_timeout_minutes = Column(Integer, default=30, nullable=False, server_default="30")
    last_active_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    ip_address = Column(String, nullable=True)
    user_agent = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    user = relationship("User", foreign_keys=[user_id])


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4, index=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(64), unique=True, index=True, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    user = relationship("User", foreign_keys=[user_id])
