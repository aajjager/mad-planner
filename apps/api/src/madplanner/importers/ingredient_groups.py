"""Read website ingredient headings from structured data and recipe markup."""

from typing import Any

from selectolax.parser import HTMLParser, Node

from madplanner.ingredient_sections import matching_sections, section_name, split_ingredient_headings

IngredientGroups = tuple[list[str], list[str | None]]


def structured_ingredients(value: Any, section: str | None = None) -> IngredientGroups:
    if isinstance(value, str):
        lines = [line.strip() for line in value.splitlines() if line.strip()]
        return lines, [section] * len(lines)
    if isinstance(value, dict):
        for field in ("itemListElement", "recipeIngredient", "ingredients"):
            if isinstance(value.get(field), (str, list, dict)):
                name = value.get("name")
                return structured_ingredients(value[field], (section_name(name) or section) if isinstance(name, str) else section)
        text = value.get("text") or value.get("name")
        return structured_ingredients(text, section) if isinstance(text, str) else ([], [])
    if not isinstance(value, list):
        return [], []

    rows: list[str] = []
    labels: list[str | None] = []
    for item in value:
        texts, names = structured_ingredients(item, section)
        rows.extend(texts)
        labels.extend(names)
    if not any(labels):
        return split_ingredient_headings(rows)
    return rows, labels


def _node_text(node: Node) -> str:
    return " ".join((node.attributes.get("content") or node.text(separator=" ")).split())


def _html_groups(document: HTMLParser):
    # Dedicated group wrappers used by Arla and WP Recipe Maker.
    for container_selector, row_selector in (
        (".c-recipe__ingredients-group", "tr"),
        (".wprm-recipe-ingredient-group", ".wprm-recipe-ingredient"),
        (".ingredient-group, .recipe-ingredient-group, .recipe-ingredients-group, .ingredient-section", "li, tr, .recipe-ingredient"),
    ):
        rows: list[str] = []
        sections: list[str | None] = []
        for container in document.css(container_selector):
            title = container.css_first("h2, h3, h4, h5, h6, .wprm-recipe-group-name, .ingredient-group-name, .ingredient-section-title")
            name = section_name(_node_text(title)) if title else None
            for row in container.css(row_selector):
                if text := _node_text(row):
                    rows.append(text)
                    sections.append(name)
        if rows and any(sections):
            yield rows, sections

    # Mummum's headings are list items, while other sites use headings above lists.
    for selector in (".components-list", ".tasty-recipes-ingredients", ".recipe-ingredients", ".ingredients", "[itemprop='recipeIngredients']"):
        for container in document.css(selector):
            for row_selector in ("[itemprop='recipeIngredient']", "li", ".recipe-ingredient", "tr"):
                ingredients = container.css(row_selector)
                if not ingredients:
                    continue
                ingredient_ids = {node.mem_id for node in ingredients}
                rows = []
                sections = []
                section = None
                for node in container.traverse():
                    if node.tag in ("h2", "h3", "h4", "h5", "h6", "legend"):
                        # Ignore headings nested inside an actual ingredient row.
                        parent = node.parent
                        while parent is not None and parent.mem_id != container.mem_id and parent.mem_id not in ingredient_ids:
                            parent = parent.parent
                        if parent is None or parent.mem_id in ingredient_ids:
                            continue
                        section = section_name(_node_text(node))
                    elif node.mem_id in ingredient_ids:
                        heading = node.css_first("h2, h3, h4, h5, h6")
                        if heading and _node_text(node) == _node_text(heading):
                            section = section_name(_node_text(heading))
                        elif text := _node_text(node):
                            rows.append(text)
                            sections.append(section)
                if rows and any(sections):
                    yield rows, sections
                break


def html_ingredient_sections(document: HTMLParser, existing: list[str]) -> IngredientGroups | None:
    for rows, labels in _html_groups(document):
        if not existing:
            return rows, labels
        if matched := matching_sections(existing, rows, labels):
            return existing, matched
    return None
