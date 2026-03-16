from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Any, Protocol
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import select

from app.core.config import settings
from app.core.db import SessionLocal
from app.models.notification_settings import NotificationSettingsModel
from app.models.push_subscription import PushSubscriptionModel
from app.schemas.notification import NotificationSettingsUpdate, PushSubscriptionCreate
from app.services.event_service import list_events_for_day

logger = logging.getLogger(__name__)


class WebPushSender(Protocol):
    def send(self, subscription: PushSubscriptionModel, payload: dict[str, Any]) -> None:
        ...


class NoopWebPushSender:
    def send(self, subscription: PushSubscriptionModel, payload: dict[str, Any]) -> None:
        logger.warning(
            "Web push sender is not configured. Dropping notification for subscription_id=%s title=%s",
            subscription.id,
            payload.get("title"),
        )


class PyWebPushSender:
    def __init__(self, vapid_private_key: str, vapid_subject: str) -> None:
        self.vapid_private_key = vapid_private_key
        self.vapid_subject = vapid_subject

    def send(self, subscription: PushSubscriptionModel, payload: dict[str, Any]) -> None:
        from pywebpush import webpush  # type: ignore

        webpush(
            subscription_info={
                "endpoint": subscription.endpoint,
                "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
            },
            data=json.dumps(payload),
            vapid_private_key=self.vapid_private_key,
            vapid_claims={"sub": self.vapid_subject},
        )


def _build_sender() -> WebPushSender:
    try:
        import pywebpush  # noqa: F401
    except ImportError:
        logger.warning("pywebpush is not installed; using NoopWebPushSender.")
        return NoopWebPushSender()

    if not settings.WEB_PUSH_VAPID_PRIVATE_KEY:
        logger.warning("WEB_PUSH_VAPID_PRIVATE_KEY is missing; using NoopWebPushSender.")
        return NoopWebPushSender()

    logger.info(
        "Web push sender configured subject=%s public_key_present=%s private_key_present=%s",
        settings.WEB_PUSH_VAPID_CLAIMS_SUBJECT,
        bool(settings.WEB_PUSH_VAPID_PUBLIC_KEY),
        bool(settings.WEB_PUSH_VAPID_PRIVATE_KEY),
    )

    return PyWebPushSender(
        vapid_private_key=settings.WEB_PUSH_VAPID_PRIVATE_KEY,
        vapid_subject=settings.WEB_PUSH_VAPID_CLAIMS_SUBJECT,
    )


_sender = _build_sender()


def _subscription_log_label(subscription: PushSubscriptionModel) -> str:
    endpoint_preview = subscription.endpoint[:80]
    if len(subscription.endpoint) > 80:
        endpoint_preview += "..."
    return (
        f"id={subscription.id} client_id={subscription.client_id} "
        f"disabled_at={subscription.disabled_at} endpoint={endpoint_preview}"
    )


def register_subscription(payload: PushSubscriptionCreate) -> PushSubscriptionModel:
    with SessionLocal() as db:
        existing_stmt = select(PushSubscriptionModel).where(PushSubscriptionModel.endpoint == payload.endpoint)
        existing = db.scalar(existing_stmt)
        if existing:
            existing.client_id = payload.client_id
            existing.p256dh = payload.keys.p256dh
            existing.auth = payload.keys.auth
            existing.user_agent = payload.user_agent
            existing.disabled_at = None
            db.commit()
            db.refresh(existing)
            logger.info("Updated existing push subscription id=%s", existing.id)
            return existing

        subscription = PushSubscriptionModel(
            client_id=payload.client_id,
            endpoint=payload.endpoint,
            p256dh=payload.keys.p256dh,
            auth=payload.keys.auth,
            user_agent=payload.user_agent,
        )
        db.add(subscription)
        db.commit()
        db.refresh(subscription)
        logger.info("Created push subscription id=%s", subscription.id)
        return subscription


def list_subscriptions(client_id: str | None = None) -> list[PushSubscriptionModel]:
    with SessionLocal() as db:
        stmt = select(PushSubscriptionModel)
        if client_id:
            stmt = stmt.where(PushSubscriptionModel.client_id == client_id)
        stmt = stmt.order_by(PushSubscriptionModel.created_at.desc())
        return list(db.scalars(stmt).all())


def disable_subscription(subscription_id: int) -> None:
    with SessionLocal() as db:
        subscription = db.get(PushSubscriptionModel, subscription_id)
        if subscription is None:
            raise HTTPException(status_code=404, detail=f"Subscription with id {subscription_id} not found.")
        subscription.disabled_at = datetime.now(timezone.utc)
        db.commit()
        logger.info("Disabled push subscription id=%s", subscription_id)


