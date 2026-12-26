#!/usr/bin/env python3
"""No NEW document enters a KB without a type and someone who answers for it.

Runs on a KB's pull request (`kb-publish.yml`), only on the documents the PR ADDS
under the KB's corpus roots. Modified documents are never checked, and neither is
what the index leaves out (README, `skip`) nor the app's working folders (`_…/`,
e.g. `_primer-pase/`). A file moved INTO the corpus from
outside it counts as new; a move inside the corpus does not.

The known types and the process/area/service codes are NOT listed here: they are
read from the organization's coding annex, which lives in lch-kb (tables 1 and 6
are the types; 3, 4 and 5 the numbers).

- Type: `codigo` is `<TYPE>-…`, TYPE from tables 1 and 6 (`ANEXO-<TYPE>-…` for an annex).
- Who answers: `owner:`, or a process/area/service number in the code
  (`P-SGI-720-01` → 720). Signer fields are never required, and an open doubt in
  the text never blocks a draft.
- A document loaded in bulk with `codigo_entrada: B` keeps the code of its source, so
  its type is not tested. It still needs a code and someone who answers.

Usage:
    kb_check.py --kb lch-kb --root . [--base HEAD^1] [--annex PATH] [--list] [--all]

`--list` only says whether there is anything to check (`hay=true|false`, for
$GITHUB_OUTPUT). `--all` checks the whole corpus instead of what was added.
Exit codes: 0 ok · 1 some new document fails · 2 usage or unreadable annex.
Stdlib only.
"""

from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from corpus_lib import RegistryError, load_registry  # noqa: E402
from kb_index import DEFAULT_REGISTRY, KbError, discover, split_frontmatter  # noqa: E402

#: The KBs whose documents carry a code of the scheme. Others are not checked.
TYPED_KBS = ("lch-kb", "lch-admin-kb")
ANNEX = "fase-0/ANEXO-SOP-000-01-tabla-de-codificacion.md"
_TYPE_TABLES, _NUMBER_TABLES = (1, 6), (3, 4, 5)


class AnnexError(Exception):
    pass


def read_annex(text: str) -> tuple[set[str], set[str]]:
    """(types, numbers) from the annex's «Código» columns. A table that is missing or
    empty is an error: an unreadable list must never pass or fail documents by guess."""
    tables: dict[int, set[str]] = {}
    for section in re.split(r"^(?=## )", text.replace("\r\n", "\n"), flags=re.M):
        m = re.match(r"## +Tabla +(\d+)\b", section)
        if not m:
            continue
        rows = [[c.strip().strip("`") for c in line.strip().strip("|").split("|")]
                for line in section.splitlines() if line.startswith("|")]
        if rows and "Código" in rows[0]:
            i = rows[0].index("Código")
            tables[int(m.group(1))] = {r[i] for r in rows[2:] if len(r) > i and r[i]}
    missing = [n for n in _TYPE_TABLES + _NUMBER_TABLES if not tables.get(n)]
    if missing:
        raise AnnexError(f"al anexo de codificación le faltan las tablas {missing}")
    return (set().union(*(tables[n] for n in _TYPE_TABLES)),
            set().union(*(tables[n] for n in _NUMBER_TABLES)))


def documents(root: Path, kb: dict) -> list[str]:
    """`discover` minus the `_…/` working folders: review evidence, not documents."""
    return [r for r in discover(root, kb) if not any(p.startswith("_") for p in r.split("/")[:-1])]


def added(root: Path, kb: dict, base: str) -> list[str]:
    """The corpus articles that `base..HEAD` brings in."""
    out = subprocess.run(
        ["git", "-C", str(root), "diff", "--name-status", "-z", "-M", "--diff-filter=AR",
         base, "HEAD"],
        check=True, capture_output=True, text=True, encoding="utf-8").stdout.split("\0")
    articles = set(documents(root, kb))
    found, i = [], 0
    while i < len(out) and out[i]:
        renamed = out[i].startswith("R")
        old = out[i + 1] if renamed else None
        new = out[i + 2 if renamed else i + 1]
        i += 3 if renamed else 2
        if new in articles and not (renamed and _was_article(old, kb)):
            found.append(new)
    return sorted(found)


