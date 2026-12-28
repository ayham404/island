from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.alias_generators import to_camel

from app.core.time import utc_string

Identifier = Annotated[str, Field(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$")]
Positive = Annotated[int, Field(strict=True, gt=0, le=9007199254740991)]
Count = Annotated[int, Field(strict=True, ge=0, le=9007199254740991)]
Timestamp = Annotated[
    str, Field(pattern=r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?(Z|\+00:00)$")
]


class Payload(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel, serialize_by_alias=True, extra="forbid"
    )


class Scope(Payload):
    business_event_id: Identifier
    allocation_generation: Positive


class Identity(Payload):
    dataset_id: Identifier
    branch_id: Identifier
    terminal_id: Identifier
    provisioning_id: Identifier


class BranchInput(Payload):
    id: Identifier
    name: Annotated[str, Field(min_length=1, max_length=100, pattern=r"\S")]


class CreateBusiness(Payload):
    capacity: Annotated[Count, Field(le=100000)]
    booking_value_minor: Annotated[Count, Field(le=90071992547)] = 0
    branches: Annotated[list[BranchInput], Field(min_length=1, max_length=100)]

    @field_validator("branches")
    @classmethod
    def unique_branches(cls, branches):
        if len({branch.id for branch in branches}) != len(branches):
            raise ValueError("Branch IDs must be unique.")
        return branches


class Registration(Scope):
    terminal_id: Identifier
    branch_id: Identifier


class GrantRequest(Scope):
    count: Annotated[Positive, Field(le=100000)]


class RecoveryRequest(Scope):
    reason: Literal["local_state_lost"]


class DemoReset(Payload):
    confirm: Literal["RESET_DEMO"]
    expected_generation: Positive
    authorized_terminal: Literal["A", "B"] | None = None


class Activation(Scope):
    identity: Identity


class BookingEvent(Scope):
    event_id: Identifier
    sequence: Positive
    occurred_at: Timestamp
    incident_id: Identifier | None
    outcome: Literal["confirmed", "waitlisted"]
    right_id: Identifier | None
    requested_right_id: Identifier | None = None
    payload_version: Annotated[int, Field(strict=True, ge=1, le=1)]

    @field_validator("occurred_at")
    @classmethod
    def validate_timestamp(cls, value):
        return utc_string(datetime.fromisoformat(value))


class Batch(Payload):
    identity: Identity
    events: Annotated[list[Any], Field(min_length=1, max_length=100)]


class Heartbeat(Payload):
    pending: Count


class IncidentTiming(Payload):
    started_at: Timestamp
    recovered_at: Timestamp | None

    @field_validator("started_at", "recovered_at")
    @classmethod
    def validate_timestamp(cls, value):
        return utc_string(datetime.fromisoformat(value)) if value is not None else None
