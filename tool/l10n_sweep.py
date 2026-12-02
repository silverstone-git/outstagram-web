"""Second pass after tool/l10n_codemod.py: the site text the position rules miss.

    python tool/l10n_sweep.py          # list candidates
    python tool/l10n_sweep.py --apply  # wrap them

1. JSX text mixed with simple {expressions}: `<p>{a}/{b} answered</p>` -> `<p>{tr('{p0}/{p1} answered', { p0: a, p1: b })}</p>`
   (only when every expression is a plain value: identifiers, member access, calls, arithmetic; no JSX, no ternary).
2. JSX text runs the first pass refused (`;`, `&&` in prose...): plain text between tags.
3. String literals in value positions that read like UI English: `label: 'Overview'`, `title: 'x'`, toast/alert/confirm
   messages, return values, ternary branches, array items. Never: imports, className/style/key/id/type/href/src/
   variant/size values, object keys, comparisons, index lookups, CSS-ish or path-ish text, the admin panel.
"""
from __future__ import annotations

import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
sys.path.insert(0, str(Path(__file__).resolve().parent))
from l10n_codemod import SKIP_DIRS, add_import, lit  # noqa: E402

NON_UI_PROPS = {"className", "class", "style", "key", "id", "type", "href", "src", "variant", "size", "name", "rel",
                "target", "role", "method", "mode", "align", "side", "inputMode", "autoComplete", "accept", "as",
                "htmlFor", "data-testid", "orientation", "position", "dir", "lang", "loading", "decoding", "fill",
                "stroke", "viewBox", "d", "xmlns", "path", "url", "code", "slug", "kind", "status", "theme", "color",
                "icon", "value", "defaultValue", "pattern", "step", "min", "max", "sizes", "media", "rootMargin"}
EXCLUDE_TEXT = {"Outstagram", "Outstagram Pro", "Pro", "Contributor", "LaTeX", "JSON", "Google", "Razorpay", "UPI",
                "Outsta"}
# whole files (topic/section names double as API keys, enum values, the English fallback, mock data, legal
# details), except the listed lines; and single lines
EXCLUDE_FILES = {"features/exams/engine.ts": {209, 210}, "features/exams/types.ts": set(), "types/post.ts": set(),
                 "lib/i18n.ts": {120, 121}, "features/public/routes.ts": {36}, "features/exams/Latex.tsx": set(),
                 "features/exams/figures.tsx": set()}
EXCLUDE_LINES = {("features/exams/ResultCard.tsx", 16), ("features/exams/QuestionChat.tsx", 26),
                 *(("services/api.ts", n) for n in list(range(215, 300)) + list(range(780, 800)))}


def ui_like(t: str) -> bool:
    plain = re.sub(r"\{\w+\}", "", t).strip()
    if not plain or plain in EXCLUDE_TEXT or plain.startswith(("Bearer", "Basic ")):
        return False
    if re.search(r"https?:|www\.|\.(tsx?|jsx?|json|svg|png|webp|css)\b|[a-z]_[a-z]|^[a-z0-9_-]+$|^[A-Z0-9_]+$|=|"
                 r"^[./#@]|\b(?:px|rem|vh|vw)\b|^[a-z]+(?:-[a-z0-9]+)+\b|:\w+|\$\{", plain):
        return False
    if re.search(r"\b(?:flex|grid|text-|bg-|border|rounded|w-|h-|p[xy]?-|m[xy]?-|gap-|items-|justify-)", plain):
        return False  # tailwind classes
    words = re.findall(r"[A-Za-z]{2,}", plain)
    if not words:
        return False
    return (" " in plain and len(words) >= 2) or bool(re.match(r"[A-Z][a-z]{2,}$", plain)) or \
        bool(re.match(r"[A-Z][a-z]+[ .!?…]", plain))


SIMPLE_EXPR = re.compile(r"^[\w.$?!()\[\]'\" +\-*/%,]+$")


