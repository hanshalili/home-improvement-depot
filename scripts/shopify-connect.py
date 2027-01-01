"""Save the Shopify TEST store connection in the private .env.local file. Nothing is printed or sent anywhere else."""
import getpass
import os
from pathlib import Path
import re
import sys
import tempfile

ENV = Path(__file__).resolve().parent.parent / ".env.local"


def main():
    if ENV.is_symlink() or not sys.stdin.isatty():
        raise SystemExit("Run npm run shopify:connect in your own terminal, in the website folder.")
    store = input("Test store address, such as my-test.myshopify.com: ").strip().lower().removeprefix("https://").rstrip("/")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*\.myshopify\.com", store):
        raise SystemExit("That is not a myshopify.com address. Nothing was saved.")
    client = input("Client ID: ").strip()
    secret = getpass.getpass("Client secret (hidden while you paste): ").strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{16,}", client) or not re.fullmatch(r"[A-Za-z0-9_-]{16,}", secret):
        raise SystemExit("The ID or the secret looks incomplete. Nothing was saved.")
    content = ENV.read_text() if ENV.exists() else ""
    for name, value in {"SHOPIFY_CHECKOUT": "test", "SHOPIFY_STORE": store, "SHOPIFY_CLIENT_ID": client, "SHOPIFY_CLIENT_SECRET": secret}.items():
        content = re.sub(rf"^(?:export\s+)?{name}\s*=.*\n?", "", content, flags=re.MULTILINE).rstrip() + f"\n{name}={value}\n"
    descriptor, temporary = tempfile.mkstemp(prefix=".env.shopify-", dir=ENV.parent)
    with os.fdopen(descriptor, "w") as output:
        output.write(content.lstrip())
    os.chmod(temporary, 0o600)
    os.replace(temporary, ENV)
    print("Saved on this computer only. Restart the preview to use it.")


if __name__ == "__main__":
    main()
