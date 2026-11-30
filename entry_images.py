import base64
import binascii
import secrets
from io import BytesIO
from uuid import UUID, uuid4

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import HTTPException
from PIL import Image, ImageOps
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from models import EntryImageInput, MAX_ENCODED_IMAGE, MAX_ENTRY_IMAGES, MAX_IMAGE_BYTES

_FORMATS = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}
_MAX_PIXELS = 25_000_000
_MAX_REQUEST_BYTES = (MAX_ENTRY_IMAGES + 1) * MAX_ENCODED_IMAGE + 64 * 1024
_TOO_LARGE = "Превышен размер запроса. Максимальный размер изображения — 5 МБ."


class EntryBodyLimit:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http" or scope["method"] not in ("POST", "PUT"):
            await self.app(scope, receive, send)
            return

        declared_size = dict(scope["headers"]).get(b"content-length", b"")
        if declared_size.isdigit() and (len(declared_size) > 10 or int(declared_size) > _MAX_REQUEST_BYTES):
            await JSONResponse({"detail": _TOO_LARGE}, status_code=413)(scope, receive, send)
            return

        received = 0

        async def limited_receive():
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > _MAX_REQUEST_BYTES:
                raise HTTPException(413, _TOO_LARGE)
            return message

        await self.app(scope, limited_receive, send)


def _webp(upload: EntryImageInput, max_size: int = 2048) -> bytes:
    try:
        raw = base64.b64decode(upload.data, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(422, "Не удалось прочитать изображение.") from None
    if len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "Изображение должно быть не больше 5 МБ.")

    try:
        with Image.open(BytesIO(raw), formats=[_FORMATS[upload.media_type]]) as source:
            if source.width * source.height > _MAX_PIXELS:
                raise HTTPException(422, "Разрешение изображения должно быть не больше 25 мегапикселей.")
            if getattr(source, "is_animated", False):
                raise HTTPException(422, "Выберите статичное изображение JPG, PNG или WebP.")
            image = ImageOps.exif_transpose(source)
            image.thumbnail((max_size, max_size))
            mode = "RGBA" if image.has_transparency_data else "RGB"
            with image.convert(mode) as pixels, BytesIO() as output:
                pixels.save(output, "WEBP", quality=86, exif=b"", xmp=b"", icc_profile=b"")
                return output.getvalue()
    except (OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(422, "Не удалось прочитать изображение. Выберите JPG, PNG или WebP.") from None


def image_aad(owner: UUID, entry_id: UUID, image_id: UUID) -> bytes:
    return b"entry-image:" + owner.bytes + entry_id.bytes + image_id.bytes


def prepare_images(uploads: list[EntryImageInput], key: AESGCM, owner: UUID, entry_id: UUID):
    for upload in uploads:
        image_id = uuid4()
        nonce = secrets.token_bytes(12)
        ciphertext = nonce + key.encrypt(nonce, _webp(upload), image_aad(owner, entry_id, image_id))
        yield image_id, entry_id, upload.name, ciphertext


def avatar_aad(owner: UUID, entry_id: UUID) -> bytes:
    return b"entry-avatar:" + owner.bytes + entry_id.bytes


def prepare_avatar(upload: EntryImageInput, key: AESGCM, owner: UUID, entry_id: UUID) -> bytes:
    nonce = secrets.token_bytes(12)
    return nonce + key.encrypt(nonce, _webp(upload, max_size=192), avatar_aad(owner, entry_id))