def _get_or_create_notification_settings(db) -> NotificationSettingsModel:
    settings_row = db.get(NotificationSettingsModel, 1)
    if settings_row is not None:
        changed = False
        if not settings_row.timezone:
            settings_row.timezone = _default_timezone_name()
            changed = True
        if not settings_row.morning_reminder_time:
            settings_row.morning_reminder_time = "09:00"
            changed = True
        if not settings_row.follow_up_start_time:
            settings_row.follow_up_start_time = "15:00"
            changed = True
        if not settings_row.follow_up_end_time:
            settings_row.follow_up_end_time = "22:00"
            changed = True
        if changed:
            db.commit()
            db.refresh(settings_row)
        return settings_row

    settings_row = NotificationSettingsModel(id=1, timezone=_default_timezone_name())
    db.add(settings_row)
    db.commit()
    db.refresh(settings_row)
    return settings_row


def get_notification_settings() -> NotificationSettingsModel:
    with SessionLocal() as db:
        return _get_or_create_notification_settings(db)


def update_notification_settings(payload: NotificationSettingsUpdate) -> NotificationSettingsModel:
    if _time_string_to_minutes(payload.follow_up_end_time) < _time_string_to_minutes(payload.follow_up_start_time):
        raise HTTPException(status_code=400, detail="follow_up_end_time must be greater than or equal to follow_up_start_time.")

    with SessionLocal() as db:
        logger.info(
            "Updating notification settings timezone=%s morning=%s follow_up_start=%s follow_up_end=%s interval=%s",
            payload.timezone,
            payload.morning_reminder_time,
            payload.follow_up_start_time,
            payload.follow_up_end_time,
            payload.follow_up_interval_minutes,
        )
        settings_row = _get_or_create_notification_settings(db)
        settings_row.timezone = payload.timezone
        settings_row.morning_reminder_time = payload.morning_reminder_time
        settings_row.follow_up_start_time = payload.follow_up_start_time
        settings_row.follow_up_end_time = payload.follow_up_end_time
        settings_row.follow_up_interval_minutes = payload.follow_up_interval_minutes
        db.commit()
        db.refresh(settings_row)
        logger.info(
            "Notification settings saved timezone=%s morning=%s follow_up_start=%s follow_up_end=%s interval=%s",
            settings_row.timezone,
            settings_row.morning_reminder_time,
            settings_row.follow_up_start_time,
            settings_row.follow_up_end_time,
            settings_row.follow_up_interval_minutes,
        )
        return settings_row


def _get_local_now(timezone_name: str) -> datetime:
    return datetime.now(timezone.utc).astimezone(ZoneInfo(timezone_name))


def _default_timezone_name() -> str:
    tzinfo = datetime.now().astimezone().tzinfo
    timezone_name = getattr(tzinfo, "key", None)
    return timezone_name or "UTC"


def _time_string_to_minutes(value: str) -> int:
    hour_text, minute_text = value.split(":", maxsplit=1)
    return int(hour_text) * 60 + int(minute_text)


def _format_task_names(events) -> str:
    names = [event.name.strip() for event in events if event.name.strip()]
    if not names:
        return "your tasks"

    preview = ", ".join(names[:3])
    if len(names) <= 3:
        return preview
    return f"{preview}, and {len(names) - 3} more"


def _send_payload_to_active_subscriptions(payload: dict[str, Any]) -> tuple[int, int]:
    sent = 0
    failed = 0

    with SessionLocal() as db:
        subscriptions_stmt = select(PushSubscriptionModel).where(PushSubscriptionModel.disabled_at.is_(None))
        subscriptions = list(db.scalars(subscriptions_stmt).all())
        logger.info(
            "Push dispatch starting title=%s active_subscriptions=%s",
            payload.get("title"),
            len(subscriptions),
        )

        if not subscriptions:
            logger.info("Notification dispatch skipped because there are no active subscriptions.")
            return (0, 0)

        for subscription in subscriptions:
            try:
                logger.info("Attempting push to %s", _subscription_log_label(subscription))
                _sender.send(subscription=subscription, payload=payload)
                sent += 1
                logger.info("Push sent to subscription_id=%s title=%s", subscription.id, payload.get("title"))
            except Exception:
                failed += 1
                logger.exception("Push failed for subscription_id=%s", subscription.id)

    logger.info("Push dispatch completed sent=%s failed=%s title=%s", sent, failed, payload.get("title"))
    return (sent, failed)


def _build_morning_payload(local_now: datetime, events) -> dict[str, Any]:
    return {
        "title": "Reminder to do your tasks today",
        "body": f"Today's tasks: {_format_task_names(events)}.",
        "url": settings.WEB_PUSH_DEFAULT_URL,
        "icon": settings.WEB_PUSH_DEFAULT_ICON,
        "sentAt": local_now.astimezone(timezone.utc).isoformat(),
    }


def _build_follow_up_payload(local_now: datetime, events) -> dict[str, Any]:
    return {
        "title": "Tasks still pending today",
        "body": f"You still have: {_format_task_names(events)}.",
        "url": settings.WEB_PUSH_DEFAULT_URL,
        "icon": settings.WEB_PUSH_DEFAULT_ICON,
        "sentAt": local_now.astimezone(timezone.utc).isoformat(),
    }


