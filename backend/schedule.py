
import datetime

from crops import get_profile, get_stage, get_soil, taw_mm
from fuzzy_logic import calculate_fuzzy_irrigation, plain_reasons


def _clamp(x, lo=0.0, hi=100.0):
    return max(lo, min(hi, x))


def _level(result):
    if result["category"] == "No Irrigation":
        return "none"
    share = result["sharePercent"]
    if share < 35:
        return "light"
    if share < 65:
        return "moderate"
    return "heavy"


def _steps(level, depth, minutes, litres, windy):
    if level == "none":
        return ["No watering is needed today.",
                "Check by hand: dig a little into the root zone. If it feels dry there, water lightly."]
    steps = ["Water in the early morning, when the least water is lost to the air."]
    if minutes:
        steps.append(f"Run the pump or drip line for {minutes} minutes.")
    steps.append(f"This puts on about {depth:g} mm of water" +
                 (f", which is about {litres:,} litres for your plot." if litres else
                  " (1 mm is 1 litre on every square metre)."))
    if windy:
        steps.append("It is windy, so use drip or a low spray so the water does not blow away.")
    steps.append("Afterwards, dig down into the root zone. The soil should feel damp, not muddy.")
    return steps


def build_schedule(crop, start_moisture, days, stage="development", soil="Clay",
                   area_m2=None, flow_lpm=None):
    """days: list of {date, temp (mean C), humidity (%), wind (m/s at 2 m), et0 (mm)}.
    start_moisture is today's available soil water in % (0 = wilting point, 100 = field capacity)."""
    profile = get_profile(crop)
    _, kc = get_stage(crop, stage)
    taw = taw_mm(crop, soil)
    moisture = _clamp(float(start_moisture))
    area = float(area_m2) if area_m2 else 0.0
    flow = float(flow_lpm) if flow_lpm else 0.0
    plan = []

    for i, d in enumerate(days):
        temp = float(d["temp"])
        humidity = float(d.get("humidity", 45))
        wind = float(d.get("wind", 2))
        et0 = float(d.get("et0") or 0)

        before = moisture
        result = calculate_fuzzy_irrigation(temp, moisture, crop, humidity, wind, stage, et0)
        reasons = plain_reasons(result, temp)
        level = _level(result)
        depth = result["depthMm"] if level != "none" else 0.0
        etc = result["etcMm"]
        litres = int(round(depth * area)) if area and depth else 0
        minutes = int(round(litres / flow)) if litres and flow else 0

        if level == "none":
            status, headline = "Not needed", "No watering today"
        elif minutes:
            status, headline = "Water", f"Water for {minutes} minutes ({depth:g} mm)"
        else:
            status, headline = "Water", f"Apply {depth:g} mm of water"

        why = (f"{reasons['weather']}. The soil holds about {round(before)} % of its available water "
               f"and the crop will use about {etc:g} mm today.")

        moisture = _clamp(moisture + (depth - etc) / taw * 100)

        day = datetime.date.fromisoformat(d["date"])
        plan.append({
            "date": d["date"],
            "weekday": day.strftime("%A"),
            "weekdayShort": day.strftime("%a"),
            "dateLabel": f"{day.day} {day.strftime('%b')}",
            "dayTag": "Today" if i == 0 else "Tomorrow" if i == 1 else "",
            "level": level,
            "status": status,
            "headline": headline,
            "why": why,
            "steps": _steps(level, depth, minutes, litres, reasons["windy"]),
            "depthMm": depth,
            "etcMm": etc,
            "sharePercent": result["sharePercent"],
            "minutes": minutes,
            "litres": litres,
            "category": result["category"],
            "temp": round(temp, 1),
            "humidity": round(humidity),
            "wind": round(wind, 1),
            "soilStart": round(before),
            "soilEnd": round(moisture),
        })

    watering = [p for p in plan if p["depthMm"] > 0]
    busiest = max(plan, key=lambda p: p["depthMm"]) if plan else None
    return {
        "crop": crop,
        "cropTip": profile.get("tip", ""),
        "days": plan,
        "totalDepthMm": round(sum(p["depthMm"] for p in plan), 1),
        "totalMinutes": sum(p["minutes"] for p in plan),
        "totalLitres": sum(p["litres"] for p in plan),
        "wateringDays": len(watering),
        "busiestDepth": busiest["depthMm"] if busiest else 0,
        "stage": stage,
        "basis": {
            "soil": soil, "kc": kc, "zrM": profile["zr"], "p": profile["p"],
            "tawMm": round(taw, 1),
            "fc": get_soil(soil)["fc"], "wp": get_soil(soil)["wp"],
        },
    }