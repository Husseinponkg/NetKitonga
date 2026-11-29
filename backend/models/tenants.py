from pydantic import BaseModel, Field, field_validator, EmailStr
from backend.utils.security import (
    validate_password,
    validate_phone,
    validate_business_name,
    sanitize_string,
)


class TenantRegister(BaseModel):
    business_name: str = Field(..., min_length=2, max_length=100)
    system_name: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    phone_number: str = Field(default="", max_length=30)

    @field_validator("business_name", "system_name")
    @classmethod
    def _validate_names(cls, v: str) -> str:
        return validate_business_name(sanitize_string(v))

    @field_validator("password")
    @classmethod
    def _validate_password(cls, v: str) -> str:
        return validate_password(v)

    @field_validator("phone_number")
    @classmethod
    def _validate_phone(cls, v: str) -> str:
        return validate_phone(v)


class TenantLogin(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("password")
    @classmethod
    def _validate_password(cls, v: str) -> str:
        return sanitize_string(v)


class TenantUpdate(BaseModel):
    business_name: str = Field(..., min_length=2, max_length=100)
    system_name: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(default="", max_length=128)
    phone_number: str = Field(default="", max_length=30)

    @field_validator("business_name", "system_name")
    @classmethod
    def _validate_names(cls, v: str) -> str:
        return validate_business_name(sanitize_string(v))

    @field_validator("password")
    @classmethod
    def _validate_password(cls, v: str) -> str:
        if v == "":
            return v
        return validate_password(v)

    @field_validator("phone_number")
    @classmethod
    def _validate_phone(cls, v: str) -> str:
        return validate_phone(v)


class TenantDelete(BaseModel):
    id: int = Field(..., gt=0)