def _already_sent_follow_up_this_window(
    local_now: datetime,
    settings_row: NotificationSettingsModel,
) -> bool:
    if settings_row.last_follow_up_sent_at is None:
        logger.debug("No prior follow-up send recorded for current settings row.")
        return False

    last_sent_local = settings_row.last_follow_up_sent_at.astimezone(local_now.tzinfo)
    already_sent = (
        last_sent_local.date() == local_now.date()
        and last_sent_local.hour == local_now.hour
        and last_sent_local.minute == local_now.minute
    )
    logger.info(
        "Follow-up dedupe check local_now=%s last_sent_local=%s already_sent=%s",
        local_now.isoformat(),
        last_sent_local.isoformat(),
        already_sent,
    )
    return already_sent


def send_scheduled_notifications() -> tuple[int, int]:
    with SessionLocal() as db:
        settings_row = _get_or_create_notification_settings(db)
        local_now = _get_local_now(settings_row.timezone)
        todays_events = list_events_for_day(local_now.date())
        unfinished_events = [event for event in todays_events if event.completed_at is None]
        current_minutes = local_now.hour * 60 + local_now.minute
        morning_minutes = _time_string_to_minutes(settings_row.morning_reminder_time)
        follow_up_start_minutes = _time_string_to_minutes(settings_row.follow_up_start_time)
        follow_up_end_minutes = _time_string_to_minutes(settings_row.follow_up_end_time)
        follow_up_offset = current_minutes - follow_up_start_minutes
        follow_up_modulo = (
            follow_up_offset % settings_row.follow_up_interval_minutes
            if settings_row.follow_up_interval_minutes > 0
            else None
        )

        logger.info(
            (
                "Notification tick timezone=%s local_now=%s current_minutes=%s "
                "morning_time=%s(%s) follow_up_start=%s(%s) follow_up_end=%s(%s) "
                "follow_up_interval=%s total_events=%s unfinished_events=%s"
            ),
            settings_row.timezone,
            local_now.isoformat(),
            current_minutes,
            settings_row.morning_reminder_time,
            morning_minutes,
            settings_row.follow_up_start_time,
            follow_up_start_minutes,
            settings_row.follow_up_end_time,
            follow_up_end_minutes,
            settings_row.follow_up_interval_minutes,
            len(todays_events),
            len(unfinished_events),
        )
        logger.debug(
            "Today's events=%s unfinished_event_ids=%s",
            [f"{event.id}:{event.name}" for event in todays_events],
            [event.id for event in unfinished_events],
        )

        if current_minutes == morning_minutes:
            logger.info("Morning reminder window matched for local_now=%s", local_now.isoformat())
            if settings_row.last_morning_sent_on == local_now.date():
                logger.info("Morning reminder skipped because it was already sent for %s.", local_now.date())
                return (0, 0)
            if not unfinished_events:
                logger.info("Morning reminder skipped because there are no unfinished events today.")
                return (0, 0)

            result = _send_payload_to_active_subscriptions(_build_morning_payload(local_now, unfinished_events))
            if result[0] > 0:
                settings_row.last_morning_sent_on = local_now.date()
                db.commit()
                logger.info("Morning reminder send recorded for date=%s sent=%s failed=%s", local_now.date(), *result)
            return result

        should_send_follow_up = (
            follow_up_start_minutes <= current_minutes <= follow_up_end_minutes
            and settings_row.follow_up_interval_minutes > 0
            and (current_minutes - follow_up_start_minutes) % settings_row.follow_up_interval_minutes == 0
        )
        logger.info(
            (
                "Follow-up decision in_window=%s interval_positive=%s offset_from_start=%s "
                "offset_modulo=%s should_send_follow_up=%s"
            ),
            follow_up_start_minutes <= current_minutes <= follow_up_end_minutes,
            settings_row.follow_up_interval_minutes > 0,
            follow_up_offset,
            follow_up_modulo,
            should_send_follow_up,
        )
        if not should_send_follow_up:
            logger.info("Follow-up skipped because schedule did not match for local time=%s.", local_now.strftime("%H:%M"))
            return (0, 0)

        if _already_sent_follow_up_this_window(local_now, settings_row):
            logger.info("Follow-up reminder already sent for %s %s.", local_now.date(), local_now.strftime("%H:%M"))
            return (0, 0)

        if not unfinished_events:
            logger.info("Follow-up reminder skipped because all events are completed.")
            return (0, 0)

        logger.info(
            "Follow-up dispatch proceeding local_now=%s unfinished_event_ids=%s",
            local_now.isoformat(),
            [event.id for event in unfinished_events],
        )
        result = _send_payload_to_active_subscriptions(_build_follow_up_payload(local_now, unfinished_events))
        if result[0] > 0:
            settings_row.last_follow_up_sent_at = local_now.astimezone(timezone.utc)
            db.commit()
            logger.info(
                "Follow-up send recorded last_follow_up_sent_at=%s sent=%s failed=%s",
                settings_row.last_follow_up_sent_at.isoformat(),
                result[0],
                result[1],
            )
        else:
            logger.info("Follow-up dispatch completed without successful sends sent=%s failed=%s", result[0], result[1])
        return result
