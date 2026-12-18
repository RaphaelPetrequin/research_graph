from pathlib import Path
import argparse, functools, http.server, json, os, re, subprocess, sys
import yaml

ROOT = Path(__file__).resolve().parents[1]
SCAN = ["Research", "Hypotheses", "Experiments"]
OUT = ROOT / "website" / "index.html"
TEMPLATE = Path(__file__).resolve().parent / "template"
VALID_TYPES = {"domain", "concept", "hypothesis", "experiment", "paper"}

def source_base():
    """GitHub URL prefix for source files (None if the repo can't be detected)."""
    repo = os.environ.get("GITHUB_REPOSITORY")  # set automatically in GitHub Actions
    if not repo:
        try:
            url = subprocess.run(["git", "config", "--get", "remote.origin.url"], cwd=ROOT,
                                 capture_output=True, text=True).stdout.strip()
        except OSError:
            return None
        m = re.search(r"github\.com[:/]([^/]+/[^/]+?)(?:\.git)?$", url)
        repo = m.group(1) if m else None
    branch = os.environ.get("MAP_BRANCH", "main")
    return f"https://github.com/{repo}/blob/{branch}/" if repo else None

def parse(path):
    text = path.read_text(encoding="utf-8")
    match = re.match(r"\A---\s*\n(.*?)\n---\s*(?:\n|$)", text, re.S)
    if not match:
        raise ValueError(f"{path.relative_to(ROOT)}: missing YAML frontmatter")
    data = yaml.safe_load(match.group(1)) or {}
    if not isinstance(data, dict):
        raise ValueError(f"{path.relative_to(ROOT)}: frontmatter must be a YAML mapping")
    body = text[match.end():]
    heading = re.search(r"^# .+$", body, re.M)
    desc = body[heading.end():].strip().split("\n\n", 1)[0] if heading else ""
    return data, desc[:500]

def main(serve=False, port=8000):
    paths = [p for folder in SCAN for p in sorted((ROOT / folder).rglob("*.md"))]
    nodes, metadata, errors = [], {}, []
    for path in paths:
        try:
            data, desc = parse(path)
            ident, title, typ = data.get("id"), data.get("title"), data.get("type")
            if not isinstance(ident, str) or not ident:
                raise ValueError(f"{path.relative_to(ROOT)}: missing string id")
            if ident in metadata:
                raise ValueError(f"duplicate id '{ident}'")
            if not isinstance(title, str) or not title:
                raise ValueError(f"{path.relative_to(ROOT)}: missing title")
            if typ not in VALID_TYPES:
                raise ValueError(f"{path.relative_to(ROOT)}: unsupported type '{typ}'")
            metadata[ident] = data
            nodes.append({"data": {"id": ident, "label": title, "type": typ,
                                   "path": path.relative_to(ROOT).as_posix(),
                                   "description": desc}})
        except Exception as exc:
            errors.append(str(exc))

    known = {n["data"]["id"] for n in nodes}
    edges, seen = [], set()
    def edge(source, target, relation):
        if target not in known:
            errors.append(f"{source}: {relation} references unknown id '{target}'")
            return
        key = (source, relation, target)
        if key not in seen:
            seen.add(key)
            edges.append({"data": {"id": "|".join(key), "source": source,
                                   "target": target, "relation": relation}})

    for source, data in metadata.items():
        if source not in known:
            continue
        if data.get("parent"):
            edge(source, data["parent"], "parent")
        for target in data.get("related", []) or []:
            edge(source, target, "related")
        for target in data.get("supports", []) or []:
            edge(source, target, "supports")

    # Tree used for the layout: "parent" first, otherwise the first node that "supports" this one.
    tree = {}
    for wanted in ("parent", "supports"):
        for e in (x["data"] for x in edges):
            if e["relation"] != wanted:
                continue
            child, up = (e["source"], e["target"]) if wanted == "parent" else (e["target"], e["source"])
            if child in tree or metadata[child]["type"] == "domain":
                continue
            cur = up
            while cur in tree and cur != child:
                cur = tree[cur][0]
            if cur != child:  # never create a cycle
                tree[child] = (up, wanted)
    for n in nodes:
        n["data"]["up"], n["data"]["via"] = tree.get(n["data"]["id"], (None, None))

    payload = json.dumps({"nodes": [n["data"] for n in nodes], "edges": [e["data"] for e in edges],
                          "errors": errors, "sourceBase": source_base()}, ensure_ascii=False).replace("</", "<\\/")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    page = (TEMPLATE / "index.html").read_text(encoding="utf-8")
    page = page.replace("<!--STYLE-->", "<style>\n" + (TEMPLATE / "style.css").read_text(encoding="utf-8") + "</style>")
    page = page.replace("<!--APP-->", "<script>\n" + (TEMPLATE / "app.js").read_text(encoding="utf-8") + "</script>")
    OUT.write_text(page.replace("__GRAPH_DATA__", payload), encoding="utf-8")
    print(f"Generated {OUT.relative_to(ROOT)}: {len(nodes)} nodes, {len(edges)} relations, {len(errors)} errors")
    for error in errors:
        print(" -", error)
    if errors:
        sys.exit(1)
    if serve:  # local preview: http://localhost:PORT
        handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
        print(f"Open http://localhost:{port}/website/ (Ctrl+C to stop)")
        http.server.ThreadingHTTPServer(("", port), handler).serve_forever()

if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Build the research map from Markdown frontmatter.")
    ap.add_argument("--serve", action="store_true", help="build, then serve the repo locally")
    ap.add_argument("--port", type=int, default=8000)
    args = ap.parse_args()
    main(args.serve, args.port)
