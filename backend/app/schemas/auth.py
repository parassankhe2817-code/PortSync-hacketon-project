"""Authentication and user-management schemas."""

from pydantic import Field, field_validator

from app.schemas.common import Role, StrictModel


class RegisterRequest(StrictModel):
    full_name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=150)
    password: str = Field(min_length=6, max_length=72)

    @field_validator("email")
    @classmethod
    def valid_email(cls, value: str) -> str:
        value = value.lower().strip()
        if "@" not in value or "." not in value.split("@")[-1]:
            raise ValueError("A valid email address is required.")
        return value


class LoginRequest(StrictModel):
    email: str = Field(min_length=5, max_length=150)
    password: str = Field(min_length=1, max_length=72)

    @field_validator("email")
    @classmethod
    def normalise_email(cls, value: str) -> str:
        return value.lower().strip()


class ProfileUpdate(StrictModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=100)
    current_password: str | None = Field(default=None, max_length=72)
    new_password: str | None = Field(default=None, min_length=6, max_length=72)


class UserCreate(StrictModel):
    full_name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=150)
    password: str = Field(min_length=6, max_length=72)
    role: Role = "OPERATOR"

    @field_validator("email")
    @classmethod
    def valid_email(cls, value: str) -> str:
        value = value.lower().strip()
        if "@" not in value or "." not in value.split("@")[-1]:
            raise ValueError("A valid email address is required.")
        return value


class UserUpdate(StrictModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=100)
    role: Role | None = None
    password: str | None = Field(default=None, min_length=6, max_length=72)
