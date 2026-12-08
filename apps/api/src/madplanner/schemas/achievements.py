from typing import Literal

from pydantic import BaseModel

ActivityKind = Literal["added", "imported", "cooked"]


class ActivityTotals(BaseModel):
    added: int = 0
    imported: int = 0
    cooked: int = 0

    @property
    def score(self) -> int:
        return self.added + self.imported + self.cooked


class AchievementProgress(BaseModel):
    kind: ActivityKind
    criterion: str
    count: int
    rank: int
    next_target: int | None


class MemberStanding(ActivityTotals):
    id: int
    name: str


class FamilyStanding(ActivityTotals):
    id: int
    name: str
    members: list[MemberStanding]


class AchievementsResponse(BaseModel):
    progress: list[AchievementProgress]
    families: list[FamilyStanding]


class CookingStatus(BaseModel):
    cooked: bool
