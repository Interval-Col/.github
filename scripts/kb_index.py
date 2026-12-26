#!/usr/bin/env python3
"""Build a KB's kb-index.json, v5 — the one index schema every KB publishes.

Task 1.2 of `pharos-llm-proxy/plans/nerea-con-conocimiento-plan.md`. It replaces
the two builders that grew apart: `biuman-kb/site/build_docs.py` (v2) and
`lch-kb/site/build_index.py` (v4). One index is read by two kinds of consumer:
every Nerea's embedder and every «Conocimiento» view. One source, two readers.

What v5 adds, and why each piece exists:

- **`audience` is validated against D1, and an unknown value FAILS the build.**
  v2 and v4 coerced it to `liderazgo`, the most closed tier. That fails safe for
  a typo, but it fails *silent*: `servicio-al-cliente` and `ti` did not exist, so
  the customer-service and IT guides became `liderazgo` and no Nerea could serve
  them. A build that stops and says so is the fix.
- **`publico` is never inferred, and needs `vigente`** (the lch-kb rule): a draft
  marked `publico` drops to `staff`, with a warning, until Quality approves it.
- **`vigente_only` roots serve only `vigente` articles** (pharos-documentacion,
  gestion-documental plan 1.3, Decision G8). A KB may mix a root of controlled
  documents that enter as drafts (`lch-admin-kb/cumplimiento/`) with roots whose
  drafts are fine to serve. Every consumer serves every status it is given, so the
  filter lives HERE, once, where every consumer reads: a non-`vigente` article under
  such a root never enters the index, and the build says how many it left out.
- **`content_hash`** per article (sha256 of `body_md`). `corpus_verify.py`
  compares it with the hash the embedder stored: an edited article keeps its
  slug, so a slug check passes on stale chunks.
- **A `TRA` (work) document marked `vigente` never enters the index.** It is an
  uncontrolled type: nobody signs it and it makes no rules, and `vigente` is what
  consumers serve. Its drafts stay: no consumer serves them.
- **`verificacion`**: optional questions with a known answer, from frontmatter:

      verificacion:
        - pregunta: "¿Cuánto dura el bloqueo del SSO?"
          debe-decir: "5 minutos"
        - pregunta: "¿Cómo entra un médico al portal?"
          debe-citar: servicio-al-cliente/portal-de-resultados/ingreso-pacientes-y-medicos

  `debe-citar` defaults to the article itself. It can also be a LIST — the answer
  passes if it cites ANY of them — for a fact that lives in two twin guides
  (e.g. the IT and the customer-service versions of the same procedure): an app
  granted both may ground on either, and requiring one would fail a right answer
  (measured on Pháros TI, 2026-09-30). An app granted only one of them still has
  to cite that one, since it can retrieve nothing else.

      verificacion:
        - pregunta: "¿Cuántos códigos se pueden pedir por hora?"
          debe-decir: "5 por hora"
          debe-citar: [servicio-al-cliente/portal/ingreso, mesa-de-ayuda-ti/portal/ingreso]

  The same questions can live OUTSIDE the article, in a `verificacion.yml` at the
  KB's root, where each item also names its `documento` (the slug). That is the
  place for a controlled document in force: its file only changes with a new signed
  version (RFC 0041), and a question that tests Nerea is not part of what was signed.

      verificacion:
        - documento: protocolos/ejemplo
          pregunta: "¿Cuánto dura el bloqueo del SSO?"
          debe-decir: "5 minutos"

  Both places add up. A `documento` that is not an article fails the build: a
  question that silently attaches to nothing is a check that stopped checking.

Layout and allowed audiences come from `corpus-registry.yml`, not from here, so
a KB never carries its own copy of the rules.

Usage:
    python3 scripts/kb_index.py --kb biuman-kb --root ../biuman-kb --out kb-index.json
    python3 scripts/kb_index.py --kb biuman-kb --root ../biuman-kb --compare old-index.json

Exit codes: 0 built · 1 the KB is invalid (every problem is listed) · 2 usage.
Stdlib only.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from corpus_lib import AUDIENCES, ParseError, RegistryError, load_registry, parse_yaml  # noqa: E402

VERSION = 5
STATUS_PUBLICABLE = "vigente"
STATUS_RETIRADO = "obsoleto"
VERIFICACION_FILE = "verificacion.yml"
DEFAULT_REGISTRY = Path(__file__).resolve().parent.parent / "corpus-registry.yml"

_FM = re.compile(r"^---[ \t]*\n(.*?)\n---[ \t]*\n?(.*)$", re.S)
_LINK = re.compile(r"(\[[^\]]*\]\()([^)\s#]+)(#[^)]*)?(\))")
# The code of a work document, mistyped or not (case, separator, `ANEXO-` before it).
_TRABAJO = re.compile(r"(?:ANEXO[-_ ])?TRA(?![A-Z0-9])")
_HEADING = re.compile(r"^#{1,3} +(.+)$", re.M)
_MD_STRIP = re.compile(r"[#>*`_\[\]()|]|!\[|--+")


class KbError(Exception):
    pass


# ── Parsing ───────────────────────────────────────────────────────────


def split_frontmatter(text: str, path: str) -> tuple[dict, str]:
    """(meta, body). Flat `key: value` plus block lists (`verificacion:`).
    A leading BOM (Notepad's UTF-8) is dropped first: with it `^---` did not match,
    the frontmatter was silently ignored, and a draft fell back to the KB's default
    status — `vigente` for biuman-kb, which non-technical staff edit. (CRLF is
    already folded by `read_text`; the replace covers callers passing raw text.)"""
    text = text.lstrip("\ufeff").replace("\r\n", "\n")
    m = _FM.match(text)
    if not m:
        return {}, text
    try:
        meta = parse_yaml(m.group(1), path)
    except ParseError as exc:
        raise KbError(f"frontmatter: {exc}") from exc
    return meta, m.group(2)


def _text(v) -> str:
    return "" if v is None else str(v).strip()


def plain(body: str, words: int) -> str:
    txt = _MD_STRIP.sub(" ", body)
    return " ".join(re.sub(r"\s+", " ", txt).split()[:words])


def first_h1(body: str) -> str:
    for line in body.splitlines():
        if line.startswith("# "):
            return line[2:].strip()
    return ""


def content_hash(body_md: str) -> str:
    return "sha256:" + hashlib.sha256(body_md.encode("utf-8")).hexdigest()


def rewrite_links(body: str, src_rel: str, indexed: set[str], blob: str) -> str:
    """Links to another indexed article stay; any other relative link becomes an
    absolute GitHub URL, so it works wherever the index is rendered."""

    def repl(m: re.Match[str]) -> str:
        target = m.group(2)
        if re.match(r"^[a-z]+://|^mailto:", target):
            return m.group(0)
        resolved = os.path.normpath(os.path.join(os.path.dirname(src_rel), target))
        if resolved in indexed:
            return m.group(0)
        return f"{m.group(1)}{blob}/{resolved}{m.group(3) or ''}{m.group(4)}"

    return _LINK.sub(repl, body)


# ── Audience ──────────────────────────────────────────────────────────


def audience_of(meta: dict, area: str, kb: dict, status: str, slug: str, warn) -> str:
    raw = meta.get("audience")
    # `[staff]` is how pharos-documentacion writes it, and a signed document cannot be edited to fix
    # it. One value is one audience; two or more stay an error, since a document has only one.
    if isinstance(raw, list) and len(raw) == 1:
        raw = raw[0]
    declared = _text(raw).lower()
    if declared:
        if declared not in AUDIENCES:
            raise KbError(f"audience «{declared}» is not in D1 {list(AUDIENCES)}")
        if declared not in kb["audiences"]:
            raise KbError(
                f"audience «{declared}» is not allowed in {kb['id']} "
                f"(corpus-registry.yml allows {kb['audiences']})"
            )
        if declared == "publico" and status != STATUS_PUBLICABLE:
            warn(f"{slug}: «audience: publico» on a «{status}» article — served as `staff` "
                 f"until it is {STATUS_PUBLICABLE}.")
            return _allowed_default("staff", kb, "«audience: publico» on a draft falls back to")
        return declared
    default = "liderazgo" if area in kb["liderazgo_areas"] else "staff"
    return _allowed_default(default, kb, "declares no audience, so it defaults to")


def _allowed_default(audience: str, kb: dict, why: str) -> str:
    """An INFERRED audience must be one this KB allows, like a declared one.

    Otherwise the build stays green and the article is silently served to no one: in
    `plataforma-llm` (audiences [ti]) an article without `audience` became `staff`,
    which nothing grants (Codex on .github#273). Fail and say what to declare.
    """
    if audience not in kb["audiences"]:
        raise KbError(
            f"{why} «{audience}», which {kb['id']} does not allow "
            f"(corpus-registry.yml allows {kb['audiences']}) — declare `audience:`"
        )
    return audience


def load_verificacion(root: Path) -> dict[str, list[dict]]:
    """Questions kept outside the articles, grouped by slug. No file ⇒ none."""
    path = root / VERIFICACION_FILE
    if not path.is_file():
        return {}
    try:
        data = parse_yaml(path.read_text(encoding="utf-8").lstrip("\ufeff"), VERIFICACION_FILE)
    except ParseError as exc:
        raise KbError(str(exc)) from exc
    if set(data) != {"verificacion"} or not isinstance(data["verificacion"], list):
        raise KbError(f"{VERIFICACION_FILE}: expected one `verificacion:` list and nothing else")
    out: dict[str, list[dict]] = {}
    for i, item in enumerate(data["verificacion"], 1):
        documento = item.get("documento") if isinstance(item, dict) else None
        if not isinstance(documento, str) or not documento.strip():
            raise KbError(f"{VERIFICACION_FILE} #{i}: `documento` (the article's slug) is required")
        rest = {k: v for k, v in item.items() if k != "documento"}
        out.setdefault(documento.strip(), []).append(rest)
    return out


def verificacion_of(raw, slug: str) -> list[dict]:
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise KbError("`verificacion` must be a list of `- pregunta: …` items")
    out = []
    for i, item in enumerate(raw, 1):
        if not isinstance(item, dict) or not _text(item.get("pregunta")):
            raise KbError(f"verificacion #{i}: `pregunta` is required")
        unknown = set(item) - {"pregunta", "debe-citar", "debe-decir"}
        if unknown:
            raise KbError(f"verificacion #{i}: unknown key(s) {sorted(unknown)}")
        out.append({
            "pregunta": _text(item["pregunta"]),
            "debe_citar": _debe_citar(item.get("debe-citar"), slug, i),
            "debe_decir": _text(item.get("debe-decir")),
        })
    return out


def _debe_citar(raw, slug: str, i: int) -> str | list[str]:
    """One slug (the index keeps a plain string, as before) or several — any-of.
    Absent ⇒ the article itself. An empty or malformed list is an error, never a
    silent default: a check that quietly stops checking is how a corpus rots."""
    if isinstance(raw, list):
        slugs = [_text(s) for s in raw]
        if not slugs or any(not s or isinstance(r, (list, dict)) for s, r in zip(slugs, raw)):
            raise KbError(f"verificacion #{i}: `debe-citar` must be a slug or a list of slugs")
        slugs = list(dict.fromkeys(slugs))
        return slugs[0] if len(slugs) == 1 else slugs
    if isinstance(raw, dict):
        raise KbError(f"verificacion #{i}: `debe-citar` must be a slug or a list of slugs")
    return _text(raw) or slug


# ── Build ─────────────────────────────────────────────────────────────


def discover(root: Path, kb: dict) -> list[str]:
    """Root-relative paths (with `.md`) of every article, sorted by name."""
    skip = set(kb["skip"])
    found = []
    for area in kb["roots"]:
        base = root / area
        if not base.is_dir():
            raise KbError(f"root `{area}/` does not exist in {root}")
        pattern = "**/*.md" if kb.get("recursive") else "*.md"
        for f in base.glob(pattern):
            rel = f.relative_to(root).as_posix()
            if f.name == "README.md" or f.stem in skip or rel[:-3] in skip:
                continue
            found.append(rel)
    # By-name sort: deterministic across OSes.
    return sorted(found)


def build(root: Path, kb: dict, source_commit: str = "local", warn=print) -> dict:
    blob = f"https://github.com/Interval-Col/{kb['repo']}/blob/main"
    rels = discover(root, kb)
    indexed = set(rels)
    problems: list[str] = []
    articles = []
    try:
        aparte = load_verificacion(root)
    except KbError as exc:
        problems.append(str(exc))
        aparte = {}
    for slug in sorted(aparte.keys() - {rel[:-3] for rel in rels}):
        problems.append(f"{VERIFICACION_FILE}: `documento: {slug}` is not an article of {kb['id']}")
    solo_vigente = set(kb.get("vigente_only") or [])
    dejados = 0
    retirados = 0
    for rel in rels:
        slug = rel[:-3]
        try:
            meta, body = split_frontmatter((root / rel).read_text(encoding="utf-8"), rel)
            # The declared area wins (lch-kb files live in `fase-0/` but belong to real
            # areas); the folder is the fallback, which is biuman-kb's layout.
            area = _text(meta.get("area")) or rel.split("/", 1)[0]
            status = (_text(meta.get("status")) or kb["default_status"]).lower()
            # Decided on the ROOT the file sits in, never on its declared area: an
            # article cannot talk itself out of the filter.
            if rel.split("/", 1)[0] in solo_vigente and status != STATUS_PUBLICABLE:
                dejados += 1
                if slug in aparte:
                    warn(f"{VERIFICACION_FILE}: the questions for {slug} are idle — it is not "
                         f"`{STATUS_PUBLICABLE}`, so it is not in the index.")
                continue
            # A retired document is never guidance: left out of every KB, whatever its root.
            if status == STATUS_RETIRADO:
                retirados += 1
                if slug in aparte:
                    warn(f"{VERIFICACION_FILE}: the questions for {slug} are idle — it is "
                         f"`{STATUS_RETIRADO}`, so it is not in the index.")
                continue
            if status == STATUS_PUBLICABLE and _TRABAJO.match(_text(meta.get("codigo")).upper()):
                warn(f"{slug}: a `TRA` (work) document cannot be `{STATUS_PUBLICABLE}` — "
                     "left out of the index.")
                continue
            body_md = rewrite_links(body, rel, indexed, blob).strip()
            article = {
                "slug": slug,
                "area": area,
                "title": _text(meta.get("title")) or first_h1(body) or Path(rel).stem,
                "status": status,
                "audience": audience_of(meta, area, kb, status, slug, warn),
                "content_hash": content_hash(body_md),
                "created": _text(meta.get("created")),
                "updated": _text(meta.get("updated")),
                "owner": _text(meta.get("owner")) or _text(meta.get("elaborado_por")),
                "fuente": _text(meta.get("fuente")),
                "url": f"/{slug}/" if kb["url"] == "site" else f"{blob}/{rel}",
                "excerpt": plain(body_md, 40),
                "text": plain(body_md, 5000),
                "body_md": body_md,
                "headings": _HEADING.findall(body_md),
                "verificacion": (verificacion_of(meta.get("verificacion"), slug)
                                 + verificacion_of(aparte.get(slug), slug)),
            }
            # Controlled-document fields (lch-kb, ISO 15189): kept when present.
            for key in ("tipo", "codigo", "version"):
                if _text(meta.get(key)):
                    article[key] = _text(meta[key])
            control = {
                k: _text(meta.get(k))
                for k in ("elaborado_por", "revisado_por", "conformidad_calidad",
                          "aprobado_por", "ciclo_revision", "proxima_revision")
                if _text(meta.get(k))
            }
            if control:
                article["control"] = control
            articles.append(article)
        except KbError as exc:
            problems.append(f"{rel}: {exc}")
    if dejados:
        warn(f"{kb['id']}: {dejados} article(s) left out — not `{STATUS_PUBLICABLE}` under a "
             f"vigente_only root {sorted(solo_vigente)}")
    if retirados:
        warn(f"{kb['id']}: {retirados} article(s) left out — `{STATUS_RETIRADO}`")
    if problems:
        raise KbError("\n".join(f"- {p}" for p in problems))
    if not articles:
        raise KbError(f"{kb['id']}: zero articles under {kb['roots']} — an empty index is a "
                      "failed build, not a quiet one")
    return {
        "version": VERSION,
        "kb": kb["id"],
        "source_commit": source_commit,
        "audiences": list(AUDIENCES),
        "article_count": len(articles),
        "articles": articles,
    }


# ── Parity check (Done-when of Phase 1) ───────────────────────────────

#: What "identical in content" means across versions. Derived fields (excerpt,
#: text, headings) and new ones (content_hash, verificacion) are left out.
CONTENT_FIELDS = ("area", "title", "status", "audience", "body_md", "url")


def compare(new: dict, old: dict) -> list[str]:
    a = {x["slug"]: x for x in new["articles"]}
    b = {x["slug"]: x for x in old["articles"]}
    diffs = [f"only in v{new['version']}: {s}" for s in sorted(a.keys() - b.keys())]
    diffs += [f"only in v{old.get('version')}: {s}" for s in sorted(b.keys() - a.keys())]
    for slug in sorted(a.keys() & b.keys()):
        for f in CONTENT_FIELDS:
            # v5 strips `body_md`; v2 kept the leading/trailing newlines. Content is
            # the text, not its padding.
            x, y = a[slug].get(f), b[slug].get(f)
            if f == "body_md" and isinstance(x, str) and isinstance(y, str):
                x, y = x.strip(), y.strip()
            if x != y:
                diffs.append(f"{slug}: `{f}` differs")
    return diffs


def main() -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    ap.add_argument("--kb", required=True, help="the KB id in corpus-registry.yml")
    ap.add_argument("--root", required=True, help="checkout of the KB repo")
    ap.add_argument("--registry", default=str(DEFAULT_REGISTRY))
    ap.add_argument("--out", help="write the index here")
    ap.add_argument("--compare", help="an older kb-index.json to diff content against")
    args = ap.parse_args()

    try:
        reg = load_registry(Path(args.registry).read_text(encoding="utf-8"), args.registry)
    except (OSError, RegistryError) as exc:
        print(f"::error::corpus-registry.yml is invalid:\n{exc}", file=sys.stderr)
        return 2
    kb = reg["kbs"].get(args.kb)
    if kb is None:
        print(f"::error::kb `{args.kb}` is not in {args.registry}", file=sys.stderr)
        return 2

    try:
        index = build(Path(args.root), kb, os.environ.get("GIT_SHA", "local"),
                      warn=lambda m: print(f"::warning::{m}"))
    except KbError as exc:
        print(f"::error::{args.kb}: the index cannot be built:\n{exc}", file=sys.stderr)
        return 1

    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n",
                                  encoding="utf-8")
    by_aud: dict[str, int] = {}
    for a in index["articles"]:
        key = f"{a['audience']}/{a['status']}"
        by_aud[key] = by_aud.get(key, 0) + 1
    print(f"{args.kb}: v{VERSION}, {index['article_count']} articles — "
          + ", ".join(f"{k}: {n}" for k, n in sorted(by_aud.items())))

    if args.compare:
        old = json.loads(Path(args.compare).read_text(encoding="utf-8"))
        diffs = compare(index, old)
        if diffs:
            print(f"content differs from v{old.get('version')}:")
            print("\n".join(f"  - {d}" for d in diffs))
            return 1
        print(f"content identical to v{old.get('version')} "
              f"({len(old['articles'])} articles, fields: {', '.join(CONTENT_FIELDS)})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
