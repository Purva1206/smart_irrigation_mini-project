from crops import DEFAULT_CROP, DEFAULT_STAGE, get_profile, get_stage, taw_mm


def trap(x, a, b, c, d):
    if x < a or x > d:
        return 0.0
    if b <= x <= c:
        return 1.0
    if x < b:
        return (x - a) / (b - a)
    return (d - x) / (d - c)


def ramp_down(x, a, b):
    return 1.0 if x <= a else 0.0 if x >= b else (b - x) / (b - a)


def ramp_up(x, a, b):
    return 0.0 if x <= a else 1.0 if x >= b else (x - a) / (b - a)


def triangle(x, a, b, c):
    return 0.0 if x <= a or x >= c else (x - a) / (b - a) if x <= b else (c - x) / (c - b)

HUMIDITY = (20, 45, 80)

WIND = (1, 2, 6)


def _three(x, bounds, names):
    a, b, c = bounds
    return {
        names[0]: ramp_down(x, a, b),
        names[1]: triangle(x, a, b, c),
        names[2]: ramp_up(x, b, c),
    }


def get_temperature_membership(temp, crop=DEFAULT_CROP):
    return _three(temp, get_profile(crop)["temp"], ("low", "medium", "high"))


def moisture_bounds(crop=DEFAULT_CROP):
    p = get_profile(crop)["p"]
    return (0, round((1 - p) * 100, 1), 100)


def get_moisture_membership(moisture, crop=DEFAULT_CROP):
    return _three(moisture, moisture_bounds(crop), ("dry", "medium", "wet"))


def get_humidity_membership(h):
    return _three(h, HUMIDITY, ("low", "medium", "high"))


def get_wind_membership(w):
    return _three(w, WIND, ("low", "medium", "high"))



VAR_NAMES = {
    "temp": "Temperature", "humidity": "Humidity", "wind": "Wind",
    "moisture": "Soil", "demand": "Evaporation demand",
}


def is_(var, label):
    return ("is", var, label)


def and_(*nodes):
    return ("and",) + nodes


def or_(*nodes):
    return ("or",) + nodes


def evaluate(node, F):
    kind = node[0]
    if kind == "is":
        return F[node[1]][node[2]]
    values = [evaluate(n, F) for n in node[1:]]
    return min(values) if kind == "and" else max(values)


def describe(node):
    kind = node[0]
    if kind == "is":
        return f"{VAR_NAMES[node[1]]} is {node[2].title()}"
    joined = f" {kind.upper()} ".join(describe(n) for n in node[1:])
    return f"({joined})" if kind == "or" else joined


DEMAND_SETS = {
    "low": lambda x: ramp_down(x, 25, 50),
    "medium": lambda x: triangle(x, 25, 50, 75),
    "high": lambda x: ramp_up(x, 50, 75),
}

STAGE1_RULES = [
    (and_(is_("temp", "high"), is_("humidity", "low")), "high"),
    (and_(is_("temp", "high"), is_("humidity", "medium")), "high"),
    (and_(is_("temp", "high"), is_("humidity", "high")), "medium"),
    (and_(is_("temp", "medium"), is_("humidity", "low")), "medium"),
    (and_(is_("temp", "medium"), is_("humidity", "medium")), "medium"),
    (and_(is_("temp", "medium"), is_("humidity", "high")), "low"),
    (is_("temp", "low"), "low"),
    (and_(is_("wind", "high"), or_(is_("temp", "medium"), is_("temp", "high"))), "high"),
    (and_(is_("wind", "low"), is_("humidity", "high")), "low"),
]


OUT_SETS = {   
    "none": (0.0, 0.0, 0.1, 0.25),
    "short": (0.1, 0.3, 0.3, 0.5),
    "medium": (0.3, 0.55, 0.55, 0.8),
    "long": (0.55, 0.9, 1.0, 1.0),
}
OUT_TITLES = {"none": "No Irrigation", "short": "Short", "medium": "Medium", "long": "Long"}
NONE_CUTOFF = 0.12  


def _base(moisture, demand, out):
    return (and_(is_("moisture", moisture), is_("demand", demand)), out)


