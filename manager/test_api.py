import json
import os
import unittest
from base64 import b64encode
from contextlib import ExitStack
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from uuid import uuid4

import psycopg
from fastapi.testclient import TestClient
from PIL import Image, PngImagePlugin

from app import SITE, app


class VaultAPITest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        test_database = os.getenv("VAULT_TEST_DATABASE_URL")
        if not test_database:
            raise unittest.SkipTest("Задайте VAULT_TEST_DATABASE_URL для отдельной тестовой базы.")
        cls.stack = ExitStack()
        cls.addClassCleanup(cls.stack.close)
        directory = Path(cls.stack.enter_context(TemporaryDirectory()))
        cls.stack.enter_context(patch.dict(os.environ, {
            "DATABASE_URL": test_database,
            "VAULT_KEY_FILE": str(directory / "test.key"),
        }))
        cls.db_name = test_database
        cls.client = cls.stack.enter_context(TestClient(app))

    def setUp(self):
        suffix = uuid4().hex[:12]
        self.owner = {"username": f"test-owner-{suffix}", "master_password": "Example-owner-2026!"}
        self.other = {"username": f"test-other-{suffix}", "master_password": "Example-other-2026!"}
        self.addCleanup(self.delete_test_users)
        for credentials in (self.owner, self.other):
            self.assertEqual(self.client.post("/auth/register", json=credentials).status_code, 201)
        self.owner_headers = self.login(self.owner)
        self.other_headers = self.login(self.other)
        self.entry_password = "Example-only-vault-entry!"
        created = self.client.post("/entries", headers=self.owner_headers, json={
            "service": "Учебная почта", "login": "student@example.test", "password": self.entry_password,
        })
        self.assertEqual(created.status_code, 201)
        self.entry_url = f"/entries/{created.json()['id']}"
        self.password_url = f"{self.entry_url}/password"

    def delete_test_users(self):
        with psycopg.connect(self.db_name) as db:
            db.execute("DELETE FROM users WHERE username IN (%s, %s)", (self.owner["username"], self.other["username"]))

    def login(self, credentials):
        response = self.client.post("/auth/login", json=credentials)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["expires_in"], 3600)
        return {"Authorization": f"Bearer {response.json()['access_token']}"}

    def test_password_requires_valid_session(self):
        anonymous = self.client.post(self.password_url)
        self.assertEqual(anonymous.status_code, 401)
        self.assertNotIn(self.entry_password, anonymous.text)
        self.assertEqual(self.client.post("/auth/logout", headers=self.owner_headers).status_code, 204)
        self.assertEqual(self.client.post(self.password_url, headers=self.owner_headers).status_code, 401)

    def test_other_account_cannot_read_or_change_entry(self):
        for method in ("GET", "DELETE"):
            self.assertEqual(self.client.request(method, self.entry_url, headers=self.other_headers).status_code, 404)
        update = self.client.put(self.entry_url, headers=self.other_headers, json={"service": "Тест", "login": "example"})
        self.assertEqual(update.status_code, 404)
        secret = self.client.post(self.password_url, headers=self.other_headers)
        self.assertEqual(secret.status_code, 404)
        self.assertNotIn(self.entry_password, secret.text)
        self.assertEqual(self.client.get("/entries", headers=self.other_headers).json(), [])

    def test_login_still_requires_master_password(self):
        wrong = self.client.post("/auth/login", json={
            "username": self.owner["username"], "master_password": self.other["master_password"],
        })
        self.assertEqual(wrong.status_code, 401)
        self.assertNotIn("access_token", wrong.json())

    def test_owner_can_request_password_without_resending_credentials(self):
        legacy_get = self.client.get(self.password_url, headers=self.owner_headers)
        self.assertIn(legacy_get.status_code, (404, 405))
        self.assertNotIn(self.entry_password, legacy_get.text)
        correct = self.client.post(self.password_url, headers=self.owner_headers)
        self.assertEqual(correct.status_code, 200)
        self.assertEqual(correct.headers["cache-control"], "no-store")
        self.assertEqual(correct.json(), {"password": self.entry_password})

    def test_expired_session_is_rejected(self):
        token = self.owner_headers["Authorization"].split()[1]
        with psycopg.connect(self.db_name) as db:
            db.execute("UPDATE sessions SET expires_at = now() WHERE token_hash = %s", (sha256(token.encode()).digest(),))
        expired = self.client.post(self.password_url, headers=self.owner_headers)
        self.assertEqual(expired.status_code, 401)

    def test_search_update_delete_and_encryption(self):
        results = self.client.get("/entries", headers=self.owner_headers, params={"q": "ПОЧТА"})
        self.assertEqual(results.status_code, 200)
        self.assertEqual(len(results.json()), 1)
        self.assertNotIn("password", results.json()[0])
        entry = self.client.get(self.entry_url, headers=self.owner_headers).json()
        self.assertNotIn(self.entry_password, json.dumps(entry))
        with psycopg.connect(self.db_name) as db:
            ciphertext = db.execute("SELECT password_ciphertext FROM entries WHERE id = %s", (entry["id"],)).fetchone()[0]
            self.assertNotIn(self.entry_password.encode(), ciphertext)
        changed = self.client.put(self.entry_url, headers=self.owner_headers, json={
            "service": "Учебная почта", "login": "changed@example.test",
        })
        self.assertEqual(changed.json()["login"], "changed@example.test")
        self.assertEqual(self.client.post(self.password_url, headers=self.owner_headers).json()["password"],
                         self.entry_password)
        self.assertEqual(self.client.delete(self.entry_url, headers=self.owner_headers).status_code, 204)
        self.assertEqual(self.client.get(self.entry_url, headers=self.owner_headers).status_code, 404)

    def test_generator_and_published_schema(self):
        response = self.client.post("/passwords/generate", headers=self.owner_headers, json={
            "length": 18, "groups": ["lower", "digits"],
        })
        self.assertEqual(response.status_code, 200)
        password = response.json()["password"]
        self.assertEqual(len(password), 18)
        self.assertRegex(password, "[a-z]")
        self.assertRegex(password, "[0-9]")
        self.assertTrue(all(c.islower() or c.isdigit() for c in password))
        path = "/entries/{entry_id}/password"
        operation = app.openapi()["paths"][path]["post"]
        self.assertNotIn("requestBody", operation)
        self.assertTrue(operation["security"])
        for edition in ("demo", "classic"):
            schema_path = SITE / edition / "openapi.json"
            static = json.loads(schema_path.read_text(encoding="utf-8"))
            self.assertEqual(static["paths"].keys(), app.openapi()["paths"].keys())
            self.assertEqual(static["paths"][path].keys(), {"post"})
            self.assertNotIn("requestBody", static["paths"][path]["post"])

    def test_create_and_view_private_images(self):
        picture = self.image_payload()
        created = self.client.post("/entries", headers=self.owner_headers, json={
            "service": "Почта с вложением", "login": "student@example.test",
            "password": self.entry_password, "images": [picture],
        })
        self.assertEqual(created.status_code, 201)
        self.assertNotIn("images", created.json())
        entry_url = f"/entries/{created.json()['id']}"
        photos = self.client.get(f"{entry_url}/images", headers=self.owner_headers).json()
        self.assertEqual(len(photos), 1)
        self.assertEqual(photos[0]["name"], picture["name"])
        image_url = f"{entry_url}/images/{photos[0]['id']}"
        self.assertEqual(self.client.get(image_url).status_code, 401)
        self.assertEqual(self.client.get(image_url, headers=self.other_headers).status_code, 404)
        self.assertEqual(self.client.get(f"{entry_url}/images", headers=self.other_headers).status_code, 404)

        image = self.client.get(image_url, headers=self.owner_headers)
        self.assertEqual(image.status_code, 200)
        self.assertEqual(image.headers["content-type"], "image/webp")
        self.assertEqual(image.headers["cache-control"], "no-store")
        self.assertEqual(image.headers["x-content-type-options"], "nosniff")
        with Image.open(BytesIO(image.content)) as decoded:
            self.assertEqual(decoded.size, (16, 12))
            self.assertNotIn("comment", decoded.info)

        with psycopg.connect(self.db_name) as db:
            encrypted = db.execute(
                "SELECT image_ciphertext FROM entry_images WHERE id = %s", (photos[0]["id"],)
            ).fetchone()[0]
            self.assertNotIn(image.content, encrypted)
        self.assertEqual(self.client.delete(entry_url, headers=self.owner_headers).status_code, 204)
        with psycopg.connect(self.db_name) as db:
            self.assertIsNone(db.execute(
                "SELECT id FROM entry_images WHERE id = %s", (photos[0]["id"],)
            ).fetchone())

    def test_image_changes_are_atomic_and_validate_format(self):
        initial = self.client.put(self.entry_url, headers=self.owner_headers, json={
            "service": "С тремя фотографиями", "login": "student@example.test",
            "images": [self.image_payload(f"photo-{index}.png") for index in range(3)],
        })
        self.assertEqual(initial.status_code, 200)
        list_url = f"{self.entry_url}/images"
        stored = self.client.get(list_url, headers=self.owner_headers).json()
        self.assertEqual(len(stored), 3)
        change = {
            "service": "Новая версия", "login": "student@example.test",
            "remove_image_ids": [stored[0]["id"]],
            "images": [self.image_payload("replacement.png")],
        }
        broken = {**change["images"][0], "media_type": "image/jpeg"}
        invalid = self.client.put(self.entry_url, headers=self.owner_headers, json={
            **change, "images": [broken],
        })
        self.assertEqual(invalid.status_code, 422)
        too_many = self.client.put(self.entry_url, headers=self.owner_headers, json={
            **change, "images": change["images"] * 2,
        })
        self.assertEqual(too_many.status_code, 422)
        self.assertEqual(self.client.get(list_url, headers=self.owner_headers).json(), stored)
        self.assertEqual(
            self.client.get(self.entry_url, headers=self.owner_headers).json()["service"],
            "С тремя фотографиями",
        )
        self.assertEqual(self.client.put(self.entry_url, headers=self.owner_headers, json=change).status_code, 200)
        updated = self.client.get(list_url, headers=self.owner_headers).json()
        self.assertEqual(len(updated), 3)
        self.assertNotIn(stored[0]["id"], [image["id"] for image in updated])
        self.assertIn("replacement.png", [image["name"] for image in updated])

    def test_avatar_is_private_and_can_be_replaced_or_removed(self):
        avatar_url = f"{self.entry_url}/avatar"
        fields = {"service": "Почта", "login": "student@example.test"}
        response = self.client.put(self.entry_url, headers=self.owner_headers, json={
            **fields, "avatar": self.image_payload(),
        })
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["has_avatar"])
        self.assertEqual(self.client.get(avatar_url).status_code, 401)
        self.assertEqual(self.client.get(avatar_url, headers=self.other_headers).status_code, 404)
        image = self.client.get(avatar_url, headers=self.owner_headers)
        self.assertEqual(image.status_code, 200)
        self.assertEqual(image.headers["content-type"], "image/webp")
        with psycopg.connect(self.db_name) as db:
            encrypted = db.execute(
                "SELECT avatar_ciphertext FROM entries WHERE id = %s", (self.entry_url.rsplit("/", 1)[-1],)
            ).fetchone()[0]
        self.assertNotIn(image.content, encrypted)
        kept = self.client.put(self.entry_url, headers=self.owner_headers, json=fields)
        self.assertTrue(kept.json()["has_avatar"])
        replaced = self.client.put(self.entry_url, headers=self.owner_headers, json={
            **fields, "avatar": self.image_payload(color="blue"),
        })
        self.assertTrue(replaced.json()["has_avatar"])
        self.assertNotEqual(self.client.get(avatar_url, headers=self.owner_headers).content, image.content)
        removed = self.client.put(self.entry_url, headers=self.owner_headers, json={**fields, "avatar": None})
        self.assertFalse(removed.json()["has_avatar"])
        self.assertEqual(self.client.get(avatar_url, headers=self.owner_headers).status_code, 404)

    @staticmethod
    def image_payload(name="photo.png", color="orange"):
        metadata = PngImagePlugin.PngInfo()
        metadata.add_text("comment", "sample metadata")
        with Image.new("RGB", (16, 12), color) as picture, BytesIO() as raw:
            picture.save(raw, "PNG", pnginfo=metadata)
            return {"name": name, "media_type": "image/png", "data": b64encode(raw.getvalue()).decode()}
