from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from sqlalchemy import URL, Engine, create_engine, event, inspect
from sqlalchemy.orm import Session

from app.models.ledger import Base

SCHEMA_VERSION = 2


def open_database(path: Path) -> Engine:
    path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(
        URL.create("sqlite", database=str(path)),
        connect_args={"timeout": 5},
        hide_parameters=True,
    )

    @event.listens_for(engine, "connect")
    def configure(connection, _):
        # SQLAlchemy controls transaction start for reads, writes and schema creation.
        connection.isolation_level = None
        connection.execute("PRAGMA foreign_keys = ON")

    @event.listens_for(engine, "begin")
    def begin(connection):
        write = connection.get_execution_options().get("write")
        connection.exec_driver_sql("BEGIN IMMEDIATE" if write else "BEGIN")

    with engine.execution_options(write=True).begin() as connection:
        version = connection.exec_driver_sql("PRAGMA user_version").scalar_one()
        if version == 0:
            if inspect(connection).get_table_names():
                raise RuntimeError(
                    "Refusing to initialize a nonempty unversioned database."
                )
            Base.metadata.create_all(connection)
        elif version == 1:
            connection.exec_driver_sql(
                "ALTER TABLE terminals ADD COLUMN activated_at TEXT"
            )
            connection.exec_driver_sql(
                "ALTER TABLE booking_operations ADD COLUMN requested_right_id TEXT"
            )
        elif version != SCHEMA_VERSION:
            raise RuntimeError(
                f"Unsupported ISLAND schema version {version}. Apply migrations first."
            )
        if version != SCHEMA_VERSION:
            connection.exec_driver_sql(f"PRAGMA user_version = {SCHEMA_VERSION}")
    return engine


@contextmanager
def transaction(engine: Engine, *, write: bool) -> Iterator[Session]:
    with (
        engine.connect().execution_options(write=write) as connection,
        Session(connection, expire_on_commit=False) as session,
        session.begin(),
    ):
        yield session
