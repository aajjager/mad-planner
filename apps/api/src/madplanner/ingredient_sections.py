"""Ingredient section extraction for imports and existing recipes."""

import re
import unicodedata
from collections import Counter
from html import unescape

SECTION_LIMIT = 120
_SECTION_NAMES = {
    "bund", "bunden", "tærtebund", "kagebund", "mørdej", "dej", "fyld", "creme", "glasur",
    "marinade", "sauce", "sovs", "dressing", "topping", "crumble", "pynt", "tilbehør",
    "til servering", "servering", "til pynt", "til pensling", "til stegning", "brød",
    "base", "crust", "pastry", "dough", "filling", "icing", "frosting", "sauce", "dressing",
    "garnish", "topping", "to serve", "for serving", "for garnish", "batter",
    "bodem", "deeg", "vulling", "glazuur", "saus", "garnering", "voor serveren",
}


_BARE_SECTION_NAMES = {
    "bund", "bunden", "tærtebund", "kagebund", "mørdej", "dej", "fyld", "crumble", "topping",
    "base", "crust", "pastry", "dough", "filling", "batter", "bodem", "deeg", "vulling",
}


def section_name(value: str) -> str | None:
    cleaned = " ".join(value.strip().strip(":").split())
    return cleaned if cleaned and len(cleaned) <= SECTION_LIMIT and cleaned.casefold() not in {"ingredients", "ingredienser", "ingrediënten"} else None


def heading_rows(lines: list[str]) -> dict[int, str]:
    """Recognize explicit headings and conservative legacy headings, not arbitrary ingredients."""
    candidates: dict[int, tuple[str, bool]] = {}
    for index, line in enumerate(lines):
        value = line.strip()
        if value.startswith("## "):
            name = section_name(value[3:])
            if name:
                candidates[index] = (name, True)
            continue
        name = section_name(value)
        if name and name.casefold() in _SECTION_NAMES:
            explicit = value.endswith(":") or name.casefold().startswith(("til ", "for ", "to ", "voor "))
            if explicit or name.casefold() in _BARE_SECTION_NAMES:
                candidates[index] = (name, explicit)
    # A single unmarked word such as 'sauce' may be an actual ingredient.
    has_multiple_names = len({name.casefold() for name, _ in candidates.values()}) > 1
    return {
        index: name for index, (name, explicit) in candidates.items()
        if (explicit or has_multiple_names) and index + 1 < len(lines) and index + 1 not in candidates
    }


def split_ingredient_headings(lines: list[str]) -> tuple[list[str], list[str | None]]:
    headings = heading_rows(lines)
    ingredients: list[str] = []
    sections: list[str | None] = []
    section = None
    for index, line in enumerate(lines):
        if index in headings:
            section = headings[index]
        else:
            ingredients.append(line)
            sections.append(section)
    return ingredients, sections


def ingredient_key(value: str) -> Counter[str]:
    """Compare ingredient content across formatting and amount/name order differences."""
    value = re.sub(r"<[^>]*>", " ", unescape(value))
    return Counter(re.findall(r"[^\W_]+", unicodedata.normalize("NFKC", value).casefold()))


def matching_sections(
    saved: list[str], original: list[str], sections: list[str | None],
) -> list[str | None] | None:
    if not any(sections) or len(saved) != len(original) or len(original) != len(sections):
        return None
    if any(ingredient_key(left) != ingredient_key(right) for left, right in zip(saved, original)):
        return None
    return sections
