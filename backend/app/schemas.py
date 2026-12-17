import re
from datetime import date
from typing import Annotated, Literal
from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, field_validator
from .themes import THEME_IDS

Visibility = Literal["public", "friends", "private"]
def _known_theme(value: str) -> str:
    if value not in THEME_IDS:
        raise ValueError("Tema aleasă nu există.")
    return value

Theme = Annotated[str, AfterValidator(_known_theme)]

def _clean_line(value: str) -> str:
    return " ".join(value.split())

def _adult_enough(value: date | None) -> date | None:
    if value is None:
        return value
    today = date.today()
    if value.year < 1900 or value > today:
        raise ValueError("Data nașterii nu este validă.")
    age = today.year - value.year - ((today.month, today.day) < (value.month, value.day))
    if age < 13:
        raise ValueError("Trebuie să ai cel puțin 13 ani ca să îți faci cont.")
    return value

def _phone(value: str) -> str:
    value = value.strip()
    if value and not re.fullmatch(r"\+?[0-9][0-9 ().-]{5,24}", value):
        raise ValueError("Numărul de telefon poate conține doar cifre, spații, +, -, ( și ).")
    return value

def _website(value: str) -> str:
    value = value.strip()
    if value and not re.match(r"^https?://", value, re.I):
        value = "https://" + value
    # Doar adrese http(s), ca linkul să nu poată rula cod în pagină.
    if value and not re.fullmatch(r"https?://[^\s<>\"']+\.[^\s<>\"']+", value, re.I):
        raise ValueError("Adresa site-ului nu este validă.")
    return value

Line = lambda size: Annotated[str, AfterValidator(_clean_line), Field(max_length=size)]
BirthDate = Annotated[date | None, AfterValidator(_adult_enough)]

class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

class Register(StrictInput):
    username: str = Field(pattern=r"^[a-z0-9_]{3,30}$")
    display_name: str = Field(min_length=2, max_length=60)
    password: str = Field(min_length=12, max_length=128)
    email: EmailStr
    birth_date: BirthDate = None
    city: Line(80) = ""
    country: Line(80) = ""
    gender: Literal["", "f", "m"] = ""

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
    """Toate câmpurile sunt opționale: se schimbă doar ce trimiți."""
    display_name: str = Field(default=None, min_length=2, max_length=60)
    bio: str = Field(default=None, max_length=500)
    theme: Theme = None
    avatar_id: str | None = None
    cover_id: str | None = None
    birth_date: BirthDate = None
    city: Line(80) = None
    country: Line(80) = None
    education: Line(300) = None
    occupation: Line(120) = None
    phone: Annotated[str, AfterValidator(_phone), Field(max_length=30)] = None
    contact_email: EmailStr | Literal[""] = None
    website: Annotated[str, AfterValidator(_website), Field(max_length=200)] = None
    contact_visibility: Visibility = None
    gender: Literal["", "f", "m"] = None
    personalized_ads: bool = None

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
    theme: str
    avatar_id: str | None
    cover_id: str | None
    city: str
    country: str

class ProfileDetails(PublicUser):
    """Profilul complet; contactul și data nașterii apar doar celor care au voie să le vadă."""
    education: str
    occupation: str
    birth_date: date | None = None
    phone: str = ""
    contact_email: str = ""
    website: str = ""
    contact_visible: bool = False

class PostOutput(BaseModel):
    id: int
    body: str
    visibility: Visibility
    created_at: str
    author: PublicUser
    media_id: str | None
    attachment: dict | None = None
    moderation_status: str
    likes: int = 0
    comments: int = 0
    liked: bool = False
    saved: bool = False
    reaction: str | None = None
    top_reactions: list[str] = []
    topics: list[str] = []
    reasons: list[str] = []
