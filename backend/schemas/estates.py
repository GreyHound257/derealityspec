from pydantic import BaseModel, ConfigDict
from typing import Optional, List
from uuid import UUID
from datetime import datetime


class PrototypeCreate(BaseModel):
    name: str
    nickname: Optional[str] = None
    bedspace: Optional[int] = None
    bathroom: Optional[int] = None
    parking_space: Optional[int] = None
    kitchen: Optional[int] = None
    plot_size_sqm: float = 500.0
    rate_per_sqm: float = 0.0
    base_price: float = 0.0
    development_levy: float = 0.0
    infrastructure_levy: float = 0.0


class PrototypeUpdate(BaseModel):
    name: Optional[str] = None
    nickname: Optional[str] = None
    bedspace: Optional[int] = None
    bathroom: Optional[int] = None
    parking_space: Optional[int] = None
    kitchen: Optional[int] = None
    plot_size_sqm: Optional[float] = None
    rate_per_sqm: Optional[float] = None
    base_price: Optional[float] = None
    development_levy: Optional[float] = None
    infrastructure_levy: Optional[float] = None


class PrototypeResponse(PrototypeCreate):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    estate_id: UUID
    created_at: datetime


class EstateCreate(BaseModel):
    name: str
    total_land_size_sqm: float = 0.0
    size_unit: str = "SQM"
    title_document: Optional[str] = None
    location: Optional[str] = None
    description: Optional[str] = None
    detailed_address: Optional[str] = None
    made_for: Optional[List[str]] = None
    features: Optional[List[str]] = None
    image_url: Optional[str] = None
    is_public: bool = True


class EstateUpdate(BaseModel):
    name: Optional[str] = None
    total_land_size_sqm: Optional[float] = None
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
    created_at: datetime
    total_plots: int = 0
    available_plots: int = 0
    sold_plots: int = 0


class PlotCreate(BaseModel):
    plot_number: str
    prototype_id: Optional[UUID] = None
    street_name: Optional[str] = None
    svg_id: Optional[str] = None
    size_sqm: float = 500.0
    rate_per_sqm: float
    total_price: float


class BulkPlotsCreate(BaseModel):
    prefix: str = "PLT"
    start_number: int = 1
    count: int = 10
    street_name: Optional[str] = None
    prototype_id: Optional[UUID] = None
    size_sqm: float = 500.0
    rate_per_sqm: float
    total_price: float


class PlotUpdate(BaseModel):
    plot_number: Optional[str] = None
    prototype_id: Optional[UUID] = None
    street_name: Optional[str] = None
    svg_id: Optional[str] = None
    size_sqm: Optional[float] = None
    rate_per_sqm: Optional[float] = None
    total_price: Optional[float] = None
    discount: Optional[float] = None
    interest: Optional[float] = None
    markup: Optional[float] = None
    status: Optional[str] = None
    client_id: Optional[UUID] = None


class PlotStatusUpdate(BaseModel):
    status: str  # available | reserved | pending | sold | revoked
    client_id: Optional[UUID] = None


class PlotResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    estate_id: UUID
    prototype_id: Optional[UUID] = None
    plot_number: str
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
