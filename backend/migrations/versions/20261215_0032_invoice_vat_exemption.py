# Kerpta - Migration : motif de TVA à 0 % des factures
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Motif d'exonération des factures à TVA 0 % (docs/usine/facturx-tva-zero/spec.md, CA9.1).

Montée : ajoute à `invoices` deux colonnes facultatives sans valeur par défaut, le motif et le texte de la mention.
Descente : retire ces deux colonnes seulement. Aucune donnée existante écrite.
"""

revision = "0032"
down_revision = "0031"

from alembic import op
import sqlalchemy as sa


def upgrade() -> None:
    op.add_column("invoices", sa.Column("vat_exemption_reason", sa.String(20), nullable=True))
    op.add_column("invoices", sa.Column("vat_exemption_text", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("invoices", "vat_exemption_text")
    op.drop_column("invoices", "vat_exemption_reason")
