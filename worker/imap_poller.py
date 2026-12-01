from __future__ import annotations

import base64
import email
import imaplib
import json
import os
import time
import urllib.error
import urllib.request

ALLOWED_TYPES = {"application/pdf", "image/jpeg", "image/png", "image/webp"}
MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024


def poll_once() -> int:
    host = os.environ["IMAP_HOST"]
    username = os.environ["IMAP_USERNAME"]
    password = os.environ["IMAP_PASSWORD"]
    token = os.environ["INBOUND_EMAIL_TOKEN"]
    app_url = os.environ["APP_URL"].rstrip("/")
    secret = os.environ["INBOUND_EMAIL_SECRET"]
    mailbox = os.getenv("IMAP_MAILBOX", "INBOX")
    client = imaplib.IMAP4_SSL(host, int(os.getenv("IMAP_PORT", "993")))
    accepted_messages = 0
    try:
        client.login(username, password)
        status, _ = client.select(mailbox)
        if status != "OK":
            raise RuntimeError(f"Could not select mailbox {mailbox}")
        status, data = client.search(None, "UNSEEN")
        if status != "OK":
            raise RuntimeError("Could not search unseen messages")
        for message_id in data[0].split():
            status, response = client.fetch(message_id, "(RFC822)")
            if status != "OK" or not response:
                continue
            message = email.message_from_bytes(response[0][1])
            attachments = []
            total_bytes = 0
            for part in message.walk():
                filename = part.get_filename()
                if not filename:
                    continue
                content_type = part.get_content_type().lower()
                if content_type not in ALLOWED_TYPES:
                    continue
                content = part.get_payload(decode=True) or b""
                total_bytes += len(content)
                if not content or len(content) > MAX_ATTACHMENT_BYTES or total_bytes > MAX_ATTACHMENT_BYTES:
                    raise ValueError("Inbound message exceeds the attachment size limit")
                attachments.append({
                    "filename": filename[:255],
                    "contentType": content_type,
                    "contentBase64": base64.b64encode(content).decode("ascii"),
                })
            if not attachments:
                client.store(message_id, "+FLAGS", "\\Seen")
                continue
            payload = json.dumps({"token": token, "attachments": attachments}).encode("utf-8")
            request = urllib.request.Request(
                f"{app_url}/api/inbound/email",
                data=payload,
                headers={"Authorization": f"Bearer {secret}", "Content-Type": "application/json"},
                method="POST",
            )
            try:
                with urllib.request.urlopen(request, timeout=30) as response:
                    if response.status not in (200, 202):
                        raise RuntimeError(f"Inbound endpoint returned HTTP {response.status}")
            except urllib.error.HTTPError as error:
                raise RuntimeError(f"Inbound endpoint returned HTTP {error.code}") from error
            client.store(message_id, "+FLAGS", "\\Seen")
            accepted_messages += 1
        return accepted_messages
    finally:
        try:
            client.close()
        except imaplib.IMAP4.error:
            pass
        client.logout()


if __name__ == "__main__":
    interval = max(30, int(os.getenv("IMAP_POLL_INTERVAL", "120")))
    while True:
        try:
            count = poll_once()
            if count:
                print(f"Imported {count} inbound message(s).", flush=True)
        except Exception as error:
            print(f"IMAP poll failed: {error}", flush=True)
        time.sleep(interval)
