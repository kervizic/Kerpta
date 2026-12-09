# Version majeure epinglee : les donnees du volume sont au format PostgreSQL 18.
# Ne jamais revenir a un tag flottant (postgres:alpine) : une nouvelle majeure
# refuse de demarrer sur les donnees existantes (incident du 2026-12-09).
# Changement de majeure = pg_upgrade planifie, jamais un simple rebuild.
FROM postgres:18.7-alpine
