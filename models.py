import string
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, SecretStr, StringConstraints, field_validator

Username = Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, pattern=r"^[a-z0-9_.-]{3,40}$")]
ServiceName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
AccountName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
CharacterGroup = Literal["lower", "upper", "digits", "symbols"]
MAX_ENTRY_IMAGES = 3
MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_ENCODED_IMAGE = 4 * ((MAX_IMAGE_BYTES + 2) // 3)
ALPHABETS = {
    "lower": string.ascii_lowercase,
    "upper": string.ascii_uppercase,
    "digits": string.digits,
    "symbols": "!@#$%^&*()-_=+",
}


class RequestModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class MasterPassword(RequestModel):
    master_password: SecretStr = Field(min_length=12, max_length=128)


class Credentials(MasterPassword):
    username: Username


class EntryImageInput(RequestModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]
    media_type: Literal["image/jpeg", "image/png", "image/webp"]
    data: str = Field(min_length=1, max_length=MAX_ENCODED_IMAGE, repr=False)


class NewEntry(RequestModel):
    service: ServiceName
    login: AccountName
    password: SecretStr = Field(min_length=1, max_length=512)
    avatar: EntryImageInput | None = None
    images: list[EntryImageInput] = Field(default_factory=list, max_length=MAX_ENTRY_IMAGES)


class EntryUpdate(RequestModel):
    service: ServiceName
    login: AccountName
    password: SecretStr | None = Field(default=None, min_length=1, max_length=512)
    avatar: EntryImageInput | None = None
    images: list[EntryImageInput] = Field(default_factory=list, max_length=MAX_ENTRY_IMAGES)
    remove_image_ids: list[UUID] = Field(default_factory=list, max_length=MAX_ENTRY_IMAGES)


class GenerateRequest(RequestModel):
    length: int = Field(default=16, strict=True, ge=8, le=128)
    groups: list[CharacterGroup] = Field(default_factory=lambda: list(ALPHABETS), min_length=1, max_length=4)

    @field_validator("groups")
    @classmethod
    def validate_groups(cls, groups: list[CharacterGroup]) -> list[CharacterGroup]:
        if len(set(groups)) != len(groups):
            raise ValueError("Each character group may appear only once")
        return groups


class UserView(BaseModel):
    id: UUID
    username: str


class LoginView(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int


class EntryView(BaseModel):
    id: UUID
    service: str
    login: str
    created_at: datetime
    updated_at: datetime
    has_avatar: bool


class EntryImageView(BaseModel):
    id: UUID
    name: str


class PasswordView(BaseModel):
    password: str
