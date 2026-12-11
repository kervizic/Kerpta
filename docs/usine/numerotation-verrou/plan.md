# Plan - Numérotation légale : clé de verrou identique dans tous les processus

Spec : `docs/usine/numerotation-verrou/spec.md` (commit `1930381`). Code lu sur `beta` à `1930381` :
`services/numbering.py` (entier), `services/executions.py` (lignes 1 à 300), `setup/service.py` (verrou,
lignes 425 à 475), `tests/conftest.py` (entier), `.github/workflows/verification.yml`, migrations 0001
(`quotes`), 0023 et 0030 (`execution_documents`), appelants de `generate_number` et `_next_number`.

## Approche retenue

La clé du verrou est calculée en Python par `hashlib.sha256` (bibliothèque standard) sur le texte
`kerpta-numbering:<organisation>:<préfixe>:<année>`, dont les 8 premiers octets donnent deux entiers signés
de 32 bits passés à la forme à deux clés `pg_advisory_xact_lock(integer, integer)`. Une seule fonction dans
`numbering.py`, appelée par `generate_number` et par `executions._next_number` (D2). Résultat indépendant
du processus, de `PYTHONHASHSEED` et de la machine (D1), année incluse (D3). La forme à deux clés occupe un
espace de verrous distinct de la forme à une clé `bigint` utilisée par `SETUP_LOCK_KEY` (documentation
PostgreSQL, « Advisory Lock Functions » : les deux espaces ne se recouvrent pas) : aucune collision possible
avec `/setup`, par construction (D4). Ni migration, ni dépendance, ni changement de format ou de `MAX + 1` (D5).

## Approches écartées

| Approche | Ce qu'elle change | Pourquoi écartée |
|---|---|---|
| A. `pg_advisory_xact_lock(hashtext(:org), hashtext(:seq))` côté PostgreSQL | Clé calculée par le serveur, deux clés, espace distinct du verrou `/setup` | `hashtext` est une fonction interne non documentée, sans garantie de contrat ; la clé n'est pas calculable sans base, donc CA3.1 et CA3.2 ne se testent qu'en passant par PostgreSQL ; deux hachages de 32 bits indépendants (organisation, séquence) au lieu d'un hachage uniforme sur 64 bits. Correcte, mais moins sûre et moins lisible que C pour le même coût |
| B. `hashlib` côté Python vers une seule clé `bigint` | Même calcul que C, forme à une clé | Partage l'espace de `SETUP_LOCK_KEY` : la non-collision ne serait que probable (2^-64) ou demanderait de réserver une plage à la main ; D4 demande une exclusion sûre |
| D. Fixer `PYTHONHASHSEED` dans le Dockerfile ou le compose | Configuration de déploiement | Écartée par la spec : masque le défaut, dépend de chaque installation, touche au déploiement |
| E. Table de compteurs ou `SEQUENCE` PostgreSQL avec `SELECT ... FOR UPDATE` | Schéma | Migration interdite (D5) ; change la règle `MAX + 1` |

C est retenue : même taille de code que A, calcul documenté et testable sans base, exclusion du verrou
`/setup` garantie par PostgreSQL et non par un calcul.

## Contrats

### `backend/app/services/numbering.py` (ajouts)

```python
import hashlib

def sequence_lock_key(organization_id: uuid.UUID | str, prefix: str, year: int) -> tuple[int, int]:
    """Clé du verrou d'une séquence (organisation, préfixe, année) : deux entiers signés 32 bits,
    identiques dans tout processus. Interdit : hash() de Python (dépend du processus)."""
    canonical = str(uuid.UUID(str(organization_id)))   # UUID ou texte -> même forme minuscule
    digest = hashlib.sha256(f"kerpta-numbering:{canonical}:{prefix}:{year}".encode()).digest()
    return (
        int.from_bytes(digest[0:4], "big", signed=True),
        int.from_bytes(digest[4:8], "big", signed=True),
    )

async def lock_sequence(db: AsyncSession, organization_id: uuid.UUID | str, prefix: str, year: int) -> None:
    """Verrou transactionnel de la séquence, tenu jusqu'au commit ou rollback de db."""
    key1, key2 = sequence_lock_key(organization_id, prefix, year)
    await db.execute(
        text("SELECT pg_advisory_xact_lock(CAST(:key1 AS integer), CAST(:key2 AS integer))"),
        {"key1": key1, "key2": key2},
    )
```

