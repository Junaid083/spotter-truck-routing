from trips.services.ranking import RouteScore, explain, rank
from trips.services.risk import Risk


def score(rid, severe=0.0, high=0.0, avg=0.0, minutes=600, no_travel=0.0):
    return RouteScore(
        rid,
        {Risk.SEVERE: severe, Risk.HIGH: high, Risk.NO_TRAVEL: no_travel},
        avg,
        minutes * 60,
    )


def ids(scores):
    return [s.route_id for s in rank(scores)]


def test_fewest_severe_miles_wins_even_if_slower():
    assert ids([score("A", severe=10, minutes=500), score("B", severe=0, minutes=700)]) == ["B", "A"]


def test_high_miles_break_a_severe_tie():
    assert ids([score("A", severe=5, high=30), score("B", severe=5, high=10)]) == ["B", "A"]


def test_average_risk_breaks_a_high_tie():
    assert ids([score("A", high=10, avg=0.8), score("B", high=10, avg=0.4)]) == ["B", "A"]


def test_travel_time_is_the_last_tie_breaker():
    assert ids([score("A", minutes=610), score("B", minutes=600), score("C", minutes=605)]) == ["B", "C", "A"]


def test_any_no_travel_ranks_below_all_routes_without_it():
    routes = [score("A", no_travel=1, severe=0), score("B", severe=200, high=300, avg=3)]
    assert ids(routes) == ["B", "A"]


def test_floating_noise_does_not_decide():
    # 0.03 miles of difference rounds away (both are 10.0), so travel time decides.
    assert ids([score("A", severe=10.01, minutes=600), score("B", severe=10.04, minutes=590)]) == ["B", "A"]


def test_exact_tie_keeps_router_order():
    assert ids([score("A"), score("B")]) == ["A", "B"]


def test_explain_names_the_deciding_criterion():
    ranked = rank([score("A", severe=10), score("B", severe=0, high=20), score("C", severe=0, high=5)])
    assert [s.route_id for s in ranked] == ["C", "B", "A"]
    reasons = explain(ranked)
    assert (reasons[0].other_id, reasons[0].criterion) == ("B", "high_miles")
    assert (reasons[0].winner_value, reasons[0].other_value) == (5, 20)
    assert (reasons[1].other_id, reasons[1].criterion) == ("A", "severe_miles")


def test_explain_returns_none_for_identical_routes():
    assert explain(rank([score("A"), score("B")])) == [None]
