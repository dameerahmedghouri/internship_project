from sqlalchemy import Boolean, Column, Integer, String, Text, DateTime
from datetime import datetime
from sqlalchemy.orm import relationship
from  database import Base
class Company(Base):
    
    __tablename__ = "companies"

    id = Column(Integer, primary_key=True, autoincrement=True,index=True)
    name = Column(String(255), nullable=False)
    email = Column(String(255), nullable=False, unique=True, index=True)
    hashed_password = Column(String(255), nullable=True)
    profile_image = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False, index=True)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)
    # Relationships
    projects = relationship("Project", back_populates="company", cascade="all, delete-orphan")