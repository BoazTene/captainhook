from datetime import datetime, timezone

from sqlalchemy import DateTime, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.schemas.notification import PushChannel


class PushSubscriptionModel(Base):
    __tablename__ = "push_subscriptions"
    __table_args__ = (UniqueConstraint("endpoint", name="uq_push_subscription_endpoint"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    channel: Mapped[str] = mapped_column(String(32), nullable=False, default=PushChannel.WEB_PUSH.value, index=True)
    client_id: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    endpoint: Mapped[str | None] = mapped_column(String(2000), nullable=True)
    p256dh: Mapped[str | None] = mapped_column(String(512), nullable=True)
    auth: Mapped[str | None] = mapped_column(String(255), nullable=True)
    device_token: Mapped[str | None] = mapped_column(String(4096), nullable=True)
    device_platform: Mapped[str | None] = mapped_column(String(255), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(1024), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    disabled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