STAGE2_RULES = [
    _base("dry", "low", "medium"),
    _base("dry", "medium", "long"),
    _base("dry", "high", "long"),
    _base("medium", "low", "short"),
    _base("medium", "medium", "medium"),
    _base("medium", "high", "medium"),
    _base("wet", "low", "none"),
    _base("wet", "medium", "none"),
    _base("wet", "high", "short"),
]

def _centroid(universe, strengths, shape_of):
    num = den = 0.0
    for x in universe:
        mu = 0.0
        for label, s in strengths.items():
            if s > 0:
                mu = max(mu, min(s, shape_of(label, x)))
        num += x * mu
        den += mu
    return (num / den) if den > 0 else None


def _fire(rules, F):
    strengths = {}
    fired = []
    for cond, out in rules:
        s = evaluate(cond, F)
        strengths[out] = max(strengths.get(out, 0.0), s)
        if s > 0:
            fired.append({"text": f"IF {describe(cond)} THEN {out.title()}", "strength": round(s, 3), "output": out})
    return strengths, fired


def _label_of(memberships):
    return max(memberships, key=memberships.get)


def memberships_for(temp, moisture, humidity, wind, crop=DEFAULT_CROP):
    return {
        "temp": get_temperature_membership(temp, crop),
        "humidity": get_humidity_membership(humidity),
        "wind": get_wind_membership(wind),
        "moisture": get_moisture_membership(moisture, crop),
    }


def calculate_fuzzy_irrigation(temp, moisture, crop=DEFAULT_CROP, humidity=45, wind=2,
                               stage=DEFAULT_STAGE, et0=None):
    """moisture is % of plant-available water (0 = wilting point, 100 = field capacity)."""
    stage_title, kc = get_stage(crop, stage)
    F = memberships_for(temp, moisture, humidity, wind, crop)

    # ---- stage 1: evaporation demand
    s1, fired1 = _fire(STAGE1_RULES, F)
    demand = _centroid(range(0, 101), s1, lambda lab, x: DEMAND_SETS[lab](x))
    if demand is None:
        demand = 50.0
    F["demand"] = {k: f(demand) for k, f in DEMAND_SETS.items()}

    s2, fired2 = _fire(STAGE2_RULES, F)
    raw = _centroid(range(0, 101), s2, lambda lab, x: trap(x / 100.0, *OUT_SETS[lab]))
    raw = 0.0 if raw is None else raw
    if raw < NONE_CUTOFF * 100:
        raw = 0.0
    share = round(raw, 1)

    if share < 10:
        category = "No Irrigation"
    elif share < 35:
        category = "Short Irrigation"
    elif share < 65:
        category = "Medium Irrigation"
    else:
        category = "Long Irrigation"

    etc_mm = round(kc * et0, 2) if et0 is not None else None
    depth_mm = round(share / 100.0 * etc_mm, 2) if etc_mm is not None else None

    for r in fired1:
        r["stage"] = 1
    for r in fired2:
        r["stage"] = 2
    fired = sorted(fired1 + fired2, key=lambda r: (r["stage"], -r["strength"]))

    return {
        "crop": crop or DEFAULT_CROP,
        "stage": stage or DEFAULT_STAGE,
        "stageTitle": stage_title,
        "stageKc": kc,
        "memberships": F,
        "demandIndex": round(demand, 1),
        "demandLabel": _label_of(F["demand"]),
        "sharePercent": share,
        "etcMm": etc_mm,
        "depthMm": depth_mm,
        "category": category,
        "firedRules": fired,
    }


def temp_word(temp):
    if temp < 18:
        return "cool"
    if temp < 28:
        return "mild"
    if temp < 34:
        return "warm"
    return "hot"


def plain_reasons(result, temp):
    """Short plain-language phrases describing the day (used by the schedule)."""
    F = result["memberships"]
    hum = {"low": "dry air", "medium": "average humidity", "high": "humid air"}[_label_of(F["humidity"])]
    wind = {"low": "calm wind", "medium": "a light breeze", "high": "strong wind"}[_label_of(F["wind"])]
    soil = {"dry": "dry", "medium": "moderately moist", "wet": "well watered"}[_label_of(F["moisture"])]
    return {
        "weather": f"{temp_word(temp).capitalize()} ({temp:.0f}°C) with {hum} and {wind}",
        "soil": soil,
        "windy": F["wind"]["high"] > 0.5,
        "demand": result["demandLabel"],
    }