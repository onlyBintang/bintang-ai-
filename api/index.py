"""
Vercel Serverless Python Entrypoint for BINTANG AI.
Exposes `handler` subclassing `BaseHTTPRequestHandler` for `/api/*` routes.
"""

from __future__ import annotations

import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.server import BintangRequestHandler


class handler(BintangRequestHandler):
    pass