def _was_article(rel: str, kb: dict) -> bool:
    """`discover`'s rules for a path that no longer exists."""
    path = Path(rel)
    parts = path.parts
    return (path.suffix == ".md" and len(parts) > 1 and parts[0] in kb["roots"]
            and (bool(kb.get("recursive")) or len(parts) == 2)
            and not any(p.startswith("_") for p in parts[:-1])
            and path.name != "README.md" and path.stem not in kb["skip"]
            and rel[:-3] not in kb["skip"])


def problem(meta: dict, types: set[str], numbers: set[str]) -> str:
    """What is missing and how to fix it, or "" when nothing is."""
    code = str(meta.get("codigo") or "").strip()
    example = "`codigo: GU-EXC-210-99` (tipo-macroproceso-proceso-consecutivo)"
    if not code:
        return (f"falta el código. Agrega al encabezado algo como {example}; "
                "los tipos están en ANEXO-SOP-000-01, tablas 1 y 6.")
    segments = code.removeprefix("ANEXO-").split("-")
    missing = []
    # B = the bulk load kept the source's code, which need not be of the scheme.
    if str(meta.get("codigo_entrada") or "").strip() != "B" and segments[0] not in types:
        missing.append(f"el código «{code}» no empieza por un tipo conocido. Usa uno de: "
                       f"{', '.join(sorted(types))} (ANEXO-SOP-000-01, tablas 1 y 6).")
    has_number = len(segments) > 2 and segments[2] in numbers
    if not has_number and not str(meta.get("owner") or "").strip():
        missing.append("no dice quién responde por él. Pon en el código el número de su "
                       f"proceso, como en {example}, o agrega `owner: <área>` al encabezado.")
    return " Además, ".join(missing)


def check(root: Path, rels: list[str], types: set[str], numbers: set[str]) -> list[tuple[str, str]]:
    failures = []
    for rel in rels:
        try:
            meta, _ = split_frontmatter((root / rel).read_text(encoding="utf-8"), rel)
            why = problem(meta, types, numbers)
        except UnicodeDecodeError:
            why = "no se puede leer: guárdalo en UTF-8."
        except KbError as exc:
            why = f"no se puede leer el encabezado: {exc}"
        if why:
            failures.append((rel, why))
    return failures


def escape(text: str, *, prop: bool = False) -> str:
    """For a GitHub workflow command; `prop` for a property such as `file=`."""
    text = text.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
    return text.replace(":", "%3A").replace(",", "%2C") if prop else text


def main() -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("--kb", required=True)
    ap.add_argument("--root", required=True)
    ap.add_argument("--registry", default=str(DEFAULT_REGISTRY))
    ap.add_argument("--base", default="HEAD^1", help="on a PR's merge commit, the base branch")
    ap.add_argument("--annex", help=f"default: <root>/{ANNEX}")
    ap.add_argument("--list", action="store_true", help="print hay=true|false and stop")
    ap.add_argument("--all", action="store_true", help="check every article, not only new ones")
    args = ap.parse_args()

    root = Path(args.root)
    try:
        kb = load_registry(Path(args.registry).read_text(encoding="utf-8"), args.registry)["kbs"].get(args.kb)
        if args.kb not in TYPED_KBS or kb is None:
            print("hay=false" if args.list else f"{args.kb}: sus documentos no llevan código; nada que revisar")
            return 0
        rels = documents(root, kb) if args.all else added(root, kb, args.base)
        if args.list:
            print(f"hay={'true' if rels else 'false'}")
            return 0
        annex = Path(args.annex or root / ANNEX)
        try:
            types, numbers = read_annex(annex.read_text(encoding="utf-8"))
        except UnicodeDecodeError:
            raise AnnexError(f"{annex} no está en UTF-8") from None
    except (OSError, RegistryError, KbError, AnnexError, subprocess.CalledProcessError) as exc:
        print(f"::error::{escape(f'no se pudo revisar {args.kb}: {exc}')}", file=sys.stderr)
        return 2

    failures = check(root, rels, types, numbers)
    for rel, why in failures:
        print(f"::error file={escape(rel, prop=True)}::{escape(f'{rel}: {why}')}")
    print(f"{args.kb}: {len(rels)} documento(s) revisado(s), {len(failures)} con faltantes")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
