from __future__ import annotations

import base64
import json
import logging
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from fastapi import HTTPException
import requests
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.push_subscription import PushSubscriptionModel
from app.schemas.notification import PushChannel, PushSubscriptionCreate

logger = logging.getLogger(__name__)
_GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token"


def _base64url_encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


@dataclass(frozen=True)
class NotificationPayload:
    title: str
    body: str
    url: str
    icon: str | None
    sent_at: str

    def as_dict(self) -> dict[str, Any]:
        return {
            "title": self.title,
            "body": self.body,
            "url": self.url,
            "icon": self.icon,
            "sentAt": self.sent_at,
        }


class PushDeliveryError(RuntimeError):
    def __init__(self, message: str, *, disable_subscription: bool = False) -> None:
        super().__init__(message)
        self.disable_subscription = disable_subscription


class PushChannelService(ABC):
    channel: PushChannel

    @abstractmethod
    def register(self, db: Session, payload: PushSubscriptionCreate) -> PushSubscriptionModel:
        raise NotImplementedError

    @abstractmethod
    def send(self, subscription: PushSubscriptionModel, payload: NotificationPayload) -> None:
        raise NotImplementedError


@dataclass
class FcmAccessToken:
    access_token: str
    expires_at: datetime

    def is_valid(self) -> bool:
        return datetime.now(timezone.utc) + timedelta(seconds=60) < self.expires_at


class FcmAccessTokenProvider:
    def __init__(self, service_account_file: str) -> None:
        self._service_account_file = Path(service_account_file)
        self._token: FcmAccessToken | None = None
        self._service_account = self._load_service_account()

    def _load_service_account(self) -> dict[str, str]:
        if not self._service_account_file.is_file():
            raise RuntimeError(
                f"FCM service account file '{self._service_account_file}' does not exist."
            )

        payload = json.loads(self._service_account_file.read_text())
        required_fields = ["client_email", "private_key", "token_uri"]
        missing_fields = [field for field in required_fields if not payload.get(field)]
        if missing_fields:
            raise RuntimeError(
                f"FCM service account file is missing fields: {', '.join(missing_fields)}."
            )
        return payload

    def _build_jwt_assertion(self) -> str:
        now = int(time.time())
        header = {"alg": "RS256", "typ": "JWT"}
        claims = {
            "iss": self._service_account["client_email"],
            "scope": "https://www.googleapis.com/auth/firebase.messaging",
            "aud": self._service_account.get("token_uri", _GOOGLE_OAUTH_TOKEN_URL),
            "iat": now,
            "exp": now + 3600,
        }

        encoded_header = _base64url_encode(
            json.dumps(header, separators=(",", ":"), sort_keys=True).encode("utf-8")
        )
        encoded_claims = _base64url_encode(
            json.dumps(claims, separators=(",", ":"), sort_keys=True).encode("utf-8")
        )
        signing_input = f"{encoded_header}.{encoded_claims}".encode("ascii")

        private_key = serialization.load_pem_private_key(
            self._service_account["private_key"].encode("utf-8"),
            password=None,
        )
        signature = private_key.sign(
            signing_input,
            padding.PKCS1v15(),
            hashes.SHA256(),
        )
        return f"{encoded_header}.{encoded_claims}.{_base64url_encode(signature)}"

    def get_access_token(self) -> str:
        if self._token and self._token.is_valid():
            return self._token.access_token

        token_uri = self._service_account.get("token_uri", _GOOGLE_OAUTH_TOKEN_URL)
        response = requests.post(
            token_uri,
            data={
                "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                "assertion": self._build_jwt_assertion(),
            },
            timeout=15,
        )
        if not response.ok:
            raise RuntimeError(
                f"Failed to fetch Google access token: {response.status_code} {response.text}"
            )

        payload = response.json()
        access_token = payload.get("access_token")
        expires_in = int(payload.get("expires_in", 3600))
        if not access_token:
            raise RuntimeError("Google OAuth response did not contain an access_token.")

        self._token = FcmAccessToken(
            access_token=access_token,
            expires_at=datetime.now(timezone.utc) + timedelta(seconds=expires_in),
        )
        return access_token


