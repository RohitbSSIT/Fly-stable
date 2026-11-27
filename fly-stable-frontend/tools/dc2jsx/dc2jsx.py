"""Convert a Claude Design (DC) template fragment into JSX.

- style="..."            -> style={{...}}  (values with {{ x }} become template literals)
- style-hover/focus/active -> generated class names + CSS rules (collected in STATE_CSS)
- sc-camel-foo-bar="{{ f }}" -> fooBar={f}
- <sc-for list="{{ L }}" as="x"> -> {L.map((x, xI) => <Fragment key={xI}>...</Fragment>)}
- <sc-if value="{{ c }}">  -> {c ? <>...</> : null}
- {{ a.b }} in text/attrs -> {v.a.b} (top-level names are read from the `v` prop)
"""
import hashlib
import html
import json
import re
import sys
from html.parser import HTMLParser

VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
ATTR_MAP = {
    "class": "className", "for": "htmlFor", "tabindex": "tabIndex", "readonly": "readOnly", "maxlength": "maxLength",
    "minlength": "minLength", "inputmode": "inputMode", "autocomplete": "autoComplete", "novalidate": "noValidate",
    "crossorigin": "crossOrigin", "viewbox": "viewBox", "preserveaspectratio": "preserveAspectRatio",
    "pathlength": "pathLength", "gradientunits": "gradientUnits", "gradienttransform": "gradientTransform",
    "patternunits": "patternUnits", "startoffset": "startOffset", "stddeviation": "stdDeviation", "textlength": "textLength",
    "xlink:href": "xlinkHref", "srcset": "srcSet", "colspan": "colSpan", "rowspan": "rowSpan", "autofocus": "autoFocus",
    "spellcheck": "spellCheck", "enterkeyhint": "enterKeyHint", "datetime": "dateTime", "allowfullscreen": "allowFullScreen",
    "markerwidth": "markerWidth", "markerheight": "markerHeight", "refx": "refX", "refy": "refY",
    "lengthadjust": "lengthAdjust", "spreadmethod": "spreadMethod", "fx": "fx", "fy": "fy",
}
NUM_ATTRS = {"maxLength", "minLength", "tabIndex", "rows", "cols", "span", "colSpan", "rowSpan"}
SVG_TAGS = {t.lower(): t for t in ["textPath", "linearGradient", "radialGradient", "clipPath", "foreignObject", "feGaussianBlur", "feOffset", "feBlend", "feColorMatrix", "feMerge", "feMergeNode", "feFlood", "feComposite", "feDropShadow", "feTurbulence", "feDisplacementMap", "animateTransform", "animateMotion"]}
BOOL_ATTRS = {"inert", "disabled", "checked", "readOnly", "noValidate", "hidden", "selected", "multiple", "required", "autoFocus", "open"}
EXPR = re.compile(r"\{\{\s*(.*?)\s*\}\}")

STATE_CSS: dict[str, str] = {}
USED_TOP: set[str] = set()


def camel(s: str) -> str:
    p = s.split("-")
    return p[0] + "".join(x[:1].upper() + x[1:] for x in p[1:])


class Scope:
    def __init__(self):
        self.stack: list[set[str]] = [set()]

    def has(self, name):
        return any(name in s for s in self.stack)


SCOPE = Scope()


def expr(e: str) -> str:
    e = e.strip()
    head = re.match(r"[A-Za-z_$][\w$]*", e)
    if head and not SCOPE.has(head.group(0)):
        USED_TOP.add(head.group(0))
        return "v." + e
    return e


def interp(val: str):
    """Return (is_expr, js) for an attribute value possibly containing {{ }}."""
    m = EXPR.fullmatch(val.strip())
    if m and "{{" not in m.group(1) and "}}" not in m.group(1):
        return True, expr(m.group(1))
    if EXPR.search(val):
        out = EXPR.sub(lambda mm: "${" + expr(mm.group(1)) + "}", val.replace("`", "\\`"))
        return True, "`" + out + "`"
    return False, val


def split_decls(css: str):
    out, buf, depth, q = [], "", 0, None
    for ch in css:
        if q:
            buf += ch
            if ch == q:
                q = None
            continue
        if ch in "'\"":
            q = ch
        elif ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        elif ch == ";" and depth == 0:
            out.append(buf)
            buf = ""
            continue
        buf += ch
    out.append(buf)
    return [d.strip() for d in out if d.strip()]


def style_obj(css: str) -> str:
    items = []
    for d in split_decls(html.unescape(css)):
        if ":" not in d:
            continue
        k, val = d.split(":", 1)
        k, val = k.strip(), val.strip()
        if k.startswith("--"):
            key = json.dumps(k)
        else:
            if k.startswith("-webkit-"):
                key = "Webkit" + camel(k[8:])[:1].upper() + camel(k[8:])[1:]
            elif k.startswith("-moz-"):
                key = "Moz" + camel(k[5:])[:1].upper() + camel(k[5:])[1:]
            else:
                key = camel(k)
        is_e, js = interp(val)
        items = [it for it in items if not it.startswith(key + ": ")]
        items.append(f"{key}: {js if is_e else json.dumps(val)}")
    return "{ " + ", ".join(items) + " }"


def state_class(kind: str, css: str, extra: list) -> str:
    css = html.unescape(css)
    h = "s" + hashlib.sha1((kind + css).encode()).hexdigest()[:7]
    parts = []
    for d in split_decls(css):
        k, val = d.split(":", 1)
        k, val = k.strip(), val.strip()
        if EXPR.search(val):
            var = f"--{h}-{k}"
            _, js = interp(val)
            extra.append(f"{json.dumps(var)}: {js}")
            parts.append(f"{k}: var({var}) !important")
        else:
            parts.append(f"{k}: {val} !important")
    decls = "; ".join(parts)
    sel = {"hover": ":hover", "focus": ":focus", "active": ":active", "focus-visible": ":focus-visible"}[kind]
    STATE_CSS[h + sel] = f".{h}{sel} {{ {decls} }}"
    return h


