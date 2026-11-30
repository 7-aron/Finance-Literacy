"""Read and check the "## Questions" section at the bottom of a lesson file.

Format (each question is a "- " item; keys are indented under it):

    ## Questions

    - id: lbo-1
      type: choice
      q: In an LBO, what mainly pays down the acquisition debt?
      options: [The target's own cash flows, New equity from the PE firm, Bank fees]
      answer: 0
      why: The debt sits on the target's balance sheet and is repaid from its cash flows.

    - id: lbo-2
      type: recall
      q: Name two ways a PE firm makes a return on an LBO.
      answer: Paying down debt, growing EBITDA, selling at a higher multiple.

Rules: ids are "<lesson id>-<something>" and never change once used (your quiz
progress is stored against them); "choice" needs 2-6 options, a 0-based answer
index and a why; "recall" needs a text answer (why optional). An option that
contains a comma goes in quotes: ["£500", "£2,500"]. A value can continue on
following lines indented deeper than its key.
"""
import re

HEADING = "## Questions"
KEYS = {"id", "type", "q", "options", "answer", "why"}
KEY_LINE = re.compile(r"^\s+([a-z]+):\s?(.*)$")


def split_list(raw):
    """'[a, "b, c", d]' -> ['a', 'b, c', 'd']. Raises ValueError if not a [list]."""
    raw = raw.strip()
    if not (raw.startswith("[") and raw.endswith("]")):
        raise ValueError("must be a [list]")
    items, current, quote = [], "", None
    inner = raw[1:-1]
    for i, ch in enumerate(inner):
        if quote:
            # A quote only closes before a comma or the end, so "it's" inside 'it's ok' is fine.
            if ch == quote and inner[i + 1:].lstrip()[:1] in ("", ","):
                quote = None
            else:
                current += ch
        elif ch in "\"'" and not current.strip():
            quote = ch
        elif ch == ",":
            items.append(current.strip())
            current = ""
        else:
            current += ch
    if quote:
        raise ValueError("has an unclosed quote")
    if current.strip() or items:
        items.append(current.strip())
    return items


def split_section(body):
    """Return (lesson body without questions, questions text or '')."""
    match = re.search(rf"^{re.escape(HEADING)}[ \t]*$", body, re.MULTILINE)  # not \s: keep line count
    if not match:
        return body, ""
    return body[:match.start()].rstrip(), body[match.end():]


def raw_items(text, heading_line=1):
    """Split the section into [(file line, {key: raw value}, {key: file line})], one per '- ' item.

    heading_line is the file line of "## Questions", so messages give real line numbers.
    """
    items, problems, current, last_key = [], [], None, None
    for offset, line in enumerate(text.splitlines()):
        n = heading_line + offset  # text starts on the heading line itself
        if not line.strip():
            continue
        if line.startswith("- "):
            current, lines, last_key = {}, {}, None
            items.append((n, current, lines))
            line = "  " + line[2:]
        if current is None:
            problems.append(f"line {n}: text before the first '- ' question: {line.strip()!r}")
            continue
        match = KEY_LINE.match(line)
        where = f"line {n} (question {current.get('id') or 'without an id'})"
        if match and match.group(1) in KEYS and not (last_key and line.startswith("    ")):
            key, value = match.groups()
            if key in current:
                problems.append(f"{where}: '{key}' appears twice in one question")
            current[key], lines[key], last_key = value.strip(), n, key
        elif last_key and line.startswith("    "):
            current[last_key] += " " + line.strip()  # continuation of the previous value
        elif match:
            problems.append(f"{where}: unknown key '{match.group(1)}' (allowed: {', '.join(sorted(KEYS))})")
        else:
            problems.append(f"{where}: expected an indented 'key: value', got {line.strip()!r}")
    return items, problems


def check_question(raw, lesson_id):
    """Return (question dict or None, [(key the problem is about, message)])."""
    problems = [(None, f"missing '{k}'") for k in ("id", "type", "q", "answer") if not raw.get(k)]
    if problems:
        return None, problems
    qid, kind = raw["id"], raw["type"]
    question = {"id": qid, "type": kind, "q": raw["q"]}
    if not re.fullmatch(rf"{re.escape(lesson_id)}-[a-z0-9-]+", qid):
        problems.append(("id", f"id '{qid}' must be '{lesson_id}-' followed by letters, numbers or hyphens"))
    if kind == "choice":
        try:
            options = split_list(raw.get("options", ""))
        except ValueError as exc:
            options = []
            problems.append(("options", f"options {exc}"))
        if options and not 2 <= len(options) <= 6:
            problems.append(("options", f"needs 2 to 6 options, has {len(options)}"))
        if any(not o for o in options):
            problems.append(("options", "has an empty option (stray comma?)"))
        if not raw["answer"].isdigit():
            problems.append(("answer", f"answer must be the option number counting from 0, got '{raw['answer']}'"))
        elif options and int(raw["answer"]) >= len(options):
            problems.append(("answer", f"answer {raw['answer']} is out of range: options are numbered 0 to {len(options) - 1}"))
        if not raw.get("why"):
            problems.append((None, "choice questions need a 'why'"))
        question.update(options=options, answer=int(raw["answer"]) if raw["answer"].isdigit() else None)
    elif kind == "recall":
        if "options" in raw:
            problems.append(("options", "recall questions don't take options"))
        question["answer"] = raw["answer"]
    else:
        problems.append(("type", f"type must be 'choice' or 'recall', got '{kind}'"))
    if raw.get("why"):
        question["why"] = raw["why"]
    return (None if problems else question), problems


def parse(body, lesson_id, heading_line=1):
    """Return (lesson body without questions, [questions], [problems])."""
    lesson_body, text = split_section(body)
    items, problems = raw_items(text, heading_line)
    questions, seen = [], set()
    for n, raw, lines in items:
        question, item_problems = check_question(raw, lesson_id)
        name = f"question {raw.get('id') or 'without an id'}"
        # Point at the line with the problem key; missing keys point at the question's start.
        problems += [f"line {lines.get(key, n)} ({name}): {message}" for key, message in item_problems]
        if question:
            if question["id"] in seen:
                problems.append(f"line {lines['id']} ({name}): duplicate id '{question['id']}'")
                continue
            seen.add(question["id"])
            questions.append(question)
    return lesson_body, questions, problems
