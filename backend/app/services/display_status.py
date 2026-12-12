# Kerpta — Application comptable web française
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 — https://www.gnu.org/licenses/agpl-3.0.html

"""Statuts affichés des devis et des factures, calculés à la lecture.

Règles : docs/usine/statuts-derives/spec.md. Expressions SQL à insérer dans les
requêtes qui lisent `quotes` sous l'alias `q` et `invoices` sous l'alias `i`.
« Aujourd'hui » est la date calendaire à Paris, calculée par PostgreSQL.
"""

PARIS_TODAY = "(now() AT TIME ZONE 'Europe/Paris')::date"

QUOTE_DISPLAY_STATUS = f"""(CASE
    WHEN q.status NOT IN ('sent', 'expired') THEN q.status
    WHEN q.expiry_date < {PARIS_TODAY} THEN 'expired'
    ELSE 'sent' END)"""

INVOICE_DISPLAY_STATUS = f"""(CASE
    WHEN i.is_credit_note OR i.status NOT IN ('sent', 'partial', 'overdue') THEN i.status
    WHEN i.total_ttc > 0 AND i.amount_paid < i.total_ttc AND i.due_date < {PARIS_TODAY} THEN 'overdue'
    WHEN i.amount_paid > 0 AND i.amount_paid < i.total_ttc THEN 'partial'
    ELSE 'sent' END)"""
