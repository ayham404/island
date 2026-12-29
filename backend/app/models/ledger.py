from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class DatasetGeneration(Base):
    __tablename__ = "dataset_generations"
    __table_args__ = (
        UniqueConstraint("dataset_id", "generation"),
        CheckConstraint("generation > 0"),
        Index(
            "one_current_generation",
            "dataset_id",
            unique=True,
            sqlite_where=text("active = 1"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    dataset_id: Mapped[str]
    generation: Mapped[int]
    is_demo: Mapped[bool]
    active: Mapped[bool]
    created_at: Mapped[str]


class BusinessEvent(Base):
    __tablename__ = "business_events"
    __table_args__ = (
        CheckConstraint("capacity BETWEEN 0 AND 100000"),
        CheckConstraint("booking_value_minor BETWEEN 0 AND 90071992547"),
        UniqueConstraint("id", "capacity"),
    )

    id: Mapped[str] = mapped_column(primary_key=True)
    generation_id: Mapped[int] = mapped_column(
        ForeignKey("dataset_generations.id"), unique=True
    )
    capacity: Mapped[int]
    booking_value_minor: Mapped[int]


class Branch(Base):
    __tablename__ = "branches"

    business_id: Mapped[str] = mapped_column(
        ForeignKey("business_events.id"), primary_key=True
    )
    branch_id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]


class Terminal(Base):
    __tablename__ = "terminals"
    __table_args__ = (
        ForeignKeyConstraint(
            ["business_id", "branch_id"], ["branches.business_id", "branches.branch_id"]
        ),
        UniqueConstraint("business_id", "terminal_id"),
        UniqueConstraint("business_id", "provisioning_id"),
        CheckConstraint("last_sequence >= 0"),
        CheckConstraint("(provisioned_at IS NULL) = (credential_digest IS NULL)"),
    )

    provisioning_id: Mapped[str] = mapped_column(primary_key=True)
    business_id: Mapped[str]
    branch_id: Mapped[str]
    terminal_id: Mapped[str]
    registered_at: Mapped[str]
    provisioned_at: Mapped[str | None]
    activated_at: Mapped[str | None]
    credential_digest: Mapped[str | None] = mapped_column(unique=True)
    recovery_requested_at: Mapped[str | None]
    last_sequence: Mapped[int] = mapped_column(default=0)


class Allocation(Base):
    __tablename__ = "allocations"
    __table_args__ = (
        ForeignKeyConstraint(
            ["business_id", "provisioning_id"],
            ["terminals.business_id", "terminals.provisioning_id"],
        ),
        UniqueConstraint("business_id", "grant_id", "provisioning_id"),
        Index("allocations_owner", "provisioning_id"),
    )

    grant_id: Mapped[str] = mapped_column(primary_key=True)
    business_id: Mapped[str]
    provisioning_id: Mapped[str]
    idempotency_key: Mapped[str | None] = mapped_column(unique=True)
    issued_at: Mapped[str]


class ResourceRight(Base):
    __tablename__ = "resource_rights"
    __table_args__ = (
        ForeignKeyConstraint(
            ["business_id", "capacity"],
            ["business_events.id", "business_events.capacity"],
        ),
        ForeignKeyConstraint(
            ["business_id", "grant_id", "provisioning_id"],
            [
                "allocations.business_id",
                "allocations.grant_id",
                "allocations.provisioning_id",
            ],
        ),
        CheckConstraint("ordinal BETWEEN 1 AND capacity"),
        CheckConstraint("(grant_id IS NULL) = (provisioning_id IS NULL)"),
        UniqueConstraint("business_id", "ordinal"),
        UniqueConstraint("business_id", "right_id", "provisioning_id"),
        Index("rights_by_grant", "grant_id"),
        Index("rights_by_owner", "provisioning_id"),
    )

    business_id: Mapped[str] = mapped_column(primary_key=True)
    right_id: Mapped[str] = mapped_column(primary_key=True)
    capacity: Mapped[int]
    ordinal: Mapped[int]
    grant_id: Mapped[str | None]
    provisioning_id: Mapped[str | None]


class BookingOperation(Base):
    __tablename__ = "booking_operations"
    __table_args__ = (
        ForeignKeyConstraint(
            ["business_id", "provisioning_id"],
            ["terminals.business_id", "terminals.provisioning_id"],
        ),
        ForeignKeyConstraint(
            ["business_id", "right_id", "provisioning_id"],
            [
                "resource_rights.business_id",
                "resource_rights.right_id",
                "resource_rights.provisioning_id",
            ],
        ),
        UniqueConstraint("business_id", "right_id"),
        UniqueConstraint("provisioning_id", "sequence"),
        CheckConstraint("sequence > 0 AND payload_version = 1"),
        CheckConstraint(
            "(outcome = 'confirmed' AND right_id IS NOT NULL) OR "
            "(outcome = 'waitlisted' AND right_id IS NULL)"
        ),
        Index("operations_by_incident", "provisioning_id", "incident_id", "sequence"),
        Index("operations_by_receipt", "business_id", "received_at"),
    )

    event_id: Mapped[str] = mapped_column(primary_key=True)
    business_id: Mapped[str]
    provisioning_id: Mapped[str]
    sequence: Mapped[int]
    outcome: Mapped[str] = mapped_column()
    right_id: Mapped[str | None]
    requested_right_id: Mapped[str | None]
    incident_id: Mapped[str | None]
    occurred_at: Mapped[str]
    received_at: Mapped[str]
    payload_version: Mapped[int]

    __mapper_args__ = {"polymorphic_on": outcome, "polymorphic_abstract": True}


class ConfirmedBooking(BookingOperation):
    __mapper_args__ = {"polymorphic_identity": "confirmed"}


class WaitlistedRequest(BookingOperation):
    __mapper_args__ = {"polymorphic_identity": "waitlisted"}


class SyncBatch(Base):
    __tablename__ = "sync_batches"

    id: Mapped[int] = mapped_column(primary_key=True)
    provisioning_id: Mapped[str] = mapped_column(
        ForeignKey("terminals.provisioning_id"), index=True
    )
    received_at: Mapped[str]


class SyncReceipt(Base):
    __tablename__ = "sync_receipts"
    __table_args__ = (
        CheckConstraint("position >= 0"),
        CheckConstraint("status IN ('accepted', 'duplicate', 'rejected', 'retryable')"),
        CheckConstraint("(status IN ('rejected', 'retryable')) = (reason IS NOT NULL)"),
        Index("receipts_by_event", "event_id", "batch_id"),
    )

    batch_id: Mapped[int] = mapped_column(
        ForeignKey("sync_batches.id"), primary_key=True
    )
    position: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[str | None]
    fingerprint: Mapped[str]
    status: Mapped[str]
    reason: Mapped[str | None]


class OperationalEvent(Base):
    __tablename__ = "operational_events"
    __table_args__ = (Index("audit_by_business", "business_id", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    business_id: Mapped[str] = mapped_column(ForeignKey("business_events.id"))
    provisioning_id: Mapped[str | None] = mapped_column(
        ForeignKey("terminals.provisioning_id")
    )
    kind: Mapped[str]
    reference: Mapped[str | None]
    recorded_at: Mapped[str]


class Connectivity(Base):
    __tablename__ = "connectivity"
    __table_args__ = (
        CheckConstraint("kind IN ('heartbeat', 'sync')"),
        CheckConstraint("(kind = 'heartbeat') = (pending IS NOT NULL)"),
        CheckConstraint("pending >= 0"),
        Index("contacts_by_terminal", "provisioning_id", "id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    provisioning_id: Mapped[str] = mapped_column(
        ForeignKey("terminals.provisioning_id")
    )
    kind: Mapped[str]
    received_at: Mapped[str]
    pending: Mapped[int | None]


class Incident(Base):
    __tablename__ = "incidents"
    __table_args__ = (
        CheckConstraint("recovered_at IS NULL OR recovered_at >= started_at"),
    )

    provisioning_id: Mapped[str] = mapped_column(
        ForeignKey("terminals.provisioning_id"), primary_key=True
    )
    incident_id: Mapped[str] = mapped_column(primary_key=True)
    started_at: Mapped[str]
    recovered_at: Mapped[str | None]
    received_at: Mapped[str]
