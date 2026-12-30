#!/usr/bin/env python3
"""Check local Markdown destinations reachable from the public v3 candidate surface."""
from pathlib import Path
import re
import unittest
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "specification/v3"
LINK = re.compile(r"(?<!!)\[[^\]]*\]\((<?[^)]+>?)\)")


def missing_links(source, text):
    missing = []
    for raw in LINK.findall(text):
        destination = raw.strip().strip("<>").split(" ", 1)[0]
        parts = urlsplit(destination)
        if parts.scheme or parts.netloc or not parts.path:
            continue
        path = unquote(parts.path)
        if not (source.parent / path).exists():
            missing.append(destination)
    return missing


class LocalLinks(unittest.TestCase):
    def test_candidate_markdown_destinations_exist(self):
        failures = [(str(p.relative_to(ROOT)), link)
                    for p in PUBLIC.rglob("*.md")
                    for link in missing_links(p, p.read_text(encoding="utf-8"))]
        self.assertEqual(failures, [])

    def test_missing_schema_destination_is_detected(self):
        source = PUBLIC / "schemas/README.md"
        self.assertEqual(missing_links(source, "[schema](../../../development/verification-material/schemas/absent.json)"),
                         ["../../../development/verification-material/schemas/absent.json"])


if __name__ == "__main__":
    unittest.main()