def text_js(t: str) -> str:
    if not EXPR.search(t):
        if re.search(r"[{}<>]", t):
            return "{" + json.dumps(html.unescape(t)) + "}"
        return t
    parts = []
    last = 0
    for m in EXPR.finditer(t):
        if m.start() > last:
            seg = t[last:m.start()]
            parts.append("{" + json.dumps(html.unescape(seg)) + "}" if re.search(r"[{}<>]", seg) else seg)
        parts.append("{" + expr(m.group(1)) + "}")
        last = m.end()
    seg = t[last:]
    parts.append("{" + json.dumps(html.unescape(seg)) + "}" if re.search(r"[{}<>]", seg) else seg)
    return "".join(parts)


class Node:
    def __init__(self, tag, attrs):
        self.tag, self.attrs, self.children = tag, attrs, []


class P(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.root = Node("root", [])
        self.stack = [self.root]

    def handle_starttag(self, tag, attrs):
        n = Node(tag, attrs)
        self.stack[-1].children.append(n)
        if tag not in VOID:
            self.stack.append(n)

    def handle_startendtag(self, tag, attrs):
        self.stack[-1].children.append(Node(tag, attrs))

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]
                return

    def handle_data(self, d):
        self.stack[-1].children.append(d)

    def handle_entityref(self, name):
        self.stack[-1].children.append(f"&{name};")

    def handle_charref(self, name):
        self.stack[-1].children.append(f"&#{name};")

    def handle_comment(self, c):
        self.stack[-1].children.append(("comment", c))


def render_attrs(tag, attrs):
    out, classes, extra = [], [], []
    for k, val in attrs:
        val = "" if val is None else val
        if k.startswith("hint-") or k in ("component-from-global-scope", "from"):
            continue
        if k in ("style-hover", "style-focus", "style-active", "style-focus-visible"):
            classes.append(state_class(k[6:], val, extra))
            continue
        if k == "style":
            out.append(("__style__", val))
            continue
        if k.startswith("sc-camel-"):
            name = camel(k[9:])
        elif k.startswith(("data-", "aria-")):
            name = k
        elif k in ATTR_MAP:
            name = ATTR_MAP[k]
        elif k.startswith("on") and len(k) > 2:
            name = "on" + k[2:3].upper() + k[3:]
        elif "-" in k:
            name = camel(k)
        else:
            name = k
        if name == "className":
            classes.append(val)
            continue
        is_e, js = interp(val)
        if is_e:
            out.append(f"{name}={{{js}}}")
        elif name in NUM_ATTRS and re.fullmatch(r"-?\d+", val):
            out.append(f"{name}={{{val}}}")
        elif name in BOOL_ATTRS:
            out.append(name if val in ("", name.lower(), "true") else f"{name}={{{json.dumps(val)}}}")
        else:
            out.append(f"{name}={json.dumps(html.unescape(val))}")
    for i, o in enumerate(out):
        if isinstance(o, tuple):
            obj = style_obj(o[1])
            if extra:
                obj = obj[:-2] + (", " if obj != "{  }" else "") + ", ".join(extra) + " }"
                extra = []
            out[i] = f"style={{{obj}}}"
    if extra:
        out.append("style={{ " + ", ".join(extra) + " }}")
    if classes:
        dyn = [c for c in classes if "{" in c]
        out.insert(0, f'className="{" ".join(classes)}"' if not dyn else f"className={{`{' '.join(classes)}`}}")
    return (" " + " ".join(out)) if out else ""


def render(n, ind=0) -> str:
    pad = "  " * ind
    if isinstance(n, str):
        if not n.strip():
            return "\n" if "\n" in n else (" " if n else "")
        return text_js(n)
    if isinstance(n, tuple):
        c = n[1].strip().replace("*/", "* /")
        return f"{{/* {c} */}}" if c else ""
    tag, attrs = n.tag, dict(n.attrs)
    if tag == "sc-for":
        lst = expr(EXPR.fullmatch(attrs["list"].strip()).group(1))
        var = attrs["as"]
        idx = var + "I"
        SCOPE.stack.append({var, idx})
        inner = "".join(render(c, ind + 1) for c in n.children)
        SCOPE.stack.pop()
        return f"{{{lst}.map(({var}: any, {idx}: number) => (<Fragment key={{{idx}}}>{inner}</Fragment>))}}"
    if tag == "sc-if":
        cond = expr(EXPR.fullmatch(attrs["value"].strip()).group(1))
        inner = "".join(render(c, ind + 1) for c in n.children)
        return f"{{{cond} ? (<>{inner}</>) : null}}"
    if tag == "x-import":
        tag = attrs.get("component-from-global-scope", "div")
    if tag.startswith("sc-raw-"):
        tag = tag[7:]
    tag = SVG_TAGS.get(tag, tag)
    a = render_attrs(tag, n.attrs)
    if tag in VOID:
        return f"<{tag}{a} />"
    inner = "".join(render(c, ind + 1) for c in n.children)
    return f"<{tag}{a}>{inner}</{tag}>"


def convert(fragment: str) -> str:
    p = P()
    p.feed(fragment)
    return "".join(render(c) for c in p.root.children)


if __name__ == "__main__":
    src = open(sys.argv[1], encoding="utf-8").read()
    print(convert(src))
