# Kerpta - Application comptable web francaise
# Copyright (C) 2026 Emmanuel Kervizic
# Licence : AGPL-3.0 - https://www.gnu.org/licenses/agpl-3.0.html

"""Tests de la décision de la commande de vérification (sans réseau)."""

import unittest

from ci_status import gh_failure, verdict

SHA = "0123456789abcdef0123456789abcdef01234567"


def run(name: str, status: str = "completed", conclusion: str | None = "success") -> dict:
    return {"name": name, "status": status, "conclusion": conclusion}


GREEN = [run("backend"), run("frontend")]


class VerdictTests(unittest.TestCase):
    def assert_refus(self, runs: list[dict], *fragments: str) -> str:
        ok, message = verdict(SHA, runs)
        self.assertFalse(ok)
        self.assertIn(SHA, message)
        for fragment in fragments:
            self.assertIn(fragment, message)
        return message

    def test_vert_quand_les_deux_controles_requis_reussissent(self):
        ok, message = verdict(SHA, GREEN)
        self.assertTrue(ok)
        self.assertIn(SHA, message)
        self.assertIn("verts", message)

    def test_refus_sans_aucun_controle(self):
        self.assert_refus([], "aucun contrôle")

    def test_refus_si_frontend_absent(self):
        self.assert_refus([run("backend")], "requis absent : frontend")

    def test_refus_si_requis_en_cours_ou_en_attente(self):
        for status in ("in_progress", "queued"):
            with self.subTest(status=status):
                self.assert_refus(
                    [run("backend"), run("frontend", status, None)], "en cours", "frontend"
                )

    def test_refus_si_requis_termine_sans_succes(self):
        for conclusion in ("failure", "cancelled", "timed_out", "skipped"):
            with self.subTest(conclusion=conclusion):
                self.assert_refus(
                    [run("backend", conclusion=conclusion), run("frontend")],
                    f"backend ({conclusion})",
                )

    def test_refus_si_autre_controle_en_echec(self):
        self.assert_refus(GREEN + [run("lint", conclusion="failure")], "lint (failure)")

    def test_autre_controle_neutre_accepte(self):
        ok, _ = verdict(SHA, GREEN + [run("lint", conclusion="neutral")])
        self.assertTrue(ok)

    def test_refus_si_autre_controle_en_cours(self):
        self.assert_refus(GREEN + [run("lint", "in_progress", None)], "en cours", "lint")

    def test_tous_les_problemes_sont_listes(self):
        self.assert_refus(
            [run("backend", conclusion="failure"), run("lint", "queued", None)],
            "requis absent : frontend",
            "backend (failure)",
            "en cours",
            "lint",
        )


class GhFailureTests(unittest.TestCase):
    def test_commit_inconnu_de_github(self):
        self.assertEqual(gh_failure(f"gh: No commit found for SHA: {SHA} (HTTP 422)"), "absent")

    def test_jeton_invalide_vaut_injoignable(self):
        self.assertEqual(gh_failure("gh: Bad credentials (HTTP 401)"), "injoignable")

    def test_erreur_reseau_vaut_injoignable(self):
        self.assertEqual(
            gh_failure("error connecting to api.github.com\ncheck your internet connection"),
            "injoignable",
        )


if __name__ == "__main__":
    unittest.main()
