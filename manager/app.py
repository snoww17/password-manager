import os
import secrets
from contextlib import asynccontextmanager
from hashlib import sha256
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Annotated
from uuid import UUID, uuid4

import psycopg
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import FileResponse, JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles
from psycopg.rows import dict_row

from entry_images import EntryBodyLimit, avatar_aad, image_aad, prepare_avatar, prepare_images
from models import (
    ALPHABETS, MAX_ENTRY_IMAGES, Credentials, EntryImageView, EntryUpdate, EntryView,
    GenerateRequest, LoginView, MasterPassword, NewEntry, PasswordView, UserView,
)

ROOT = Path(__file__).resolve().parent
SITE = ROOT.parent / "docs"
SESSION_SECONDS = 3600
AUTH = HTTPBearer(auto_error=False)
HASHER = PasswordHasher()
RANDOMIZER = secrets.SystemRandom()
ENTRY_FIELDS = "id, service, login, created_at, updated_at, avatar_ciphertext IS NOT NULL AS has_avatar"
SWAGGER_ASSETS = "https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.31.0"


def connect():
    database_url = os.environ.get("DATABASE_URL")
    if database_url:
        return psycopg.connect(database_url, row_factory=dict_row, connect_timeout=5)
    return psycopg.connect(
        host=os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        port=os.environ.get("POSTGRES_PORT", "5432"),
        dbname=os.environ.get("POSTGRES_DB", "vault"),
        user=os.environ.get("POSTGRES_USER", "vault"),
        password=os.environ.get("POSTGRES_PASSWORD", "local-development-only"),
        row_factory=dict_row,
        connect_timeout=5,
    )


def load_key() -> bytes:
    path = Path(os.environ.get("VAULT_KEY_FILE", "data/vault.key"))
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        with NamedTemporaryFile(dir=path.parent, delete=False) as temporary:
            temporary.write(AESGCM.generate_key(bit_length=256))
        try:
            os.link(temporary.name, path)
        except FileExistsError:
            pass
        finally:
            Path(temporary.name).unlink()
    key = path.read_bytes()
    if len(key) != 32:
        raise RuntimeError("The vault encryption key must be 32 bytes")
    return key


@asynccontextmanager
async def lifespan(application: FastAPI):
    application.state.cipher = AESGCM(load_key())
    application.state.dummy_hash = HASHER.hash(secrets.token_urlsafe(24))
    with connect() as db:
        db.execute((ROOT / "schema.sql").read_text(encoding="utf-8"))
    yield


app = FastAPI(
    title="Менеджер паролей",
    description="API учебного проекта. Регистрация и вход, работа с личными записями и генерация паролей.",
    version="1.2.0",
    docs_url=None,
    lifespan=lifespan,
)
app.add_middleware(EntryBodyLimit)


@app.middleware("http")
async def prevent_caching(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.exception_handler(RequestValidationError)
async def validation_error(_request: Request, exc: RequestValidationError):
    return JSONResponse(
        {"detail": [{"loc": error["loc"], "msg": error["msg"], "type": error["type"]} for error in exc.errors()]},
        status_code=422,
    )


def unauthorized() -> HTTPException:
    return HTTPException(401, "Требуется вход", headers={"WWW-Authenticate": "Bearer"})


def missing_entry() -> HTTPException:
    return HTTPException(404, "Запись не найдена")


def digest(token: str) -> bytes:
    return sha256(token.encode("utf-8")).digest()


Bearer = Annotated[HTTPAuthorizationCredentials | None, Depends(AUTH)]


def current_user(credentials: Bearer) -> UUID:
    if credentials is None:
        raise unauthorized()
    with connect() as db:
        session = db.execute(
            "SELECT user_id FROM sessions WHERE token_hash = %s AND expires_at > now()",
            (digest(credentials.credentials),),
        ).fetchone()
    if session is None:
        raise unauthorized()
    return session["user_id"]


UserId = Annotated[UUID, Depends(current_user)]


def cipher(request: Request) -> AESGCM:
    return request.app.state.cipher


Cipher = Annotated[AESGCM, Depends(cipher)]


def encrypt(key: AESGCM, owner: UUID, entry_id: UUID, password: str) -> bytes:
    nonce = secrets.token_bytes(12)
    return nonce + key.encrypt(nonce, password.encode("utf-8"), owner.bytes + entry_id.bytes)


def save_images(db, entry_id: UUID, images, removed=()):
    if removed:
        db.execute("DELETE FROM entry_images WHERE entry_id = %s AND id = ANY(%s)", (entry_id, removed))
    if images:
        count = db.execute(
            "SELECT count(*) AS total FROM entry_images WHERE entry_id = %s", (entry_id,)
        ).fetchone()["total"]
        if count + len(images) > MAX_ENTRY_IMAGES:
            raise HTTPException(422, "В записи можно хранить до 3 изображений.")
        with db.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO entry_images (id, entry_id, name, image_ciphertext) VALUES (%s, %s, %s, %s)",
                images,
            )