def mixed_jsx(src: str, out: list):
    """`>text {expr} text<` runs inside one element."""
    for m in re.finditer(r"(?<=[\w\"'}/])>((?:[^<>{}]|\{[^{}<>]*\})*\{[^{}<>]*\}(?:[^<>{}]|\{[^{}<>]*\})*)<(?=/)", src):
        body = m.group(1)
        exprs = re.findall(r"\{([^{}]*)\}", body)
        if any(not SIMPLE_EXPR.match(e.strip()) or "tr(" in e or "?" in e or "&&" in e for e in exprs):
            continue
        text = re.sub(r"\{[^{}]*\}", "", body)
        if len(re.findall(r"[A-Za-z]{2,}", text)) < 1 or re.search(r"[;=]|=>", text):
            continue
        args, key, n = {}, [], 0
        for part in re.split(r"(\{[^{}]*\})", body):
            if part.startswith("{"):
                e = part[1:-1].strip()
                name = e if re.fullmatch(r"[A-Za-z_]\w*", e) else f"p{n}"
                if not re.fullmatch(r"[A-Za-z_]\w*", e):
                    n += 1
                args[name] = e
                key.append("{" + name + "}")
            else:
                key.append(html.unescape(part))
        k = re.sub(r"\s+", " ", "".join(key)).strip()
        if not ui_like(k) and not re.search(r"[a-z]{3,}", re.sub(r"\{\w+\}", "", k)):
            continue
        obj = ", ".join(n if n == v else f"{n}: {v}" for n, v in args.items())
        out.append((m.start(1), m.end(1), k, f"{{tr({lit(k)}, {{ {obj} }})}}"))


def literal_values(src: str, out: list):
    for m in re.finditer(r"""(?P<q>['"])(?P<body>(?:(?!(?P=q))[^\\\n]|\\.)*)(?P=q)""", src):
        s, e = m.span()
        body = re.sub(r"\\(.)", r"\1", m.group("body"))
        before = src[max(0, s - 50):s]
        after = src[e:e + 6]
        if re.search(r"\b(?:import|from|require)\s*\(?\s*$|\bt(?:r|_)\(\s*$", before):
            continue
        if not re.search(r"(?:[(,=?\[{+]|=>|\breturn|:|\|\||\?\?)\s*$", before):
            continue
        if re.search(r"(?:==|!=|===|!==|\[)\s*$", before) or re.match(r"\s*(?::|===?|!==?|\])", after):
            continue  # comparisons, keys, indexes
        prop = re.search(r"(?:\b([\w-]+)\s*[:=]\s*\{?\s*|\b([\w-]+)\s*\(\s*)$", before)
        name = prop and (prop.group(1) or prop.group(2))
        if name in NON_UI_PROPS or (name and re.match(r"(?:set|get|use|on|handle|fetch|post|patch|put|"
                                                          r"Cookies|localStorage|sessionStorage|navigate|"
                                                          r"querySelector|matchMedia|cn|clsx|twMerge|cva)", name)):
            continue
        if re.search(r"className=\{[^}]*$", before) or re.search(r"\bcn\([^)]*$", before):
            continue
        if not ui_like(body):
            continue
        jsx_attr = re.search(r"[A-Za-z-]=$", before)  # <X label="…">: an expression needs braces
        rep = f"tr({lit(body)})"
        out.append((s, e, body, "{" + rep + "}" if jsx_attr else rep))


def module_level(src: str, pos: int) -> bool:
    """Inside a top-level `const X = [...]`/`{...}` (evaluated once at import, before the language loads)."""
    start = src.rfind("\n", 0, pos)
    while start > 0:
        line_start = src.rfind("\n", 0, start) + 1
        line = src[line_start:start] if start > line_start else ""
        nxt = src[line_start:src.find("\n", line_start) if src.find("\n", line_start) > 0 else len(src)]
        if nxt and not nxt[0].isspace() and nxt[0] not in "}])/*":
            m = re.match(r"(?:export\s+)?(?:const|let|var)\s+\w+[^=]*=\s*(.*)", nxt)
            if not m:
                return False
            rest = m.group(1)
            if re.match(r"(?:async\s+)?(?:\(|function\b|\w+\s*=>|<)", rest) and not rest.startswith(("[", "{")):
                return False
            # an object of methods: strings inside a method body run at call time
            segment = src[line_start:pos]
            return not re.search(r"\)\s*(?::\s*[^{=;]+)?\{|=>", segment)
        start = line_start - 1
    return False


