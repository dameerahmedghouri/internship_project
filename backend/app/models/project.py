from sqlalchemy import Column, Integer, String, Boolean, ForeignKey, DateTime, Date, UniqueConstraint
from datetime import datetime
from sqlalchemy.orm import relationship
from  database import Base


# The database schema in this workspace does not consistently include the legacy
# delete_time column on projects, so we keep the model attribute but mark it as
# nullable and compatible with older migrations.

class Project(Base):
    __tablename__ = "projects"
    __table_args__ = (
        UniqueConstraint("company_id", "name", name="uq_project_company_name"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True,index=True)
    company_id = Column(Integer, ForeignKey("companies.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    description = Column(String(500), nullable=True)
    hashed_secret = Column(String(255), unique=True, nullable=False, index=True)
    secret_key = Column(String(255), nullable=False)  # For HMAC Security Verification


    is_active = Column(Boolean, default=True, nullable=False, index=True)
    retention_days = Column(Integer, default=30, nullable=False, index=True)
    # Retention scheduling fields (added migrations: a1b2c3d4e5f6, b2c3d4e5f6a7)
    retention_mode = Column(String(32), default="rolling_days", nullable=True)   # 'rolling_days' | 'rolling_time' | 'specific_date' | 'max_count'
    retention_unit = Column(String(16), default="days", nullable=True)           # 'minutes' | 'hours' | 'days'
    retention_value = Column(Integer, default=30, nullable=True)
    retention_filter = Column(String(32), default="all", nullable=True)          # 'all' | 'success_only'
    retention_max_count = Column(Integer, nullable=True)                         # Max logs cap
    delete_date = Column(Date, nullable=True)                                      # Used when retention_mode='specific_date'
    delete_time = Column(String(16), default="02:00", nullable=True)              # HH:MM format
    last_pruned_at = Column(DateTime, nullable=True)
    last_pruned_count = Column(Integer, default=0, nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    # Relationships
    company = relationship("Company", back_populates="projects")
    event_configs = relationship("EventConfig", back_populates="project", cascade="all, delete-orphan", lazy="selectin")
    webhook_events = relationship("WebhookEvent", back_populates="project", cascade="all, delete-orphan", lazy="selectin")