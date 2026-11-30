"""Tests for the ## Questions section: parsing, every kind of mistake, and the real lessons."""
import json

import pytest

import build_concepts as bc
import questions

BODY = """Definition.

## In the news

Stuff.

## Questions

- id: lbo-1
  type: choice
  q: In an LBO, what mainly pays down the acquisition debt?
  options: [The target's own cash flows, New equity from the PE firm, Bank fees, Government grants]
  answer: 0
  why: The debt sits on the target's balance sheet: it is repaid from its cash flows.

- id: lbo-2
  type: recall
  q: Name two ways a PE firm makes a return on an LBO.
  answer: Paying down debt (deleveraging), growing EBITDA,
    selling at a higher multiple.
"""


def parse(body=BODY):
    return questions.parse(body, "lbo")


def problems_for(item):
    """Parse one question item (text after '- ') and return its problems."""
    return parse("Intro.\n\n## Questions\n\n- " + item)[2]


def test_spec_example_parses():
    lesson_body, qs, problems = parse()
    assert problems == []
    assert lesson_body.endswith("Stuff.") and "Questions" not in lesson_body
    assert qs[0] == {
        "id": "lbo-1", "type": "choice", "q": "In an LBO, what mainly pays down the acquisition debt?",
        "options": ["The target's own cash flows", "New equity from the PE firm", "Bank fees", "Government grants"],
        "answer": 0,
        "why": "The debt sits on the target's balance sheet: it is repaid from its cash flows.",
    }
    assert qs[1]["answer"] == "Paying down debt (deleveraging), growing EBITDA, selling at a higher multiple."
    assert "why" not in qs[1]  # optional for recall


def test_lesson_without_questions():
    assert parse("Just a lesson.") == ("Just a lesson.", [], [])


def test_quoted_options_keep_commas():
    assert questions.split_list('["£500", "£2,500", plain, \'it\'s ok\']') == ["£500", "£2,500", "plain", "it's ok"]


GOOD = "id: lbo-9\n  type: choice\n  q: Q?\n  options: [A, B, C]\n  answer: 1\n  why: Because."


@pytest.mark.parametrize("item,expected", [
    (GOOD.replace("  answer: 1\n", ""), "missing 'answer'"),
    (GOOD.replace("answer: 1", "answer: 3"), "out of range: options are numbered 0 to 2"),
    (GOOD.replace("answer: 1", "answer: B"), "answer must be the option number"),
    (GOOD.replace("options: [A, B, C]", "options: A, B, C"), "options must be a [list]"),
    (GOOD.replace("options: [A, B, C]", "options: [A]"), "needs 2 to 6 options"),
    (GOOD.replace("options: [A, B, C]", "options: [A, , C]"), "empty option"),
    (GOOD.replace("options: [A, B, C]", 'options: ["A, B]'), "unclosed quote"),
    (GOOD.replace("  why: Because.", ""), "choice questions need a 'why'"),
    (GOOD.replace("type: choice", "type: essay"), "type must be 'choice' or 'recall'"),
    (GOOD.replace("id: lbo-9", "id: ebitda-1"), "must be 'lbo-' followed by"),
    (GOOD.replace("answer: 1", "anwser: 1"), "unknown key 'anwser'"),
    (GOOD + "\n  q: Again?", "'q' appears twice"),
    (GOOD.replace("  why: Because.", "why: not indented"), "expected an indented 'key: value'"),
    ("id: lbo-9\n  type: recall\n  q: Q?\n  options: [A, B]\n  answer: A", "recall questions don't take options"),
])
def test_mistakes_are_caught_with_a_clear_message(item, expected):
    found = " | ".join(problems_for(item))
    assert expected in found, found
    assert found.startswith("line ") and "(question lbo-9)" in found.replace("ebitda-1", "lbo-9")  # says where


def test_duplicate_ids_are_caught():
    _, qs, problems = parse(BODY + "\n- id: lbo-1\n  type: recall\n  q: Again?\n  answer: Yes\n")
    assert len(qs) == 2 and "duplicate id 'lbo-1'" in " ".join(problems)


def test_text_before_first_item_is_caught():
    text = "Intro.\n\n## Questions\n\nstray text\n"  # heading on line 3, stray text on line 5
    assert "line 5: text before the first '- ' question" in " ".join(questions.parse(text, "lbo", 3)[2])


def test_real_lessons_and_questions_are_all_valid(tmp_path, monkeypatch):
    # Rules, not counts: this keeps passing as you add lessons and questions.
    monkeypatch.setattr(bc, "OUT", tmp_path / "concepts.json")
    assert bc.main() == 0  # every lesson and question builds without a problem
    out = json.loads((tmp_path / "concepts.json").read_text())
    qs = [q for c in out["concepts"].values() for q in c["questions"]]
    assert len(qs) >= 15  # the first five lessons' questions are still there
    assert len({q["id"] for q in qs}) == len(qs)  # ids unique across all lessons
    for lesson in out["concepts"].values():
        assert "Questions" not in lesson["html"]  # answers never appear in the lesson text
        for q in lesson["questions"]:
            assert q["id"].startswith(lesson["id"] + "-")


def test_broken_question_fails_the_build_but_keeps_the_lesson(tmp_path, monkeypatch):
    concepts = tmp_path / "concepts"
    concepts.mkdir()
    for f in bc.CONCEPTS.iterdir():
        (concepts / f.name).write_text(f.read_text(encoding="utf-8"), encoding="utf-8")
    ebitda = concepts / "ebitda.md"
    ebitda.write_text(ebitda.read_text(encoding="utf-8").replace("  answer: 2\n", "  answer: 7\n", 1), encoding="utf-8")
    monkeypatch.setattr(bc, "CONCEPTS", concepts)
    monkeypatch.setattr(bc, "OUT", tmp_path / "concepts.json")

    assert bc.main() == 1  # the Action flags it
    out = json.loads((tmp_path / "concepts.json").read_text())
    assert "ebitda" in out["concepts"]  # lesson still published
    assert [q["id"] for q in out["concepts"]["ebitda"]["questions"]] == ["ebitda-2", "ebitda-3"]
