"""kb_check: a new document needs a known type and someone who answers for it."""

from __future__ import annotations

import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))

import kb_check  # noqa: E402

ANNEX = "\n".join(
    f"## Tabla {n} · t\n\n| Nombre | Código |\n|---|---|\n" + "".join(f"| x | `{c}` |\n" for c in codes)
    for n, codes in ((1, ["P", "IT"]), (3, ["210"]), (4, ["423"]), (5, ["441"]), (6, ["GU", "TRA"]))
)
TYPES, NUMBERS = kb_check.read_annex(ANNEX)
KB = {"roots": ["guias"], "skip": ["guion"], "recursive": True}


class AnnexTest(unittest.TestCase):
    def test_reads_types_and_numbers(self):
        self.assertEqual(TYPES, {"P", "IT", "GU", "TRA"})
        self.assertEqual(NUMBERS, {"210", "423", "441"})

    def test_a_missing_table_is_an_error_not_a_guess(self):
        with self.assertRaisesRegex(kb_check.AnnexError, "6"):
            kb_check.read_annex(ANNEX.split("## Tabla 6")[0])


class ProblemTest(unittest.TestCase):
    def why(self, **meta):
        return kb_check.problem(meta, TYPES, NUMBERS)

    def test_a_typed_code_with_its_process_passes_without_signers(self):
        for code in ("P-SGI-210-01", "ANEXO-IT-MDG-423-01-02", "GU-EXC-441-01"):
            self.assertEqual(self.why(codigo=code, elaborado_por=""), "", code)

    def test_a_bulk_loaded_source_code_skips_only_the_type_test(self):
        self.assertEqual(self.why(codigo="ZZ-EXC-210-01", codigo_entrada="B"), "")
        self.assertIn("tipo conocido", self.why(codigo="ZZ-EXC-210-01", codigo_entrada="A"))
        self.assertIn("falta el código", self.why(codigo_entrada="B"))
        why = self.why(codigo="ZZ-7", codigo_entrada="B")
        self.assertIn("quién responde", why)
        self.assertNotIn("tipo conocido", why)

    def test_no_code(self):
        self.assertIn("falta el código", self.why(owner="TI"))

    def test_unknown_type(self):
        self.assertIn("tipo conocido", self.why(codigo="ZZ-EXC-210-01"))

    def test_nobody_answers(self):
        self.assertIn("quién responde", self.why(codigo="GU-EXC-999-01"))
        self.assertEqual(self.why(codigo="GU-EXC-999-01", owner="TI"), "")

    def test_both_are_reported_in_one_line(self):
        why = self.why(codigo="FOR-SW-003")
        self.assertIn("tipo conocido", why)
        self.assertIn("quién responde", why)
        self.assertNotIn("\n", why)


class OutputTest(unittest.TestCase):
    def test_workflow_commands_are_escaped(self):
        self.assertEqual(kb_check.escape("50%\r\n::x, y"), "50%25%0D%0A::x, y")
        self.assertEqual(kb_check.escape("a:b,c%", prop=True), "a%3Ab%2Cc%25")

    def test_a_document_that_is_not_utf8_is_a_message_not_a_traceback(self):
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "a.md").write_bytes("código".encode("latin-1"))
            [(rel, why)] = kb_check.check(Path(tmp), ["a.md"], TYPES, NUMBERS)
        self.assertIn("UTF-8", why)


class AddedTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.git("init", "-q")

    def git(self, *args):
        subprocess.run(["git", "-C", str(self.root), "-c", "user.name=t", "-c", "user.email=t@example.com",
                        "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", *args], check=True)

    def write(self, rel, text):
        path = self.root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-qm", "c")

    def test_only_new_corpus_articles(self):
        self.write("guias/vieja.md", "vieja\n" * 20)
        self.write("guias/movida.md", "movida\n" * 20)
        self.write("fuera/borrador.md", "borrador\n" * 20)
        self.commit()
        self.write("guias/vieja.md", "vieja, corregida\n")
        self.write("guias/sub/nueva.md", "nueva\n")
        self.write("guias/README.md", "indice\n")
        self.write("guias/guion.md", "guion\n")
        self.write("guias/_primer-pase/evidencia.md", "evidencia\n")
        self.write("otra/aparte.md", "aparte\n")
        self.git("mv", "guias/movida.md", "guias/sub/movida.md")
        self.git("mv", "fuera/borrador.md", "guias/borrador.md")
        self.commit()
        self.assertEqual(kb_check.added(self.root, KB, "HEAD^1"),
                         ["guias/borrador.md", "guias/sub/nueva.md"])


if __name__ == "__main__":
    unittest.main()
