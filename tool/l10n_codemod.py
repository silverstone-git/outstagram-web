"""Wrap user-visible text in tr() and collect the English catalog (languages plan Phase 3,
../outstagram_mobile/docs/i18n.md). The admin panel stays English.

    python tool/l10n_codemod.py            # rewrite src/, write i18n/strings.json
    python tool/l10n_codemod.py --check    # list what would change
    python tool/l10n_codemod.py --catalog  # rebuild i18n/strings.json from the tr('…') calls in src/

Positions: JSX text nodes between tags (`<p>Save</p>` -> `<p>{tr('Save')}</p>`), the attributes placeholder /
aria-label / title / label / alt with a plain "…" value, and toast('…') / toast.success|error|info|message('…').
Text mixed with {expressions} inside one node is left alone. New code: write tr('…') yourself, then --catalog and
translate (outstagram-server: python -m forge.translate.ui --in i18n/strings.json --out public/i18n).
"""
from __future__ import annotations

import html
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
CATALOG = ROOT / "i18n" / "strings.json"
SKIP_DIRS = ("features/admin/", "components/ui/", "components/Brand.tsx")  # the brand name is never translated
T_FILE = SRC / "lib" / "tr.ts"

TEXT = re.compile(r"(?<=[\w\"'}/])>([^<>{}`]*[A-Za-z]{2,}[^<>{}`]*)<(?=[/A-Za-z])")
ATTR = re.compile(r"\b(placeholder|aria-label|title|label|alt)=\"([^\"{}]*[A-Za-z]{2,}[^\"{}]*)\"")
TOAST = re.compile(r"\btoast(?:\.(?:success|error|info|message|warning))?\(\s*'((?:[^'\\\n]|\\.)*[A-Za-z]{2,}(?:[^'\\\n]|\\.)*)'")
# {cond ? 'Open app' : 'Log in'} in JSX: both branches UI-like (start with a capital letter, so class names and
# variants are never touched)
_UI = r"'([A-Z][a-z'][^'\\\n{}]*)'"
TERNARY = re.compile(r"(\?\s*)" + _UI + r"(\s*:\s*)" + _UI)
BAD = re.compile(r"=|;|&&|\|\||=>|\breturn\b|\bconst\b|\s\?\s|^\s*[):]|[(:]\s*$")


def lit(s: str) -> str:
    return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"


def rewrite(src: str, keys: set) -> tuple[str, int]:
    n = 0

    def text(m):
        nonlocal n
        raw = m.group(1)
        if BAD.search(re.sub(r"&#?\w+;", "", raw)):
            return m.group(0)
        body = re.sub(r"\s+", " ", html.unescape(raw)).strip()
        if not body or len(re.findall(r"[A-Za-z]", body)) < 2:
            return m.group(0)
        lead = raw[: len(raw) - len(raw.lstrip())]
        trail = raw[len(raw.rstrip()):]
        # JSX keeps a single inline space next to the text; whitespace with a newline is dropped anyway
        lead = " " if lead and "\n" not in lead else lead
        trail = " " if trail and "\n" not in trail else trail
        keys.add(body)
        n += 1
        return ">" + lead + "{tr(" + lit(body) + ")}" + trail + "<"

    def attr(m):
        nonlocal n
        body = html.unescape(m.group(2))
        keys.add(body)
        n += 1
        return f"{m.group(1)}={{tr({lit(body)})}}"

    def toast(m):
        nonlocal n
        body = re.sub(r"\\(.)", r"\1", m.group(1))
        keys.add(body)
        n += 1
        return m.group(0)[: m.start(1) - m.start(0) - 1] + "tr(" + lit(body) + ")"

    def branch(m):
        nonlocal n
        out = m.group(0)
        for g in (2, 4):
            body = re.sub(r"\\(.)", r"\1", m.group(g))
            keys.add(body)
            n += 1
        return (m.group(1) + "tr(" + lit(re.sub(r"\\(.)", r"\1", m.group(2))) + ")" + m.group(3)
                + "tr(" + lit(re.sub(r"\\(.)", r"\1", m.group(4))) + ")") if out else out

    src = TEXT.sub(text, src)
    src = ATTR.sub(attr, src)
    src = TOAST.sub(toast, src)
    src = TERNARY.sub(branch, src)
    return src, n


def add_import(path: Path, src: str) -> str:
    rel = os.path.relpath(T_FILE.with_suffix(""), path.parent).replace(os.sep, "/")
    if not rel.startswith("."):
        rel = "./" + rel
    names = [n for n in ("tr", "t_") if re.search(rf"(?<![\w.]){n}\(", src)] or ["tr"]
    line = f"import {{ {', '.join(names)} }} from '{rel}';"
    have = re.search(r"import \{([^}]*)\} from '(?:[^']*/)?tr';", src)
    if have:
        got = {x.strip() for x in have.group(1).split(",") if x.strip()}
        if set(names) <= got:
            return src
        return src.replace(have.group(0), f"import {{ {', '.join(sorted(got | set(names)))} }} from '{rel}';")
    imports = list(re.finditer(r"^import [\s\S]*?;[ \t]*$", src, re.M))
    if not imports:
        return line + "\n" + src
    last = imports[-1]
    return src[:last.end()] + "\n" + line + src[last.end():]


CALL = re.compile(r"(?<![\w.])t(?:r|_)\(\s*'((?:[^'\\\n]|\\.)*)'")  # tr('…') and t_('…') markers


def catalog_from_src() -> list[str]:
    keys = set()
    for f in list(SRC.rglob("*.tsx")) + list(SRC.rglob("*.ts")):
        for m in CALL.finditer(f.read_text(encoding="utf-8")):
            keys.add(re.sub(r"\\(.)", r"\1", m.group(1)))
    return sorted(keys)


def main() -> None:
    check = "--check" in sys.argv
    if "--catalog" not in sys.argv:
        total = 0
        for f in sorted(SRC.rglob("*.tsx")):
            rel = f.relative_to(SRC).as_posix()
            if rel.startswith(SKIP_DIRS):
                continue
            src = f.read_text(encoding="utf-8")
            new, n = rewrite(src, set())
            if n:
                total += n
                if not check:
                    f.write_text(add_import(f, new), encoding="utf-8", newline="")
                print(f"{n:4} {rel}")
        print(f"{total} strings wrapped")
    if not check:
        keys = catalog_from_src()
        CATALOG.parent.mkdir(exist_ok=True)
        CATALOG.write_text(json.dumps(keys, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
        print(f"{len(keys)} catalog keys")


if __name__ == "__main__":
    main()
