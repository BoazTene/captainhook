from datetime import datetime
from enum import Enum
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class PushChannel(str, Enum):
    WEB_PUSH = "web_push"
    EXPO = "expo"
    FCM = "fcm"


class PushSubscriptionKeys(BaseModel):
    p256dh: str
    auth: str


class PushSubscriptionCreate(BaseModel):
    client_id: str = Field(min_length=1, max_length=255)
    channel: PushChannel = PushChannel.WEB_PUSH
    endpoint: str | None = Field(default=None, min_length=1, max_length=2000)
    keys: PushSubscriptionKeys | None = None
    device_token: str | None = Field(default=None, min_length=1, max_length=4096)
    device_platform: str | None = Field(default=None, max_length=255)
    user_agent: str | None = Field(default=None, max_length=1024)

    @model_validator(mode="after")
    def validate_channel_payload(self) -> "PushSubscriptionCreate":
        if self.channel == PushChannel.WEB_PUSH:
            if not self.endpoint or self.keys is None:
                raise ValueError("web_push subscriptions require endpoint and keys.")
            return self

        if self.channel in {PushChannel.EXPO, PushChannel.FCM} and not self.device_token:
            raise ValueError("expo and fcm subscriptions require device_token.")

        return self


class PushSubscriptionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    client_id: str
    channel: PushChannel
    endpoint: str | None
    device_platform: str | None
    user_agent: str | None
    created_at: datetime
    disabled_at: datetime | None


class WebPushPublicKeyResponse(BaseModel):
    public_key: str | None


class NotificationSettingsRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    timezone: str
    morning_reminder_time: str
    follow_up_start_time: str
    follow_up_end_time: str
    follow_up_interval_minutes: int


class NotificationSettingsUpdate(BaseModel):
    timezone: str = Field(min_length=1, max_length=255)
    morning_reminder_time: str
    follow_up_start_time: str
    follow_up_end_time: str
    follow_up_interval_minutes: int = Field(ge=0, le=24 * 60)

    @field_validator("timezone")
    @classmethod
    def validate_timezone(cls, value: str) -> str:
        normalized = value.strip()
        try:
            ZoneInfo(normalized)
        except ZoneInfoNotFoundError as exc:
            raise ValueError("timezone must be a valid IANA timezone.") from exc
        return normalized

    @field_validator("morning_reminder_time", "follow_up_start_time", "follow_up_end_time")
    @classmethod
    def validate_time_slot(cls, value: str) -> str:
        normalized = value.strip()
        parts = normalized.split(":")
        if len(parts) != 2:
            raise ValueError("time must use HH:MM format.")

        try:
            hour = int(parts[0])
            minute = int(parts[1])
        except ValueError as exc:
            raise ValueError("time must use HH:MM format.") from exc

        if not 0 <= hour <= 23:
            raise ValueError("hour must be between 00 and 23.")
        if not 0 <= minute <= 59:
            raise ValueError("minutes must be between 00 and 59.")

        return f"{hour:02d}:{minute:02d}"

    @field_validator("follow_up_interval_minutes")
    @classmethod
    def validate_interval_minutes(cls, value: int) -> int:
        if value != 0 and value % 5 != 0:
            raise ValueError("follow_up_interval_minutes must be in 5-minute increments.")
        return value