class WebPushChannelService(PushChannelService):
    channel = PushChannel.WEB_PUSH

    def __init__(self) -> None:
        self._sender = self._build_sender()

    def _build_sender(self):
        try:
            import pywebpush  # noqa: F401
        except ImportError:
            logger.warning("pywebpush is not installed; web push notifications will be dropped.")
            return None

        if not settings.WEB_PUSH_VAPID_PRIVATE_KEY:
            logger.warning("WEB_PUSH_VAPID_PRIVATE_KEY is missing; web push notifications will be dropped.")
            return None

        logger.info(
            "Web push channel configured subject=%s public_key_present=%s private_key_present=%s",
            settings.WEB_PUSH_VAPID_CLAIMS_SUBJECT,
            bool(settings.WEB_PUSH_VAPID_PUBLIC_KEY),
            bool(settings.WEB_PUSH_VAPID_PRIVATE_KEY),
        )
        return True

    def register(self, db: Session, payload: PushSubscriptionCreate) -> PushSubscriptionModel:
        if not payload.endpoint or payload.keys is None:
            raise HTTPException(status_code=400, detail="Web push subscriptions require endpoint and keys.")

        existing_stmt = select(PushSubscriptionModel).where(
            PushSubscriptionModel.channel == self.channel.value,
            PushSubscriptionModel.endpoint == payload.endpoint,
        )
        existing = db.scalar(existing_stmt)
        if existing:
            existing.client_id = payload.client_id
            existing.endpoint = payload.endpoint
            existing.p256dh = payload.keys.p256dh
            existing.auth = payload.keys.auth
            existing.user_agent = payload.user_agent
            existing.device_token = None
            existing.device_platform = None
            existing.disabled_at = None
            db.commit()
            db.refresh(existing)
            logger.info("Updated existing web push subscription id=%s", existing.id)
            return existing

        subscription = PushSubscriptionModel(
            channel=self.channel.value,
            client_id=payload.client_id,
            endpoint=payload.endpoint,
            p256dh=payload.keys.p256dh,
            auth=payload.keys.auth,
            user_agent=payload.user_agent,
        )
        db.add(subscription)
        db.commit()
        db.refresh(subscription)
        logger.info("Created web push subscription id=%s", subscription.id)
        return subscription

    def send(self, subscription: PushSubscriptionModel, payload: NotificationPayload) -> None:
        if not self._sender:
            logger.warning(
                "Web push sender is not configured. Dropping notification for subscription_id=%s title=%s",
                subscription.id,
                payload.title,
            )
            return

        from pywebpush import webpush  # type: ignore

        try:
            webpush(
                subscription_info={
                    "endpoint": subscription.endpoint,
                    "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
                },
                data=json.dumps(payload.as_dict()),
                vapid_private_key=settings.WEB_PUSH_VAPID_PRIVATE_KEY,
                vapid_claims={"sub": settings.WEB_PUSH_VAPID_CLAIMS_SUBJECT},
            )
        except WebPushException as ex:
            logger.error(
                "Web push failed for subscription_id=%s title=%s: %s",
                subscription.id,
                payload.title,
                repr(ex),
            )
            

class FcmChannelService(PushChannelService):
    channel = PushChannel.FCM

    def __init__(self) -> None:
        self._project_id = settings.FCM_PROJECT_ID
        self._service_account_file = settings.FCM_SERVICE_ACCOUNT_FILE
        self._token_provider = self._build_token_provider()

    def _build_token_provider(self) -> FcmAccessTokenProvider | None:
        if not self._project_id or not self._service_account_file:
            logger.warning(
                "FCM is not fully configured project_id_present=%s service_account_present=%s",
                bool(self._project_id),
                bool(self._service_account_file),
            )
            return None

        try:
            logger.info("FCM channel configured project_id=%s", self._project_id)
            return FcmAccessTokenProvider(self._service_account_file)
        except Exception:
            logger.exception("Failed to initialize FCM token provider.")
            return None

    def register(self, db: Session, payload: PushSubscriptionCreate) -> PushSubscriptionModel:
        if not payload.device_token:
            raise HTTPException(status_code=400, detail="FCM subscriptions require device_token.")

        existing_stmt = select(PushSubscriptionModel).where(
            PushSubscriptionModel.channel == self.channel.value,
            PushSubscriptionModel.device_token == payload.device_token,
        )
        existing = db.scalar(existing_stmt)
        if existing:
            existing.client_id = payload.client_id
            existing.device_token = payload.device_token
            existing.device_platform = payload.device_platform
            existing.user_agent = payload.user_agent
            existing.endpoint = None
            existing.p256dh = None
            existing.auth = None
            existing.disabled_at = None
            db.commit()
            db.refresh(existing)
            logger.info("Updated existing FCM subscription id=%s", existing.id)
            return existing

        subscription = PushSubscriptionModel(
            channel=self.channel.value,
            client_id=payload.client_id,
            device_token=payload.device_token,
            device_platform=payload.device_platform,
            user_agent=payload.user_agent,
        )
        db.add(subscription)
        db.commit()
        db.refresh(subscription)
        logger.info("Created FCM subscription id=%s", subscription.id)
        return subscription

    def send(self, subscription: PushSubscriptionModel, payload: NotificationPayload) -> None:
        if not subscription.device_token:
            raise RuntimeError("FCM subscription is missing device_token.")
        if not self._project_id or not self._token_provider:
            logger.warning(
                "FCM sender is not configured. Dropping notification for subscription_id=%s title=%s",
                subscription.id,
                payload.title,
            )
            return

        response = requests.post(
            f"https://fcm.googleapis.com/v1/projects/{self._project_id}/messages:send",
            headers={
                "Authorization": f"Bearer {self._token_provider.get_access_token()}",
                "Content-Type": "application/json; charset=UTF-8",
            },
            json={
                "message": {
                    "token": subscription.device_token,
                    "notification": {
                        "title": payload.title,
                        "body": payload.body,
                    },
                    "data": {
                        "url": payload.url,
                        "icon": payload.icon or "",
                        "sentAt": payload.sent_at,
                        "channel": "captainhook",
                    },
                    "android": {
                        "priority": "high",
                        "notification": {
                            "channel_id": "captainhook-reminders",
                        },
                    },
                    "apns": {
                        "headers": {
                            "apns-priority": "10",
                        },
                        "payload": {
                            "aps": {
                                "sound": "default",
                            }
                        },
                    },
                }
            },
            timeout=15,
        )
        if response.ok:
            return

        error_detail = response.text
        if response.status_code in {400, 404} and "UNREGISTERED" in error_detail:
            raise PushDeliveryError(
                f"FCM token is unregistered for subscription_id={subscription.id}: {error_detail}",
                disable_subscription=True,
            )
        raise PushDeliveryError(
            f"FCM push failed for subscription_id={subscription.id}: {response.status_code} {error_detail}"
        )


