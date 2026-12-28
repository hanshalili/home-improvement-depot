"""Connect a local test key and forward real Stripe sandbox webhooks without logging secrets."""
import getpass
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent.parent
ENV = ROOT / ".env.local"
CLI = ROOT / ".local/stripe-cli/node_modules/.bin/stripe"
EVENTS = ",".join(("checkout.session.completed", "checkout.session.async_payment_succeeded",
                   "checkout.session.async_payment_failed", "checkout.session.expired"))


def update_env(values):
    if ENV.is_symlink():
        raise RuntimeError("Use a regular private .env.local file.")
    content = ENV.read_text() if ENV.exists() else ""
    for name, value in values.items():
        pattern = re.compile(r"^(?:export\s+)?" + re.escape(name) + r"\s*=.*$", re.MULTILINE)
        content = pattern.sub("", content).rstrip() + "\n" + name + "=" + value + "\n"
    descriptor, temporary = tempfile.mkstemp(prefix=".env.stripe-", dir=ROOT)
    try:
        with os.fdopen(descriptor, "w") as output:
            output.write(content)
        os.chmod(temporary, 0o600)
        os.replace(temporary, ENV)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def main():
    if not CLI.exists():
        raise RuntimeError("The project-local Stripe CLI is missing.")
    secret = os.environ.get("STRIPE_SECRET_KEY", "").strip()
    if not secret:
        if not sys.stdin.isatty():
            raise RuntimeError("Run npm run stripe:connect in your terminal for hidden key entry.")
        secret = getpass.getpass("Paste the TEST secret key from your vault (hidden): ").strip()
    if not re.fullmatch(r"[sr]k_test_[A-Za-z0-9_]{12,}", secret):
        raise RuntimeError("A test-mode secret or restricted key is required. Live keys are refused.")
    config_dir = ROOT / ".local/stripe-cli/config"
    config_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    environment = {**os.environ, "STRIPE_API_KEY": secret}
    port = os.environ.get("STRIPE_FORWARD_PORT", "3000")
    if not port.isdecimal() or not 1024 <= int(port) <= 65535:
        raise RuntimeError("Choose a valid local development port.")
    command = [str(CLI), "--config", str(config_dir / "config.toml"), "listen",
               "--latest", "--events-from", "@self", "--events", EVENTS,
               "--forward-to", "http://127.0.0.1:" + port + "/api/payments/webhook"]
    # Provider output may contain a signing secret; consume it privately, never echo it.
    print("Connecting the test webhook listener…", flush=True)
    child = subprocess.Popen(command, env=environment, stdout=subprocess.PIPE,
                             stderr=subprocess.STDOUT, text=True, bufsize=1)
    def stop(_signal, _frame):
        child.terminate()
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    ready = False
    try:
        for line in child.stdout:
            match = re.search(r"whsec_[A-Za-z0-9_]+", line)
            if match and not ready:
                update_env({"STRIPE_SECRET_KEY": secret, "STRIPE_WEBHOOK_SECRET": match.group(),
                            "STRIPE_MODE": "test", "PAYMENTS_ENABLED": "true",
                            "PAYMENTS_LIVE_APPROVED": "false"})
                ready = True
                print("Test keys saved privately. Webhook forwarding is running.", flush=True)
                print("Keep this terminal open. Restart the app to load the keys, then test checkout.", flush=True)
            elif ready and "[200]" in line:
                print("Stripe webhook accepted by the app (HTTP 200).", flush=True)
            elif ready and re.search(r"\[(?:4|5)\d\d\]", line):
                print("A webhook needs attention; its payload and secrets were not logged.", flush=True)
        code = child.wait()
        if not ready:
            raise RuntimeError("Stripe listener did not connect. Check the test key and CLI-session permission in Stripe.")
        return code
    finally:
        if child.poll() is None:
            child.terminate()
            child.wait(timeout=10)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (RuntimeError, OSError, subprocess.SubprocessError):
        print("Stripe setup stopped. Check the test key, network access and CLI permissions. No secret was printed.", file=sys.stderr)
        sys.exit(1)
