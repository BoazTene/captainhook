from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    pass


engine = create_engine(settings.DATABASE_URL, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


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
