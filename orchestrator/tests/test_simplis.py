"""LISREL SIMPLIS syntax <-> ModelSpec (ADR-058)."""

from __future__ import annotations

import pytest

from sematrix.errors import ModelError
from sematrix.model.simplis import looks_like_simplis, parse_simplis, to_simplis
from sematrix.model.syntax import to_lavaan_syntax

# The team's LISREL 8.80 input as LISREL echoed it (see expected/literature/lisrel_semmm.json).
TEAM = """
 Raw Data from file 'sem.psf'
 Sample Size = 600
 Latent Variables  RC SK NB RD NS KP
 Relationships

 RD1-RD4 = RD

 RC1-RC4 = RC

 SK1-SK4 = SK

 NB1-NB4 = NB

 RC = RD

 SK = RD RC

 NB = RC SK

 Path Diagram
 End of Problem
"""


def test_reads_the_team_file() -> None:
    spec = parse_simplis(TEAM)
    assert [(c.id, c.indicators) for c in spec.constructs] == [
        ("RD", ("RD1", "RD2", "RD3", "RD4")),
        ("RC", ("RC1", "RC2", "RC3", "RC4")),
        ("SK", ("SK1", "SK2", "SK3", "SK4")),
        ("NB", ("NB1", "NB2", "NB3", "NB4")),
    ]  # NS and KP are declared but have no indicators: left out, as LISREL does
    assert [(p.source, p.target) for p in spec.paths] == [
        ("RD", "RC"),
        ("RD", "SK"),
        ("RC", "SK"),
        ("RC", "NB"),
        ("SK", "NB"),
    ]
    assert looks_like_simplis(TEAM)
    assert not looks_like_simplis(to_lavaan_syntax(spec))


def test_paths_section_covariances_and_column_ranges() -> None:
    text = """Model kepuasan
    Observed Variables: q1 q2 q3 r1 r2 r3
    Latent Variables: Q R
    Relationships:
    q1-q3 = Q
    r1 r2 r3 = R
    Paths
    Q -> R
    Let the errors of q1 and q2 correlate
    """
    spec = parse_simplis(text, columns=["q1", "q2", "q3", "r1", "r2", "r3"])
    assert spec.constructs[0].indicators == ("q1", "q2", "q3")
    assert [(p.source, p.target) for p in spec.paths] == [("Q", "R")]
    assert [(c.a, c.b) for c in spec.covariances] == [("q1", "q2")]
    # A range follows the column order, as LISREL reads it, not the numbers.
    odd = parse_simplis("Latent Variables F\nx3-y1 = F", columns=["x3", "z", "y1"])
    assert odd.constructs[0].indicators == ("x3", "z", "y1")


def test_without_latent_line_the_data_decide() -> None:
    spec = parse_simplis(
        "a1-a3 = A\nb1-b3 = B\nB = A", columns=[f"{p}{i}" for p in "ab" for i in (1, 2, 3)]
    )
    assert [c.id for c in spec.constructs] == ["A", "B"]
    with pytest.raises(ModelError):
        parse_simplis("a1-a3 = A")  # no data and no Latent Variables line


def test_higher_order() -> None:
    spec = parse_simplis("Latent Variables A B H\na1-a3 = A\nb1-b3 = B\nA B = H")
    higher = next(c for c in spec.constructs if c.id == "H")
    assert higher.higher_order is not None and higher.higher_order.children == ("A", "B")
    assert spec.paths == ()


@pytest.mark.parametrize(
    "text",
    [
        "Latent Variables F G\nx1-x3 = F\nx1 = G\ny1-y3 = G",  # x1 on two factors
        "Latent Variables F\nx1 = 1*F\nx2 x3 = F",  # fixed value
        "Latent Variables F G\nx1-x3 = F\ny1-y3 = G\nG = F x1",  # observed cause
        "Latent Variables F\nx3-x1 = F",  # backwards range
        "Latent Variables F\nx1-x3 = F\nwhat is this",
    ],
)
def test_refuses_what_a_drawing_cannot_hold(text: str) -> None:
    with pytest.raises(ModelError):
        parse_simplis(text)


def test_round_trip() -> None:
    spec = parse_simplis(TEAM)
    written = to_simplis(spec)
    assert "RD1 RD2 RD3 RD4 = RD" in written and "SK = RD RC" in written
    again = parse_simplis(written)
    assert again.constructs == spec.constructs
    assert set(again.paths) == set(spec.paths)
