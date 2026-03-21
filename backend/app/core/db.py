from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    pass


engine = create_engine(settings.DATABASE_URL, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


def _sqlite_requires_push_subscription_rebuild(connection) -> bool:
    inspector = inspect(connection)
    columns = {column["name"]: column for column in inspector.get_columns("push_subscriptions")}
    required_nullable_columns = ("endpoint", "p256dh", "auth")
    return any(
        column_name in columns and not columns[column_name].get("nullable", True)
        for column_name in required_nullable_columns
    )


def _rebuild_push_subscriptions_table(connection) -> None:
    connection.execute(
        text(
            """
            CREATE TABLE push_subscriptions__new (
                id INTEGER NOT NULL PRIMARY KEY,
                channel VARCHAR(32) NOT NULL DEFAULT 'web_push',
                client_id VARCHAR(255) NOT NULL,
                endpoint VARCHAR(2000),
                p256dh VARCHAR(512),
                auth VARCHAR(255),
                device_token VARCHAR(4096),
                device_platform VARCHAR(255),
                user_agent VARCHAR(1024),
                created_at DATETIME NOT NULL,
                disabled_at DATETIME
            )
            """
        )
    )
    connection.execute(
        text(
            """
            INSERT INTO push_subscriptions__new (
                id,
                channel,
                client_id,
                endpoint,
                p256dh,
                auth,
                device_token,
                device_platform,
                user_agent,
                created_at,
                disabled_at
            )
            SELECT
                id,
                COALESCE(channel, 'web_push'),
                client_id,
                endpoint,
                p256dh,
                auth,
                device_token,
                device_platform,
                user_agent,
                created_at,
                disabled_at
            FROM push_subscriptions
            """
        )
    )
    connection.execute(text("DROP TABLE push_subscriptions"))
    connection.execute(text("ALTER TABLE push_subscriptions__new RENAME TO push_subscriptions"))
    connection.execute(
        text("CREATE UNIQUE INDEX uq_push_subscription_endpoint ON push_subscriptions (endpoint)")
    )
    connection.execute(text("CREATE INDEX ix_push_subscriptions_channel ON push_subscriptions (channel)"))
    connection.execute(text("CREATE INDEX ix_push_subscriptions_client_id ON push_subscriptions (client_id)"))
    connection.execute(text("CREATE INDEX ix_push_subscriptions_id ON push_subscriptions (id)"))


def initialize_database() -> None:
    Base.metadata.create_all(bind=engine)

    with engine.begin() as connection:
        inspector = inspect(connection)
        if "events" in inspector.get_table_names():
            existing_columns = {column["name"] for column in inspector.get_columns("events")}
            if "completed_at" not in existing_columns:
                connection.execute(text("ALTER TABLE events ADD COLUMN completed_at DATETIME"))

        if "notification_settings" in inspector.get_table_names():
            existing_columns = {column["name"] for column in inspector.get_columns("notification_settings")}
            if "timezone" not in existing_columns:
                connection.execute(text("ALTER TABLE notification_settings ADD COLUMN timezone VARCHAR"))
            if "morning_reminder_time" not in existing_columns:
                connection.execute(text("ALTER TABLE notification_settings ADD COLUMN morning_reminder_time VARCHAR"))
            if "follow_up_start_time" not in existing_columns:
                connection.execute(text("ALTER TABLE notification_settings ADD COLUMN follow_up_start_time VARCHAR"))
            if "follow_up_end_time" not in existing_columns:
                connection.execute(text("ALTER TABLE notification_settings ADD COLUMN follow_up_end_time VARCHAR"))
            if "follow_up_interval_minutes" not in existing_columns:
                connection.execute(text("ALTER TABLE notification_settings ADD COLUMN follow_up_interval_minutes INTEGER"))

            connection.execute(
                text(
                    """
                    UPDATE notification_settings
                    SET morning_reminder_time = COALESCE(morning_reminder_time, printf('%02d:00', morning_reminder_hour)),
                        follow_up_start_time = COALESCE(follow_up_start_time, printf('%02d:00', follow_up_start_hour)),
                        follow_up_end_time = COALESCE(follow_up_end_time, printf('%02d:00', follow_up_end_hour)),
                        follow_up_interval_minutes = COALESCE(follow_up_interval_minutes, follow_up_interval_hours * 60)
                    """
                )
            )

        if "push_subscriptions" in inspector.get_table_names():
            existing_columns = {column["name"] for column in inspector.get_columns("push_subscriptions")}
            if "channel" not in existing_columns:
                connection.execute(text("ALTER TABLE push_subscriptions ADD COLUMN channel VARCHAR DEFAULT 'web_push'"))
            if "device_token" not in existing_columns:
                connection.execute(text("ALTER TABLE push_subscriptions ADD COLUMN device_token VARCHAR"))
            if "device_platform" not in existing_columns:
                connection.execute(text("ALTER TABLE push_subscriptions ADD COLUMN device_platform VARCHAR"))

            connection.execute(
                text(
                    """
                    UPDATE push_subscriptions
                    SET channel = COALESCE(channel, 'web_push')
                    """
                )
            )

            if engine.dialect.name == "sqlite" and _sqlite_requires_push_subscription_rebuild(connection):
                _rebuild_push_subscriptions_table(connection)
