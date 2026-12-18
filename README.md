# Research Graph

Fictional starter repository to test Markdown + YAML metadata -> interactive graph.

## Requirements
- Python 3.9+
- `python -m pip install -r requirements.txt`
- Browser with internet access (Cytoscape.js is loaded from a CDN)

## Generate
From this directory:

```bash
python scripts/generate_graph.py --serve
```

Then open [`website/index.html`](http://localhost:8000/website/) in a browser.

## Metadata convention

```yaml
---
id: beam-search
title: Beam Search
type: concept
parent: search-algorithms
related:
  - computational-complexity
supports:
  - hypothesis-batch-evaluation
---
```

Supported types: `domain`, `concept`, `hypothesis`, `experiment`, `paper`.

- `parent`: hierarchical parent; child links are inferred automatically.
- `related`: cross-cutting relation.
- `supports`: this node supports the target node.

Markdown files are the source of truth.
The sample uses fictional content only.
