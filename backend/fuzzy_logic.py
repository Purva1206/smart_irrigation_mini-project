def get_temperature_membership(temp):
    # Low: [0, 0, 15, 25]
    if temp <= 15:
        low = 1
    elif temp < 25:
        low = (25 - temp) / (25 - 15)
    else:
        low = 0

    # Medium: triangular [15, 25, 35]
    if temp <= 15 or temp >= 35:
        medium = 0
    elif temp <= 25:
        medium = (temp - 15) / (25 - 15)
    else:
        medium = (35 - temp) / (35 - 25)

    # High: [25, 35, 50, 50]
    if temp <= 25:
        high = 0
    elif temp < 35:
        high = (temp - 25) / (35 - 25)
    else:
        high = 1

    return {"low": low, "medium": medium, "high": high}


def get_moisture_membership(moisture):
    # Dry: [0, 0, 25, 45]
    if moisture <= 25:
        dry = 1
    elif moisture < 45:
        dry = (45 - moisture) / (45 - 25)
    else:
        dry = 0

    # Medium: triangular [25, 50, 75]
    if moisture <= 25 or moisture >= 75:
        medium = 0
    elif moisture <= 50:
        medium = (moisture - 25) / (50 - 25)
    else:
        medium = (75 - moisture) / (75 - 50)

    # Wet: [55, 75, 100, 100]
    if moisture <= 55:
        wet = 0
    elif moisture < 75:
        wet = (moisture - 55) / (75 - 55)
    else:
        wet = 1

    return {"dry": dry, "medium": medium, "wet": wet}

DURATION_CENTERS = {
    "No Irrigation": 0,
    "Short": 20,
    "Medium": 40,
    "Long": 60,
}

# (tempKey, tempLabel, moistureKey, moistureLabel, result)
RULES = [
    ("low", "Low", "wet", "Wet", "No Irrigation"),
    ("low", "Low", "medium", "Medium", "Short"),
    ("low", "Low", "dry", "Dry", "Medium"),
    ("medium", "Medium", "wet", "Wet", "No Irrigation"),
    ("medium", "Medium", "medium", "Medium", "Medium"),
    ("medium", "Medium", "dry", "Dry", "Long"),
    ("high", "High", "wet", "Wet", "Short"),
    ("high", "High", "medium", "Medium", "Medium"),
    ("high", "High", "dry", "Dry", "Long"),
]


def _js_round(x):
    import math
    return int(math.floor(x + 0.5))


def calculate_fuzzy_irrigation(temp, moisture):
    temp_fuzzy = get_temperature_membership(temp)
    moisture_fuzzy = get_moisture_membership(moisture)

    numerator = 0.0
    denominator = 0.0
    active_rule = None
    max_weight = -1

    for temp_key, temp_label, moist_key, moist_label, result in RULES:
        weight = min(temp_fuzzy[temp_key], moisture_fuzzy[moist_key])  # fuzzy AND
        numerator += weight * DURATION_CENTERS[result]
        denominator += weight
        if weight > max_weight:
            max_weight = weight
            active_rule = (temp_label, moist_label, result)

    duration = _js_round(numerator / denominator) if denominator > 0 else 0

    if duration > 45:
        category = "Long Irrigation"
    elif duration > 25:
        category = "Medium Irrigation"
    elif duration > 5:
        category = "Short Irrigation"
    else:
        category = "No Irrigation"

    if active_rule and max_weight > 0:
        t, m, r = active_rule
        active_rule_text = f"{t} Temperature + {m} Soil → {r} Irrigation"
        explanation_text = f"{t} temperature and {m.lower()} soil → {r} irrigation recommended."
    else:
        active_rule_text = "No strongly active rule"
        explanation_text = "Normal conditions → Minimum or no irrigation needed."

    return {
        "tempFuzzy": temp_fuzzy,
        "moistureFuzzy": moisture_fuzzy,
        "durationMinutes": duration,
        "category": category,
        "activeRuleText": active_rule_text,
        "explanationText": explanation_text,
    }
