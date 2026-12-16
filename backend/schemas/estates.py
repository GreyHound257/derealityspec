from pydantic import BaseModel, ConfigDict, Field
from typing import Any, Dict, List, Literal, Optional
from uuid import UUID
from datetime import datetime


class PrototypeCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    nickname: Optional[str] = Field(default=None, max_length=150)
    bedspace: Optional[int] = Field(default=None, ge=0, le=100)
    bathroom: Optional[int] = Field(default=None, ge=0, le=100)
    parking_space: Optional[int] = Field(default=None, ge=0, le=100)
    kitchen: Optional[int] = Field(default=None, ge=0, le=100)
    plot_size_sqm: float = Field(default=500.0, gt=0, le=10_000_000)
    rate_per_sqm: float = Field(default=0.0, ge=0, le=100_000_000_000)
    base_price: float = Field(default=0.0, ge=0, le=100_000_000_000)
    development_levy: float = Field(default=0.0, ge=0, le=100_000_000_000)
    infrastructure_levy: float = Field(default=0.0, ge=0, le=100_000_000_000)


class PrototypeUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=150)
    nickname: Optional[str] = Field(default=None, max_length=150)
    bedspace: Optional[int] = Field(default=None, ge=0, le=100)
    bathroom: Optional[int] = Field(default=None, ge=0, le=100)
    parking_space: Optional[int] = Field(default=None, ge=0, le=100)
    kitchen: Optional[int] = Field(default=None, ge=0, le=100)
    plot_size_sqm: Optional[float] = Field(default=None, gt=0, le=10_000_000)
    rate_per_sqm: Optional[float] = Field(default=None, ge=0, le=100_000_000_000)
    base_price: Optional[float] = Field(default=None, ge=0, le=100_000_000_000)
    development_levy: Optional[float] = Field(default=None, ge=0, le=100_000_000_000)
    infrastructure_levy: Optional[float] = Field(default=None, ge=0, le=100_000_000_000)


class PrototypeResponse(PrototypeCreate):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    estate_id: UUID
    created_at: datetime


class EstateCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    total_land_size_sqm: float = Field(default=0.0, ge=0, le=100_000_000_000)
    size_unit: str = Field(default="SQM", max_length=32)
    title_document: Optional[str] = Field(default=None, max_length=200)
    location: Optional[str] = Field(default=None, max_length=300)
    description: Optional[str] = Field(default=None, max_length=5000)
    detailed_address: Optional[str] = Field(default=None, max_length=500)
    made_for: Optional[List[str]] = None
    features: Optional[List[str]] = None
    image_url: Optional[str] = Field(default=None, max_length=1000)
    is_public: bool = True
    commission_tiers_json: Optional[List[Dict[str, Any]]] = None


class EstateUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    total_land_size_sqm: Optional[float] = Field(default=None, ge=0, le=100_000_000_000)
    size_unit: Optional[str] = None
    title_document: Optional[str] = None
    location: Optional[str] = None
    description: Optional[str] = None
    detailed_address: Optional[str] = None
    made_for: Optional[List[str]] = None
    features: Optional[List[str]] = None
    image_url: Optional[str] = None
    svg_master_plan: Optional[str] = None
    is_public: Optional[bool] = None
    status: Optional[str] = None
    commission_tiers_json: Optional[List[Dict[str, Any]]] = None


class EstateResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    total_land_size_sqm: float
    size_unit: str
    title_document: Optional[str] = None
    location: Optional[str] = None
    description: Optional[str] = None
    detailed_address: Optional[str] = None
    made_for: Optional[List[str]] = None
    features: Optional[List[str]] = None
    image_url: Optional[str] = None
    svg_master_plan: Optional[str] = None
    is_public: bool
    status: str
    commission_tiers_json: Optional[List[Dict[str, Any]]] = None
    created_at: datetime
    total_plots: int = 0
    available_plots: int = 0
    sold_plots: int = 0


class PlotCreate(BaseModel):
    plot_number: str = Field(min_length=1, max_length=100)
    allocation_ref: Optional[str] = Field(default=None, max_length=100)
    prototype_id: Optional[UUID] = None
    street_name: Optional[str] = Field(default=None, max_length=200)
    svg_id: Optional[str] = Field(default=None, max_length=150)
    size_sqm: float = Field(default=500.0, gt=0, le=10_000_000)
    rate_per_sqm: float = Field(ge=0, le=100_000_000_000)
    total_price: float = Field(ge=0, le=100_000_000_000)


class BulkPlotsCreate(BaseModel):
    prefix: str = Field(default="PLT", min_length=1, max_length=20)
    start_number: int = Field(default=1, ge=1, le=100_000)
    count: int = Field(default=10, ge=1, le=500)
    street_name: Optional[str] = Field(default=None, max_length=200)
    prototype_id: Optional[UUID] = None
    size_sqm: float = Field(default=500.0, gt=0, le=10_000_000)
    rate_per_sqm: float = Field(ge=0, le=100_000_000_000)
    total_price: float = Field(ge=0, le=100_000_000_000)


class PlotUpdate(BaseModel):
    plot_number: Optional[str] = Field(default=None, min_length=1, max_length=100)
    allocation_ref: Optional[str] = Field(default=None, max_length=100)
    prototype_id: Optional[UUID] = None
    street_name: Optional[str] = Field(default=None, max_length=200)
    svg_id: Optional[str] = Field(default=None, max_length=150)
    size_sqm: Optional[float] = Field(default=None, gt=0, le=10_000_000)
    rate_per_sqm: Optional[float] = Field(default=None, ge=0, le=100_000_000_000)
    total_price: Optional[float] = Field(default=None, ge=0, le=100_000_000_000)
    discount: Optional[float] = Field(default=None, ge=0, le=100_000_000_000)
    interest: Optional[float] = Field(default=None, ge=0, le=100_000_000_000)
    markup: Optional[float] = Field(default=None, ge=0, le=100_000_000_000)
    status: Optional[Literal["available", "reserved", "pending", "sold", "revoked"]] = None
    client_id: Optional[UUID] = None


class PlotStatusUpdate(BaseModel):
    status: Literal["available", "reserved", "pending", "sold", "revoked"]
    client_id: Optional[UUID] = None


class PlotResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    estate_id: UUID
    prototype_id: Optional[UUID] = None
    plot_number: str
    allocation_ref: Optional[str] = None
    street_name: Optional[str] = None
    svg_id: Optional[str] = None
    size_sqm: float
    rate_per_sqm: float
    total_price: float
    discount: float = 0.0
    interest: float = 0.0
    markup: float = 0.0
    client_id: Optional[UUID] = None
    client_name: Optional[str] = None
    prototype_name: Optional[str] = None
    status: str
