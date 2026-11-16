"""PyInstaller entry point of the installed engine: same as `python -m semora`."""

from semora.__main__ import main

if __name__ == "__main__":
    raise SystemExit(main())
