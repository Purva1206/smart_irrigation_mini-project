CAP_ZR = 0.81   # metres: deepest Open-Meteo soil layer (27 to 81 cm)


def _mid(lo, hi):
    return round((lo + hi) / 2, 4)


# FAO-56 Table 19 ranges: (FC low, FC high, WP low, WP high)
_TABLE19 = {
    "Sand": (0.07, 0.17, 0.02, 0.07),
    "Loamy sand": (0.11, 0.19, 0.03, 0.10),
    "Sandy loam": (0.18, 0.28, 0.06, 0.16),
    "Loam": (0.20, 0.30, 0.07, 0.17),
    "Silt loam": (0.22, 0.36, 0.09, 0.21),
    "Silt": (0.28, 0.36, 0.12, 0.22),
    "Silty clay loam": (0.30, 0.37, 0.17, 0.24),
    "Silty clay": (0.30, 0.42, 0.17, 0.29),
    "Clay": (0.32, 0.40, 0.20, 0.24),
}
SOILS = {
    name: {"fc": _mid(a, b), "wp": _mid(c, d), "fcRange": [a, b], "wpRange": [c, dd]}
    for name, (a, b, c, d) in ((n, (v[0], v[1], v[2], v[3])) for n, v in _TABLE19.items())
    for dd in (d,)
}
DEFAULT_SOIL = "Clay"


def get_soil(name):
    return SOILS.get(name or DEFAULT_SOIL, SOILS[DEFAULT_SOIL])


def _zr(lo, hi):
    return round(min(_mid(lo, hi), CAP_ZR), 3)


PROFILES = {
    "Cotton": {
        "temp": (20, 30, 38),
        "p": 0.65,
        "zr": _zr(1.0, 1.7),
        "kc": {"ini": 0.35, "mid": 1.175, "end": 0.60},
        "note": "Kharif crop. Tolerates dry spells; waters when about 65 % of the available soil water is used.",
        "tip": "Cotton copes with short dry spells but does not like standing water. Let the top soil dry a little between waterings.",
    },
    "Soybean": {
        "temp": (18, 26.5, 35),
        "p": 0.50,
        "zr": _zr(0.6, 1.3),
        "kc": {"ini": 0.40, "mid": 1.15, "end": 0.50},
        "note": "Kharif crop. Waters when about half of the available soil water is used.",
        "tip": "Soybean should not dry out, especially at flowering and when pods are filling. Keep the soil evenly moist.",
    },
    "Onion": {
        "temp": (15, 17.5, 20),
        "p": 0.30,
        "zr": _zr(0.3, 0.6),
        "kc": {"ini": 0.70, "mid": 1.05, "end": 0.75},
        "note": "Rabi crop. Shallow roots; waters when only 30 % of the available soil water is used.",
        "tip": "Onion roots are shallow, so give light, frequent watering and avoid soaking the bed. Stop watering a week or two before harvest.",
    },
}


def _avg(key):
    return sum(PROFILES[c][key] for c in PROFILES) / len(PROFILES)


PROFILES["General"] = {
    "temp": tuple(round(sum(PROFILES[c]["temp"][i] for c in ("Cotton", "Soybean", "Onion")) / 3, 1) for i in range(3)),
    "p": round(_avg("p"), 3),
    "zr": round(_avg("zr"), 3),
    "kc": {k: round(sum(PROFILES[c]["kc"][k] for c in ("Cotton", "Soybean", "Onion")) / 3, 3) for k in ("ini", "mid", "end")},
    "note": "Average of cotton, soybean and onion (not a real crop).",
    "tip": "Water slowly so it soaks in rather than running off.",
}
DEFAULT_CROP = "General"


def get_profile(crop):
    return PROFILES.get(crop or DEFAULT_CROP, PROFILES[DEFAULT_CROP])


# ---------------------------------------------------------------------------
# Crop coefficients, FAO-56 Table 12 (single Kc, non-stressed, well-managed crops)
# https://www.fao.org/4/X0490e/x0490e0b.htm
#   Cotton  Kc ini 0.35 | mid 1.15-1.20 | end 0.70-0.50   (middle of range: 1.175, 0.60)
#   Soybean Kc ini 0.40 | mid 1.15      | end 0.50
#   Onion (dry) Kc ini 0.70 | mid 1.05  | end 0.75
# Crop development: Kc rises from Kc ini to Kc mid; the middle of that stage is their average.
# The crop's water use that day is  ETc = Kc x ET0  (FAO-56 Eq. 56); ET0 comes from Open-Meteo.
# ---------------------------------------------------------------------------
STAGES = {
    "initial": "Just planted / early growth",
    "development": "Growing (leaves and stems)",
    "mid": "Flowering / peak growth",
    "late": "Ripening / near harvest",
}
DEFAULT_STAGE = "development"


def stage_kc(crop, stage):
    kc = get_profile(crop)["kc"]
    if stage == "initial":
        return kc["ini"]
    if stage == "mid":
        return kc["mid"]
    if stage == "late":
        return kc["end"]
    return (kc["ini"] + kc["mid"]) / 2


def get_stage(crop, stage):
    """(title, Kc) for a crop at a growth stage."""
    stage = stage if stage in STAGES else DEFAULT_STAGE
    return STAGES[stage], round(stage_kc(crop, stage), 3)


def taw_mm(crop, soil):
    """Total available water in the root zone, FAO-56 Eq. 82: 1000 (FC - WP) Zr."""
    s = get_soil(soil)
    return 1000 * (s["fc"] - s["wp"]) * get_profile(crop)["zr"]