@app.get("/docs", include_in_schema=False)
def swagger():
    return get_swagger_ui_html(
        openapi_url=app.openapi_url,
        title="Менеджер паролей — Swagger UI",
        swagger_js_url=f"{SWAGGER_ASSETS}/swagger-ui-bundle.js",
        swagger_css_url=f"{SWAGGER_ASSETS}/swagger-ui.css",
    )


@app.get("/health", tags=["Состояние"], summary="Проверить подключение к БД")
def health() -> dict[str, str]:
    try:
        with connect() as db:
            db.execute("SELECT 1").fetchone()
    except psycopg.OperationalError:
        raise HTTPException(503, "База данных недоступна") from None
    return {"status": "ok", "database": "postgresql"}


@app.post("/auth/register", tags=["Аутентификация"], status_code=201, summary="Зарегистрировать пользователя")
def register(body: Credentials) -> UserView:
    password_hash = HASHER.hash(body.master_password.get_secret_value())
    with connect() as db:
        created = db.execute(
            """INSERT INTO users (id, username, password_hash)
            VALUES (%s, %s, %s) ON CONFLICT (username) DO NOTHING RETURNING id, username""",
            (uuid4(), body.username, password_hash),
        ).fetchone()
    if created is None:
        raise HTTPException(409, "Имя пользователя уже занято")
    return UserView(**created)


@app.post("/auth/login", tags=["Аутентификация"], summary="Войти по мастер-паролю")
def login(body: Credentials, request: Request) -> LoginView:
    with connect() as db:
        user = db.execute(
            "SELECT id, password_hash FROM users WHERE username = %s", (body.username,)
        ).fetchone()
    stored_hash = user["password_hash"] if user else request.app.state.dummy_hash
    try:
        HASHER.verify(stored_hash, body.master_password.get_secret_value())
    except VerifyMismatchError:
        raise unauthorized() from None
    if user is None:
        raise unauthorized()
    token = secrets.token_urlsafe(32)
    with connect() as db:
        db.execute("DELETE FROM sessions WHERE expires_at <= now()")
        db.execute(
            """INSERT INTO sessions (token_hash, user_id, expires_at)
            VALUES (%s, %s, now() + %s * interval '1 second')""",
            (digest(token), user["id"], SESSION_SECONDS),
        )
    return LoginView(access_token=token, expires_in=SESSION_SECONDS)


@app.post("/auth/logout", tags=["Аутентификация"], status_code=204, summary="Завершить текущую сессию")
def logout(user: UserId, credentials: Bearer) -> Response:
    assert credentials is not None
    with connect() as db:
        db.execute("DELETE FROM sessions WHERE token_hash = %s AND user_id = %s", (digest(credentials.credentials), user))
    return Response(status_code=204)


@app.get("/entries", tags=["Записи"], summary="Получить список или найти записи")
def list_entries(user: UserId, q: Annotated[str, Query(max_length=160)] = "") -> list[EntryView]:
    query = q.strip()
    with connect() as db:
        rows = db.execute(
            f"""SELECT {ENTRY_FIELDS} FROM entries WHERE user_id = %s
            AND (strpos(lower(service), lower(%s)) > 0 OR strpos(lower(login), lower(%s)) > 0)
            ORDER BY created_at, id""",
            (user, query, query),
        ).fetchall()
    return [EntryView(**row) for row in rows]


