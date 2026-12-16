# Kerpta — Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 — https://www.gnu.org/licenses/agpl-3.0.html

from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

VatExemptionReason = Literal["reverse_charge", "franchise", "intra_eu_goods", "export_goods", "exempt"]


class InvoiceLineIn(BaseModel):
    product_id: str | None = None
    position: int = 0
    reference: str | None = Field(None, max_length=100)
    description: str | None = None
    quantity: Decimal
    unit: str | None = Field(None, max_length=50)
    unit_price: Decimal
    vat_rate: Decimal = Field(..., ge=0, le=20)
    discount_percent: Decimal = Decimal("0")
    account_code: str | None = Field(None, max_length=10)

    @field_validator("quantity")
    @classmethod
    def _quantity_not_zero(cls, value: Decimal) -> Decimal:
        if value == 0:
            raise ValueError("La quantité ne peut pas être nulle.")
        return value


class InvoiceLineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    product_id: str | None = None
    position: int
    reference: str | None = None
    description: str | None = None
    quantity: Decimal
    unit: str | None = None
    unit_price: Decimal
    vat_rate: Decimal
    discount_percent: Decimal
    total_ht: Decimal
    total_vat: Decimal
    account_code: str | None = None


class InvoiceCreate(BaseModel):
    client_id: str
    quote_id: str | None = None
    contract_id: str | None = None
    execution_document_id: str | None = None
    is_situation: bool = False
    situation_number: int | None = None
    issue_date: date
    due_date: date | None = None
    payment_terms: int = 30
    payment_method: str | None = None
    customer_reference: str | None = Field(None, max_length=255)
    purchase_order_number: str | None = Field(None, max_length=255)
    discount_type: str = Field("none", pattern=r"^(percent|fixed|none)$")
    discount_value: Decimal = Decimal("0")
    billing_profile_id: str | None = None
    notes: str | None = None
    footer: str | None = None
    bank_details: dict | None = None
    vat_exemption_reason: VatExemptionReason | None = None
    vat_exemption_text: str | None = Field(None, max_length=300)
    lines: list[InvoiceLineIn] = []


class InvoiceUpdate(BaseModel):
    client_id: str | None = None
    billing_profile_id: str | None = None
    issue_date: date | None = None
    due_date: date | None = None
    payment_terms: int | None = None
    payment_method: str | None = None
    customer_reference: str | None = Field(None, max_length=255)
    purchase_order_number: str | None = Field(None, max_length=255)
    discount_type: str | None = Field(None, pattern=r"^(percent|fixed|none)$")
    discount_value: Decimal | None = None
    notes: str | None = None
    footer: str | None = None
    bank_details: dict | None = None
    vat_exemption_reason: VatExemptionReason | None = None
    vat_exemption_text: str | None = Field(None, max_length=300)
    lines: list[InvoiceLineIn] | None = None


class InvoiceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    number: str | None = None
    proforma_number: str | None = None
    client_id: str
    client_name: str | None = None
    quote_id: str | None = None
    contract_id: str | None = None
    execution_document_id: str | None = None
    execution_document_type: str | None = None
    execution_document_number: str | None = None
    situation_id: str | None = None
    is_situation: bool
    situation_number: int | None = None
    billing_profile_id: str | None = None
    is_credit_note: bool
    credit_note_for: str | None = None
    status: str
    issue_date: date
    due_date: date | None = None
    subtotal_ht: Decimal
    total_vat: Decimal
    total_ttc: Decimal
    amount_paid: Decimal
    discount_type: str
    discount_value: Decimal
    payment_terms: int
    payment_method: str | None = None
    customer_reference: str | None = None
    purchase_order_number: str | None = None
    notes: str | None = None
    footer: str | None = None
    legal_mentions: str | None = None
    vat_exemption_reason: str | None = None
    vat_exemption_text: str | None = None
    client_snapshot: dict | None = None
    seller_snapshot: dict | None = None
    pdf_url: str | None = None
    validated_at: datetime | None = None
    sent_at: datetime | None = None
    paid_at: datetime | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None


class InvoiceDetailOut(InvoiceOut):
    lines: list[InvoiceLineOut] = []


class PaginatedInvoices(BaseModel):
    items: list[InvoiceOut]
    total: int
    page: int
    page_size: int
    total_pages: int = 0