- La séquence est le **préfixe** (FA, AV, PF, DV, CT, PJ, BC, BL, AT, SA), pas le `doc_type` : c'est ce qui
  définit la numérotation (spec, comportement attendu 1). Conséquence acceptée : l'entrée morte
  `purchase_order` (préfixe BC, aucun appelant) partagerait la clé de BC d'exécution ; attente possible, jamais
  d'erreur (comportement attendu 3).
- La normalisation `uuid.UUID(str(...))` garantit la même clé qu'un appelant passe un `UUID` ou un texte.
  Un identifiant invalide lève `ValueError` (aujourd'hui, la requête SQL échouerait de toute façon).
- `generate_number` : lignes 69 à 72 remplacées par `await lock_sequence(db, organization_id, prefix, year)`.
  Signature et retour inchangés.
- `executions._next_number` : lignes 45 et 46 remplacées par
  `await lock_sequence(db, org_id, prefix, year)` (import `from app.services.numbering import lock_sequence`).
  Signature et retour inchangés.
- `setup/service.py` ligne 432 : seul le commentaire change (« Forme à une clé bigint : espace distinct de la
  forme à deux clés de numbering.lock_sequence »). La valeur `SETUP_LOCK_KEY` ne bouge pas.

### Protocole du processus de test `backend/tests/numbering_worker.py`

Module hors collecte pytest (pas de préfixe `test_`), lancé par
`[sys.executable, "-u", "-m", "tests.numbering_worker", <séquence>, <rôle>, <org_id>]`, `cwd=BACKEND_DIR`,
`env={**os.environ, "DATABASE_URL": settings.DATABASE_URL, "APP_ENV": settings.APP_ENV, "PYTHONHASHSEED": "<1 ou 2>"}`
(même forme que `_alembic` de `conftest.py` : la base visée est celle que la garde a acceptée).

- `<séquence>` : `quote` (appelle `generate_number("quote", org, db)`, insère dans `quotes`) ou `order`
  (appelle `executions._next_number(org, "order", db)`, insère dans `execution_documents`). Les deux
  fonctions sont celles qui existent déjà (D6) : le module s'importe et tourne de la même façon avant et
  après la correction.
- `<rôle>` : `holder` (après insertion, écrit `held`, attend la ligne `release` sur son entrée standard,
  puis valide) ou `follower` (valide aussitôt après insertion).
- Sortie standard : une ligne JSON par étape, `{"event": "pid", "pid": <pg_backend_pid()>}` avant toute
  numérotation, `{"event": "number", "number": "..."}` dès le numéro obtenu (avant l'insertion, pour que
  le rouge montre « même numéro rendu deux fois »), `{"event": "held"}` (holder), `{"event": "committed"}`.
  Toute exception : `{"event": "error", "type": "<classe>", "message": "..."}` et code de sortie 1.
- Connexion : `create_async_engine(os.environ["DATABASE_URL"], poolclass=NullPool)` + `AsyncSession`,
  comme `conftest.py`. Insertion minimale : `quotes (id, organization_id, client_id, number, issue_date)`
  (`client_id` nullable depuis 0023) ; `execution_documents (organization_id, exec_type, number)`.

## Tâches

### T1 - Écrire le test rouge de numérotation entre deux processus
- Périmètre : `backend/tests/numbering_worker.py` (nouveau), `backend/tests/test_numbering_concurrency.py`
  (nouveau), `backend/tests/test_numbering.py` (nouveau, caractérisation CA4). Rien dans `app/`.
- Déroulé du test de concurrence (paramétré sur `quote` et `order`), `@pytest.mark.asyncio`, fixture `db` :
  1. Insère une organisation d'identifiant **fixe** (constante du module) et valide. Identifiant et graines
     fixes rendent le rouge déterministe : `hash()` donne toujours les deux mêmes clés différentes.
  2. Lance A (`holder`, `PYTHONHASHSEED=1`), lit jusqu'à `held` (délai maximal 30 s).
  3. Lance seulement alors B (`follower`, `PYTHONHASHSEED=2`) : ordre imposé (CA2.4). Lit son `pid`.
  4. Interroge `pg_locks` depuis la session `db` toutes les 100 ms, au plus 10 s :
     `SELECT 1 FROM pg_locks WHERE pid = :pid AND locktype = 'advisory' AND NOT granted`. Note si B a été vu
     en attente du verrou de numérotation.
  5. Écrit `release` à A **dans tous les cas** (bloc `finally`, puis `kill` des deux processus s'ils vivent
     encore après 30 s) ; récupère les sorties des deux.
  6. Assertions, dans cet ordre : B a été vu en attente du verrou ; A et B sortent en 0 sans `error` ;
     numéros `<P>-<AAAA>-0001` pour A et `<P>-<AAAA>-0002` pour B ; la table contient exactement ces deux
     numéros pour l'organisation. Messages d'assertion explicites (numéros et erreurs des deux processus).
- Comportement attendu sur ce commit : B, avec une autre clé, n'attend pas, obtient `0001`, se bloque sur
  l'index unique puis échoue en `UniqueViolation` à la libération de A. Le test échoue sur « B n'a pas
  attendu le verrou », sortie à l'appui (même numéro rendu deux fois). Les deux paramètres sont rouges.
- `test_numbering.py`, caractérisation (verte dès ce commit, prouve l'absence de régression ensuite) :
  CA4.1 (première de l'année `0001`, puis `0002` après insertion, pour DV par `generate_number` et BC par
  `_next_number`) ; CA4.2 (un FA inséré ne fait pas avancer AV ; un BC ne fait pas avancer BL).
- Fait quand : commit poussé seul ; job `backend` de son SHA terminé, **rouge** sur les deux cas de
  `test_numbering_concurrency.py` et sur eux seuls (numéro d'exécution GitHub noté dans la note de
  livraison) ; `test_numbering.py` vert. Couvre CA2.1, CA2.2, CA2.4, CA4.1, CA4.2 et la moitié rouge de CA2.3.
- Tests à écrire : ceux du périmètre (intégration sur la base jetable, deux processus du système).
- Zone critique : non (tests seulement, hors barrière). `usine.py verif` refusera ce SHA : c'est attendu,
  aucune livraison ne part de lui.
- Dépend de : -

### T2 - Calculer la clé de verrou de numérotation par une règle stable unique
- Périmètre : `backend/app/services/numbering.py` (ajout de `sequence_lock_key` et `lock_sequence`,
  remplacement des lignes 69 à 72, docstring de tête complétée de PJ, AT, SA et de la règle de verrou),
  `backend/app/services/executions.py` (lignes 45 et 46 et import), `backend/app/setup/service.py`
  (commentaire de la ligne 432 seulement), `backend/tests/test_numbering.py` (ajout des tests CA3).
  **Aucune modification** de `test_numbering_concurrency.py` ni de `numbering_worker.py`.
- Tests ajoutés à `test_numbering.py` :
  - CA3.1 : deux sous-processus `python -c` (`PYTHONHASHSEED=1` et `2`) impriment
    `sequence_lock_key(<org fixe>, "FA", 2026)` et `hash(("a", "b"))` ; la clé est identique, le `hash()`
    différent (preuve que les graines changent bien le hasard du processus).
  - CA3.2 : la clé diffère quand seule change l'organisation, la séquence (FA/AV, BC/BL) ou l'année ;
    la même clé sort pour un `UUID` et pour son texte.
  - CA3.3 : sur base, dans une transaction, `generate_number("invoice", ...)` puis lecture de `pg_locks`
    pour `pg_backend_pid()` : un seul verrou `advisory`, `objsubid = 2` (forme à deux clés), `classid` et
    `objid` égaux aux deux clés lues en non signé (`k & 0xFFFFFFFF`) ; idem pour `_next_number(..., "order")`.
    Puis `pg_advisory_xact_lock(SETUP_LOCK_KEY)` donne `objsubid = 1` : espaces distincts, exclusion par
    construction.
- Fait quand : commit unique contenant le code et les tests CA3 (barrière zone critique satisfaite sans
  dérogation), poussé ; job `backend` vert, `test_numbering_concurrency.py` vert sans modification
  (`git diff <SHA T1> <SHA T2> -- backend/tests/test_numbering_concurrency.py backend/tests/numbering_worker.py`
  vide, cité) ; job `frontend` vert ; `python3 ~/.claude/usine/usine.py verif` accepté. Note de livraison :
  `grep -rn "hash(" backend/app` sans clé de verrou (CA3.4) ; lecture des appelants (CA4.3) : `invoices.py`
  137, 534, 584, 598, 654 ; `quotes.py` 185, 565 ; `contracts.py` 81, 296 ; `document_import.py` 1097, 1185 ;
  `attachment.py` 83 ; `billing.py` 1156 ; `executions.py` 273, avec pour chacun la ligne du `commit` qui
  suit l'écriture du document. Couvre CA2.3 (vert), CA3.1 à CA3.4, CA4.3, CA5.
- Zone critique : **oui** (`numbering.py`, `executions.py`).
- Dépend de : T1 (contrôles rouges de T1 observés et notés avant de pousser T2).

Taille estimée hors tests : T2 environ 35 lignes. Aucune tâche n'approche 800.

Clôture (hors tâches de développement) : l'analyste met à jour les specs de référence listées par la spec
(01, 18, 07 ligne 422 : « espace de verrous à deux clés, distinct de la forme à une clé de `/setup` », 02,
00, fiche section 7). Aucun document d'architecture du dépôt ne décrit la structure touchée : rien à créer.

## Décisions du propriétaire

Aucune ne bloque ce sujet. Celles de la spec restent au tableau (Q1 lecture des contraintes du serveur,
Q2 migration des uniques par organisation), avec leurs réponses par défaut.

Décisions prises à sa place (réversibles) :
- Forme à deux clés et SHA-256 de la bibliothèque standard (approche C) ; aucune dépendance ajoutée.
- Clé par préfixe et non par `doc_type` ; l'ancienne clé d'exécution `exec_<type>` disparaît.
- Commentaire de `setup/service.py` corrigé dans T2 (sans toucher la valeur du verrou).

## Risques

- **Test instable en CI** (attente trop courte, processus lent au démarrage) : chaque attente est bornée et
  généreuse (30 s pour `held`, 10 s pour voir B en attente) ; sur un faux rouge, la sortie complète des deux
  processus est dans le message d'assertion. Un processus resté bloqué est tué dans le `finally` : le job ne
  peut pas pendre jusqu'à sa limite de 20 minutes.
- **Rouge non obtenu sur T1** (les deux `hash()` tomberaient par hasard sur la même clé, environ 1 sur 2^31 avec
  identifiant et graines fixes) : se verrait sur les contrôles de T1 ; on change alors la constante
  d'organisation du test dans T1, avant T2.
- **Bascule d'année pendant le test** (31 décembre à minuit, UTC) : `date.today()` des deux processus
  pourrait différer ; improbable, se verrait par un numéro d'une autre année dans le message.
- **Déploiement pendant que l'ancien code tourne** : ancienne et nouvelle clés ne s'excluent pas pendant la
  bascule ; sur le serveur de test un seul processus numérote et `--reload` arrête l'ancien avant le nouveau
  (spec, Constat) : sans effet. Les contraintes uniques existantes transformeraient un éventuel doublon FA,
  AV, DV, CT, BC, BL, AT, SA en erreur, pas en donnée fausse.
- **Paramètres asyncpg** : la forme à deux clés n'a qu'une surcharge `(integer, integer)` ; les `CAST` la
  rendent explicite. Se verrait par CA3.3 et par le test de concurrence au vert de T2.
- **Appelant qui valide entre numéro et écriture** (CA4.3) : lecture de chaque appelant dans T2 ; un écart
  trouvé va au tableau, il n'élargit pas T2.
