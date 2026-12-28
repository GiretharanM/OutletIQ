from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Index,
)
from sqlalchemy.orm import relationship

from backend.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class BDM(Base):
    __tablename__ = "bdms"

    code = Column(String(20), primary_key=True)
    name = Column(String(120), nullable=False)
    territory = Column(String(80), nullable=False, unique=True)
    phone_raw = Column(String(40), nullable=True)
    phone_clean = Column(String(20), nullable=True)
    has_phone_issue = Column(Boolean, default=False, nullable=False)
    joined_date = Column(Date, nullable=True)

    outlets = relationship("Outlet", back_populates="assigned_bdm")


class Outlet(Base):
    __tablename__ = "outlets"

    code = Column(String(20), primary_key=True)
    name_raw = Column(String(200), nullable=True)
    name = Column(String(200), nullable=False)
    has_missing_name = Column(Boolean, default=False, nullable=False)
    outlet_type = Column(String(60), nullable=True)
    town_raw = Column(String(80), nullable=True)
    territory = Column(String(80), nullable=False, index=True)
    assigned_bdm_code = Column(String(20), ForeignKey("bdms.code"), nullable=False, index=True)
    owner_name = Column(String(150), nullable=True)
    phone_raw = Column(String(40), nullable=True)
    phone_clean = Column(String(20), nullable=True)
    has_phone_issue = Column(Boolean, default=False, nullable=False)
    onboarded_date = Column(Date, nullable=True)
    credit_days_raw = Column(String(30), nullable=True)
    credit_days = Column(Integer, nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    coords_source = Column(String(20), default="missing", nullable=False)  # csv | configured | missing
    status_raw = Column(String(40), nullable=True)
    status_clean = Column(String(40), nullable=True)
    possible_duplicate_of = Column(String(20), nullable=True)
    min_neighbor_distance_m = Column(Float, nullable=True)
    nearby_outlet_count = Column(Integer, default=0, nullable=False)
    qr_token = Column(String(40), nullable=False, unique=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    assigned_bdm = relationship("BDM", back_populates="outlets")
    billing_records = relationship("BillingRecord", back_populates="outlet", cascade="all, delete-orphan")
    historical_visits = relationship("HistoricalVisit", back_populates="outlet", cascade="all, delete-orphan")


class BillingRecord(Base):
    __tablename__ = "billing_records"
    __table_args__ = (
        UniqueConstraint("outlet_code", "month", name="uq_billing_outlet_month"),
        Index("ix_billing_month", "month"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    outlet_code = Column(String(20), ForeignKey("outlets.code"), nullable=False, index=True)
    month = Column(String(7), nullable=False)  # YYYY-MM
    units = Column(Integer, nullable=False, default=0)
    value = Column(Float, nullable=False, default=0.0)

    outlet = relationship("Outlet", back_populates="billing_records")


class HistoricalVisit(Base):
    __tablename__ = "historical_visits"
    __table_args__ = (
        Index("ix_hist_visit_outlet_date", "outlet_code", "visit_date"),
        Index("ix_hist_visit_bdm_date", "bdm_code", "visit_date"),
    )

    visit_id = Column(String(20), primary_key=True)
    bdm_code = Column(String(20), ForeignKey("bdms.code"), nullable=False)
    bdm_name_raw = Column(String(120), nullable=True)
    outlet_code = Column(String(20), ForeignKey("outlets.code"), nullable=False)
    outlet_name_raw = Column(String(200), nullable=True)
    visit_date = Column(Date, nullable=False)
    check_in_time = Column(String(10), nullable=True)
    duration_mins = Column(Integer, nullable=True)
    purpose_raw = Column(String(80), nullable=True)
    purpose_clean = Column(String(80), nullable=True)
    remarks_raw = Column(Text, nullable=True)
    is_cross_territory = Column(Boolean, default=False, nullable=False)
    is_same_day_repeat = Column(Boolean, default=False, nullable=False)

    outlet = relationship("Outlet", back_populates="historical_visits")


class VisitSession(Base):
    __tablename__ = "visit_sessions"
    __table_args__ = (
        Index("ix_visit_session_bdm_status", "bdm_code", "status"),
        Index("ix_visit_session_outlet", "outlet_code"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    client_request_id = Column(String(80), unique=True, nullable=True)
    bdm_code = Column(String(20), ForeignKey("bdms.code"), nullable=False)
    outlet_code = Column(String(20), ForeignKey("outlets.code"), nullable=False)
    status = Column(String(20), default="in_progress", nullable=False)  # in_progress | completed | cancelled
    started_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    duration_mins = Column(Integer, nullable=True)

    # Outcomes
    business_challenge = Column(String(200), nullable=True)
    support_promised = Column(Text, nullable=True)
    payment_collected = Column(Float, nullable=True)
    next_order_amount = Column(Float, nullable=True)
    next_order_units = Column(Integer, nullable=True)
    follow_up_date = Column(Date, nullable=True)
    next_action = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)

    # Verification summary
    verification_status = Column(String(40), default="Pending Verification", nullable=False)
    confirmation_method = Column(String(30), default="none", nullable=False)  # none | qr_code | retailer_ack | gps_clear
    retailer_ack_name = Column(String(120), nullable=True)
    retailer_ack_code = Column(String(40), nullable=True)

    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    checklist_items = relationship("ChecklistResponse", back_populates="visit_session", cascade="all, delete-orphan")
    verification = relationship("VerificationEvidence", back_populates="visit_session", uselist=False, cascade="all, delete-orphan")
    follow_ups = relationship("FollowUpAction", back_populates="visit_session", cascade="all, delete-orphan")


class ChecklistResponse(Base):
    __tablename__ = "checklist_responses"
    __table_args__ = (
        UniqueConstraint("visit_session_id", "question_key", name="uq_checklist_visit_question"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    visit_session_id = Column(Integer, ForeignKey("visit_sessions.id"), nullable=False)
    question_key = Column(String(60), nullable=False)
    question_text = Column(String(300), nullable=False)
    answer = Column(String(20), nullable=True)  # yes | no | na
    note = Column(Text, nullable=True)
    order_index = Column(Integer, default=0, nullable=False)

    visit_session = relationship("VisitSession", back_populates="checklist_items")


class VerificationEvidence(Base):
    __tablename__ = "verification_evidence"

    id = Column(Integer, primary_key=True, autoincrement=True)
    visit_session_id = Column(Integer, ForeignKey("visit_sessions.id"), nullable=False, unique=True)
    captured_lat = Column(Float, nullable=True)
    captured_lng = Column(Float, nullable=True)
    accuracy_m = Column(Float, nullable=True)
    capture_timestamp = Column(DateTime(timezone=True), nullable=True)
    gps_status = Column(String(30), default="unavailable", nullable=False)  # captured | denied | unavailable | timeout
    outlet_lat_used = Column(Float, nullable=True)
    outlet_lng_used = Column(Float, nullable=True)
    outlet_coords_source = Column(String(20), nullable=True)
    distance_to_selected_m = Column(Float, nullable=True)
    nearest_other_outlet_code = Column(String(20), nullable=True)
    nearest_other_distance_m = Column(Float, nullable=True)
    ambiguous_outlets_json = Column(Text, nullable=True)  # JSON array
    radius_threshold_m = Column(Float, default=75.0, nullable=False)
    verification_status = Column(String(40), default="Pending Verification", nullable=False)
    explanation = Column(Text, nullable=True)
    confirmation_method = Column(String(30), default="none", nullable=False)
    confirmed_at = Column(DateTime(timezone=True), nullable=True)
    qr_or_ack_value = Column(String(120), nullable=True)

    visit_session = relationship("VisitSession", back_populates="verification")


class FollowUpAction(Base):
    __tablename__ = "follow_up_actions"
    __table_args__ = (
        Index("ix_followup_bdm_status", "bdm_code", "status"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    visit_session_id = Column(Integer, ForeignKey("visit_sessions.id"), nullable=False)
    outlet_code = Column(String(20), ForeignKey("outlets.code"), nullable=False)
    bdm_code = Column(String(20), ForeignKey("bdms.code"), nullable=False)
    action_text = Column(Text, nullable=False)
    support_promised = Column(Text, nullable=True)
    pending_collection = Column(Float, nullable=True)
    next_order_follow_up = Column(String(200), nullable=True)
    due_date = Column(Date, nullable=True)
    status = Column(String(20), default="pending", nullable=False)  # pending | in_progress | done
    update_note = Column(Text, nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    visit_session = relationship("VisitSession", back_populates="follow_ups")


class PlannedBeat(Base):
    __tablename__ = "planned_beats"
    __table_args__ = (
        UniqueConstraint("bdm_code", "outlet_code", "plan_date", name="uq_beat_bdm_outlet_date"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    bdm_code = Column(String(20), ForeignKey("bdms.code"), nullable=False)
    outlet_code = Column(String(20), ForeignKey("outlets.code"), nullable=False)
    plan_date = Column(Date, nullable=False)
    sort_order = Column(Integer, default=0, nullable=False)
    status = Column(String(20), default="planned", nullable=False)  # planned | in_progress | completed | skipped
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class AppSetting(Base):
    __tablename__ = "app_settings"

    key = Column(String(80), primary_key=True)
    value_json = Column(Text, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class DataQualityLog(Base):
    __tablename__ = "data_quality_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    dataset = Column(String(50), nullable=False)
    metric = Column(String(120), nullable=False)
    count = Column(Integer, nullable=False, default=0)
    details = Column(Text, nullable=True)
    imported_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