class ExpoPushChannelService(PushChannelService):
    channel = PushChannel.EXPO
    _push_api_url = "https://exp.host/--/api/v2/push/send"

    def register(self, db: Session, payload: PushSubscriptionCreate) -> PushSubscriptionModel:
        if not payload.device_token:
            raise HTTPException(status_code=400, detail="Expo subscriptions require device_token.")

        existing_stmt = select(PushSubscriptionModel).where(
            PushSubscriptionModel.channel == self.channel.value,
            PushSubscriptionModel.device_token == payload.device_token,
        )
        existing = db.scalar(existing_stmt)
        if existing:
            existing.client_id = payload.client_id
            existing.device_token = payload.device_token
            existing.device_platform = payload.device_platform
            existing.user_agent = payload.user_agent
            existing.endpoint = None
            existing.p256dh = None
            existing.auth = None
            existing.disabled_at = None
            db.commit()
            db.refresh(existing)
            logger.info("Updated existing Expo push subscription id=%s", existing.id)
            return existing

        subscription = PushSubscriptionModel(
            channel=self.channel.value,
            client_id=payload.client_id,
            device_token=payload.device_token,
            device_platform=payload.device_platform,
            user_agent=payload.user_agent,
        )
        db.add(subscription)
        db.commit()
        db.refresh(subscription)
        logger.info("Created Expo push subscription id=%s", subscription.id)
        return subscription

    def send(self, subscription: PushSubscriptionModel, payload: NotificationPayload) -> None:
        if not subscription.device_token:
            raise PushDeliveryError("Expo subscription is missing device_token.")

        headers = {
            "Accept": "application/json",
            "Accept-encoding": "gzip, deflate",
            "Content-Type": "application/json",
        }
        if settings.EXPO_PUSH_ACCESS_TOKEN:
            headers["Authorization"] = f"Bearer {settings.EXPO_PUSH_ACCESS_TOKEN}"

        response = requests.post(
            self._push_api_url,
            headers=headers,
            json={
                "to": subscription.device_token,
                "sound": "default",
                "title": payload.title,
                "body": payload.body,
                "data": {
                    "url": payload.url,
                    "icon": payload.icon or "",
                    "sentAt": payload.sent_at,
                },
                "priority": "high",
            },
            timeout=15,
        )
        if not response.ok:
            raise PushDeliveryError(
                f"Expo push failed for subscription_id={subscription.id}: {response.status_code} {response.text}"
            )

        response_payload = response.json()
        ticket = response_payload.get("data")
        if isinstance(ticket, list):
            ticket = ticket[0] if ticket else None

        if not isinstance(ticket, dict):
            raise PushDeliveryError(
                f"Expo push returned an unexpected ticket payload for subscription_id={subscription.id}: {response_payload}"
            )

        if ticket.get("status") == "ok":
            return

        details = ticket.get("details") or {}
        should_disable = details.get("error") == "DeviceNotRegistered"
        raise PushDeliveryError(
            f"Expo push ticket error for subscription_id={subscription.id}: {ticket}",
            disable_subscription=should_disable,
        )


class PushChannelRegistry:
    def __init__(self, services: list[PushChannelService]) -> None:
        self._services = {service.channel: service for service in services}

    def get(self, channel: PushChannel) -> PushChannelService:
        service = self._services.get(channel)
        if service is None:
            raise HTTPException(status_code=400, detail=f"Unsupported push channel '{channel}'.")
        return service


def build_push_channel_registry() -> PushChannelRegistry:
    return PushChannelRegistry(
        services=[
            WebPushChannelService(),
            ExpoPushChannelService(),
            FcmChannelService(),
        ]
    )
