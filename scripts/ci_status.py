# Kerpta - Application comptable web francaise
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Commande de vérification de l'usine : contrôles GitHub du commit HEAD.

Rend 0 si les contrôles requis du SHA de HEAD sont terminés et verts et
qu'aucun autre contrôle n'est en échec ; rend 1 dans tous les autres cas,
y compris GitHub injoignable ou gh non authentifié (refus dans le doute).
Ne patiente jamais. Bibliothèque standard seulement.
"""

import json
import subprocess
import sys

REQUIRED = ("backend", "frontend")
OTHER_FAILURES = ("failure", "cancelled", "timed_out", "action_required", "stale")
TIMEOUT = 30


def verdict(sha: str, runs: list[dict]) -> tuple[bool, str]:
    """Décide vert ou refus pour les contrôles `runs` du commit `sha`."""
    if not runs:
        return False, (
            f"aucun contrôle pour {sha} : envoi sans exécution, ou exécution pas encore "
            "créée ; relancer verif dans une minute"
        )
    names = {run["name"] for run in runs}
    problems = [f"contrôle requis absent : {name}" for name in REQUIRED if name not in names]
    pending = [run["name"] for run in runs if run["status"] != "completed"]
    for run in runs:
        if run["status"] != "completed":
            continue
        if run["name"] in REQUIRED:
            if run["conclusion"] != "success":
                problems.append(f"contrôle requis non vert : {run['name']} ({run['conclusion']})")
        elif run["conclusion"] in OTHER_FAILURES:
            problems.append(f"autre contrôle en échec : {run['name']} ({run['conclusion']})")
    if pending:
        problems.insert(
            0,
            f"contrôles en cours pour {sha} : {', '.join(pending)} ; "
            "relancer verif quand ils sont terminés",
        )
    if problems:
        return False, f"refus pour {sha} : " + " ; ".join(problems)
    return True, f"contrôles verts pour {sha} : {', '.join(REQUIRED)}"


def gh_failure(stderr: str) -> str:
    """Classe une erreur de gh : commit inconnu de GitHub, ou GitHub injoignable."""
    if "HTTP 422" in stderr or "No commit found" in stderr:
        return "absent"
    return "injoignable"


def unreachable(detail: str) -> int:
    first_line = detail.strip().splitlines()[0] if detail.strip() else ""
    print(f"GitHub injoignable ou gh non authentifié, refus dans le doute : {first_line}")
    return 1


def main() -> int:
    head = subprocess.run(
        ["git", "rev-parse", "HEAD"], capture_output=True, text=True, timeout=TIMEOUT
    )
    if head.returncode != 0:
        print(f"refus : impossible de lire le commit HEAD : {head.stderr.strip()}")
        return 1
    sha = head.stdout.strip()
    try:
        result = subprocess.run(
            ["gh", "api", f"repos/{{owner}}/{{repo}}/commits/{sha}/check-runs?per_page=100"],
            capture_output=True,
            text=True,
            timeout=TIMEOUT,
        )
    except FileNotFoundError:
        return unreachable("gh introuvable")
    except subprocess.TimeoutExpired:
        return unreachable(f"pas de réponse en {TIMEOUT} s")
    if result.returncode != 0:
        if gh_failure(result.stderr) == "absent":
            print(
                f"commit {sha} inconnu de GitHub : non envoyé ; git push, attendre les "
                "contrôles, relancer verif"
            )
            return 1
        return unreachable(result.stderr)
    try:
        runs = json.loads(result.stdout)["check_runs"]
    except (json.JSONDecodeError, KeyError, TypeError):
        return unreachable("réponse illisible")
    for run in runs:
        print(f"{run['name']}  {run['status']}  {run['conclusion']}")
    ok, message = verdict(sha, runs)
    print(message)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
