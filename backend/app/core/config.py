from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    PROJECT_NAME: str = "CaptainHook API"
    VERSION: str = "0.1.0"
    API_V1_STR: str = "/api/v1"
    DATABASE_URL: str = "sqlite:///./captainhook.db"
    WEB_PUSH_VAPID_PUBLIC_KEY: str | None = None
    WEB_PUSH_VAPID_PRIVATE_KEY: str | None = None
    WEB_PUSH_VAPID_CLAIMS_SUBJECT: str = "mailto:captainhook@example.com"
    WEB_PUSH_DEFAULT_URL: str = "/"
    WEB_PUSH_DEFAULT_ICON: str | None = None
    EXPO_PUSH_ACCESS_TOKEN: str | None = None
    FCM_PROJECT_ID: str | None = None
    FCM_SERVICE_ACCOUNT_FILE: str | None = None

    @field_validator("FCM_SERVICE_ACCOUNT_FILE")
    @classmethod
    def resolve_fcm_service_account_file(cls, value: str | None) -> str | None:
        if not value:
            return value

        path = Path(value).expanduser()
        if path.is_absolute():
            return str(path)
        return str((BACKEND_DIR / path).resolve())

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