MANUAL: list[str] = []


def template_values(src: str, out: list):
    """`You answered ${a} of ${b}.` in value positions -> tr('You answered {a} of {b}.', { a, b })."""
    for m in re.finditer(r"`((?:[^`\\]|\\.)*)`", src):
        s, e = m.span()
        body = m.group(1)
        if "${" not in body:
            continue
        before = src[max(0, s - 50):s]
        if not re.search(r"(?:[(,=?\[{+]|=>|\breturn|:|\|\||\?\?)\s*$", before):
            continue
        if re.search(r"(?:className|class|key|href|src|style|path|url)\s*[:=]\s*\{?\s*$", before) or \
                re.search(r"\b(?:fetch\w*|fetchWithHandling|cn|clsx|querySelector)\(\s*$", before):
            continue
        parts = re.split(r"(\$\{(?:[^{}]|\{[^{}]*\})*\})", body)
        args, key, n, manual = {}, [], 0, False
        for part in parts:
            if part.startswith("${"):
                expr = part[2:-1].strip()
                if re.search(r"['\"][A-Za-z]{2,}[^'\"]*['\"]", expr):
                    manual = True  # English inside the expression: rewrite as whole sentences by hand
                name = expr if re.fullmatch(r"[A-Za-z_]\w*", expr) else f"p{n}"
                if name == f"p{n}":
                    n += 1
                args[name] = expr
                key.append("{" + name + "}")
            else:
                key.append(part)
        k = "".join(key)
        if not ui_like(k):
            continue
        if manual:
            MANUAL.append(k)
            continue
        obj = ", ".join(n_ if n_ == v else f"{n_}: {v}" for n_, v in args.items())
        rep = f"tr({lit(k)}, {{ {obj} }})"
        jsx_attr = re.search(r"[A-Za-z-]=\{\s*$", before)
        out.append((s, e, k, rep))


def candidates(src: str):
    out: list = []
    mixed_jsx(src, out)
    literal_values(src, out)
    template_values(src, out)
    out.sort()
    clean, last = [], -1
    for c in out:
        if c[0] >= last:
            clean.append(c)
            last = c[1]
    return clean


def main() -> None:
    apply = "--apply" in sys.argv
    total = 0
    for f in sorted(list(SRC.rglob("*.tsx")) + list(SRC.rglob("*.ts"))):
        rel = f.relative_to(SRC).as_posix()
        if rel.startswith(SKIP_DIRS) or rel in ("lib/tr.ts",) or rel.endswith(".d.ts"):
            continue
        src = f.read_text(encoding="utf-8")
        line_of = lambda s: src.count("\n", 0, s) + 1  # noqa: E731
        cands = [c for c in candidates(src)
                 if not (rel in EXCLUDE_FILES and line_of(c[0]) not in EXCLUDE_FILES[rel])
                 and (rel, line_of(c[0])) not in EXCLUDE_LINES]
        # module-level data: mark with t_() (catalog only); the display site must call tr(value)
        cands = [(s, e, k, rep.replace("tr(", "t_(", 1) if module_level(src, s) and "tr(" in rep[:4] else rep)
                 for s, e, k, rep in cands]
        for c in [c for c in cands if c[3].startswith("t_(")]:
            print(f"MARKED {rel}:{line_of(c[0])}: {c[2][:70]}  (display site needs tr(value))")
        cands = [c for c in cands if "console." not in src[src.rfind("\n", 0, c[0]):c[0]]]
        if not cands:
            continue
        total += len(cands)
        if not apply:
            for s, e, k, _ in cands:
                print(f"{rel}:{src.count(chr(10), 0, s) + 1}: {k[:90]}")
            continue
        parts, i = [], 0
        for s, e, k, rep in cands:
            parts.append(src[i:s] + rep)
            i = e
        parts.append(src[i:])
        f.write_text(add_import(f, "".join(parts)), encoding="utf-8", newline="")
    for k in MANUAL:
        print(f"MANUAL (English inside ${{}}: rewrite as whole sentences): {k[:90]}")
    print(f"{total} candidates" + (" wrapped" if apply else ""))


if __name__ == "__main__":
    main()
