"""
BINTANG AI — Application Entrypoint
Starts the secure backend API + modular React frontend server.
"""

from __future__ import annotations

import argparse
import sys
import webbrowser
from threading import Timer

from backend.config import get_server_host_port, is_api_key_configured, normalize_model
from backend.gemini_service import get_engine_name
from backend.server import create_server


def main() -> None:
    default_host, default_port = get_server_host_port()
    parser = argparse.ArgumentParser(description="BINTANG AI - Your Smartest Personal Assistant")
    parser.add_argument("--host", default=default_host, help="Host bind address (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=default_port, help="Port number (default: 8000)")
    parser.add_argument("--open-browser", action="store_true", help="Automatically open browser on startup")
    args = parser.parse_args()

    server = create_server(host=args.host, port=args.port)
    url = f"http://{args.host}:{args.port}"
    key_status = "AKTIF (Server-Side Secret)" if is_api_key_configured() else "BELUM DIATUR (Atur via .env atau Pengaturan)"

    print("=" * 66)
    print("  ⭐ BINTANG AI — Your Smartest Personal Assistant")
    print("  Pemilik       : Alif")
    print(f"  Server URL    : {url}")
    print(f"  Gemini Engine : {get_engine_name()} ({normalize_model(None)})")
    print(f"  Status Secret : {key_status}")
    print("=" * 66)
    print("Tekan Ctrl+C untuk menghentikan server.\n")

    if args.open_browser:
        Timer(0.8, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[Bintang AI] Menghentikan server dengan aman...")
        server.server_close()
        sys.exit(0)


if __name__ == "__main__":
    main()
