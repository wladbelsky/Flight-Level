#!/usr/bin/env python3
"""Preview server that forbids caching.

python -m http.server sends Last-Modified, so the browser heuristically caches index.html and keeps
running the *old* script tags — the ?v=N cache-busters never get a chance. That once made a test of
a fix silently run the pre-fix code. Every response here is no-store."""
import functools, http.server, os, sys

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Expires", "0")
        super().end_headers()

    def log_message(self, *a):
        pass

class Server(http.server.ThreadingHTTPServer):
    # the page asks for some thirty scripts at once: with the default queue of 5 Windows refuses some of them, and the
    # wallpaper starts without a file
    request_queue_size = 128

if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    handler = functools.partial(NoCache, directory=root)
    print(f"serving {root} on :{port}, no-store", flush=True)
    Server(("127.0.0.1", port), handler).serve_forever()
