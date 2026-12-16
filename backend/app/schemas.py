from typing import Literal
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

Visibility = Literal["public", "friends", "private"]
Theme = Literal["padure", "cer", "apus"]

class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

class Register(StrictInput):
    username: str = Field(pattern=r"^[a-z0-9_]{3,30}$")
    display_name: str = Field(min_length=2, max_length=60)
    password: str = Field(min_length=12, max_length=128)
    email: EmailStr | None = None

    @field_validator("display_name")
    @classmethod
    def clean_name(cls, value):
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Numele trebuie să aibă cel puțin două caractere.")
        return value

class Login(StrictInput):
    username: str = Field(min_length=1, max_length=30)
    password: str = Field(min_length=1, max_length=128)

class ProfileUpdate(StrictInput):
    display_name: str = Field(min_length=2, max_length=60)
    bio: str = Field(max_length=500)
    theme: Theme
    avatar_id: str | None = None

    @field_validator("display_name")
    @classmethod
    def clean_name(cls, value):
        return Register.clean_name(value)

class PostInput(StrictInput):
    body: str = Field(min_length=1, max_length=3000)
    visibility: Visibility = "friends"
    media_id: str | None = None

    @field_validator("body")
    @classmethod
    def clean_body(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Scrie un mesaj înainte de publicare.")
        return value

class VisibilityUpdate(StrictInput):
    visibility: Visibility

class PublicUser(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    display_name: str
    bio: str
    theme: Theme
    avatar_id: str | None

class PostOutput(BaseModel):
    id: int
    body: str
    visibility: Visibility
    created_at: str
    author: PublicUser
    media_id: str | None
    moderation_status: str