@app.post("/entries", tags=["Записи"], status_code=201, summary="Сохранить запись")
def create_entry(body: NewEntry, user: UserId, key: Cipher) -> EntryView:
    entry_id = uuid4()
    blob = encrypt(key, user, entry_id, body.password.get_secret_value())
    images = list(prepare_images(body.images, key, user, entry_id))
    avatar = prepare_avatar(body.avatar, key, user, entry_id) if body.avatar else None
    with connect() as db:
        row = db.execute(
            f"""INSERT INTO entries (id, user_id, service, login, password_ciphertext, avatar_ciphertext)
            VALUES (%s, %s, %s, %s, %s, %s) RETURNING {ENTRY_FIELDS}""",
            (entry_id, user, body.service, body.login, blob, avatar),
        ).fetchone()
        save_images(db, entry_id, images)
    return EntryView(**row)


@app.get("/entries/{entry_id}", tags=["Записи"], summary="Получить данные записи")
def entry_details(entry_id: UUID, user: UserId) -> EntryView:
    with connect() as db:
        row = db.execute(
            f"SELECT {ENTRY_FIELDS} FROM entries WHERE id = %s AND user_id = %s", (entry_id, user)
        ).fetchone()
    if row is None:
        raise missing_entry()
    return EntryView(**row)


@app.put("/entries/{entry_id}", tags=["Записи"], summary="Обновить запись")
def update_entry(entry_id: UUID, body: EntryUpdate, user: UserId, key: Cipher) -> EntryView:
    blob = encrypt(key, user, entry_id, body.password.get_secret_value()) if body.password else None
    images = list(prepare_images(body.images, key, user, entry_id))
    avatar = prepare_avatar(body.avatar, key, user, entry_id) if body.avatar else None
    with connect() as db:
        row = db.execute(
            f"""UPDATE entries SET service = %s, login = %s,
            password_ciphertext = COALESCE(%s, password_ciphertext),
            avatar_ciphertext = CASE WHEN %s THEN %s ELSE avatar_ciphertext END, updated_at = now()
            WHERE id = %s AND user_id = %s RETURNING {ENTRY_FIELDS}""",
            (body.service, body.login, blob, "avatar" in body.model_fields_set, avatar, entry_id, user),
        ).fetchone()
        if row is None:
            raise missing_entry()
        save_images(db, entry_id, images, body.remove_image_ids)
    return EntryView(**row)


@app.get(
    "/entries/{entry_id}/avatar", tags=["Записи"], summary="Открыть аватарку своей записи",
    response_class=Response,
    responses={200: {"content": {"image/webp": {"schema": {"type": "string", "format": "binary"}}}}},
)
def get_entry_avatar(entry_id: UUID, user: UserId, key: Cipher) -> Response:
    with connect() as db:
        row = db.execute(
            "SELECT avatar_ciphertext FROM entries WHERE id = %s AND user_id = %s", (entry_id, user)
        ).fetchone()
    if row is None or row["avatar_ciphertext"] is None:
        raise HTTPException(404, "Аватарка не найдена.")
    blob = row["avatar_ciphertext"]
    try:
        body = key.decrypt(blob[:12], blob[12:], avatar_aad(user, entry_id))
    except InvalidTag:
        raise HTTPException(409, "Не удалось проверить целостность аватарки.") from None
    return Response(body, media_type="image/webp")


@app.get("/entries/{entry_id}/images", tags=["Записи"], summary="Получить список изображений записи")
def list_entry_images(entry_id: UUID, user: UserId) -> list[EntryImageView]:
    with connect() as db:
        rows = db.execute(
            """SELECT i.id, i.name FROM entries AS e
            LEFT JOIN entry_images AS i ON i.entry_id = e.id
            WHERE e.id = %s AND e.user_id = %s ORDER BY i.created_at, i.id""",
            (entry_id, user),
        ).fetchall()
    if not rows:
        raise missing_entry()
    return [EntryImageView(**row) for row in rows if row["id"] is not None]


@app.get(
    "/entries/{entry_id}/images/{image_id}", tags=["Записи"], summary="Открыть изображение своей записи",
    response_class=Response,
    responses={200: {"content": {"image/webp": {"schema": {"type": "string", "format": "binary"}}}}},
)
def get_entry_image(entry_id: UUID, image_id: UUID, user: UserId, key: Cipher) -> Response:
    with connect() as db:
        row = db.execute(
            """SELECT i.image_ciphertext FROM entry_images AS i JOIN entries AS e ON e.id = i.entry_id
            WHERE e.id = %s AND e.user_id = %s AND i.id = %s""",
            (entry_id, user, image_id),
        ).fetchone()
    if row is None:
        raise HTTPException(404, "Изображение не найдено.")
    blob = row["image_ciphertext"]
    try:
        body = key.decrypt(blob[:12], blob[12:], image_aad(user, entry_id, image_id))
    except InvalidTag:
        raise HTTPException(409, "Не удалось проверить целостность изображения.") from None
    return Response(body, media_type="image/webp")


@app.delete("/entries/{entry_id}", tags=["Записи"], status_code=204, summary="Удалить запись")
def delete_entry(entry_id: UUID, user: UserId) -> Response:
    with connect() as db:
        deleted = db.execute("DELETE FROM entries WHERE id = %s AND user_id = %s", (entry_id, user)).rowcount
    if not deleted:
        raise missing_entry()
    return Response(status_code=204)


@app.post(
    "/entries/{entry_id}/password",
    tags=["Записи"],
    summary="Получить пароль своей записи после подтверждения",
    responses={
        401: {"description": "Сессия отсутствует или истекла"},
        403: {"description": "Неверный мастер-пароль"},
        404: {"description": "Запись не найдена"},
        409: {"description": "Ошибка проверки целостности записи"},
    },
)
def reveal_password(entry_id: UUID, body: MasterPassword, user: UserId, key: Cipher) -> PasswordView:
    with connect() as db:
        row = db.execute(
            """SELECT entries.password_ciphertext, users.password_hash
            FROM entries JOIN users ON users.id = entries.user_id
            WHERE entries.id = %s AND entries.user_id = %s""",
            (entry_id, user),
        ).fetchone()
    if row is None:
        raise missing_entry()
    try:
        HASHER.verify(row["password_hash"], body.master_password.get_secret_value())
    except VerifyMismatchError:
        raise HTTPException(403, "Неверный мастер-пароль") from None
    blob = row["password_ciphertext"]
    try:
        password = key.decrypt(blob[:12], blob[12:], user.bytes + entry_id.bytes).decode("utf-8")
    except InvalidTag:
        raise HTTPException(409, "Проверка целостности записи завершилась ошибкой") from None
    return PasswordView(password=password)


@app.post("/passwords/generate", tags=["Генератор"], summary="Сгенерировать пароль")
def generate_password(body: GenerateRequest, _user: UserId) -> PasswordView:
    alphabets = [ALPHABETS[group] for group in body.groups]
    characters = [secrets.choice(alphabet) for alphabet in alphabets]
    combined = "".join(alphabets)
    characters.extend(secrets.choice(combined) for _ in range(body.length - len(characters)))
    RANDOMIZER.shuffle(characters)
    return PasswordView(password="".join(characters))


@app.get("/config.js", include_in_schema=False)
def frontend_config() -> Response:
    return Response("export const demoMode = false;", media_type="text/javascript")


@app.get("/appearance.js", include_in_schema=False)
@app.get("/theme.css", include_in_schema=False)
@app.get("/fingerprint.webp", include_in_schema=False)
def shared_asset(request: Request):
    return FileResponse(SITE / request.url.path.lstrip("/"))


app.mount("/", StaticFiles(directory=SITE / "demo", html=True), name="frontend")
