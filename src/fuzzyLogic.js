// Temperature membership (0 to 50 °C)
export function getTemperatureMembership(temp) {
  // Low: Trapezoidal/Triangular [0, 0, 15, 25]
  let low = 0;
  if (temp <= 15) low = 1;
  else if (temp > 15 && temp < 25) low = (25 - temp) / (25 - 15);
  else low = 0;

  // Medium: Triangular [15, 25, 35]
  let medium = 0;
  if (temp <= 15 || temp >= 35) medium = 0;
  else if (temp > 15 && temp <= 25) medium = (temp - 15) / (25 - 15);
  else if (temp > 25 && temp < 35) medium = (35 - temp) / (35 - 25);

  // High: Trapezoidal/Triangular [25, 35, 50, 50]
  let high = 0;
  if (temp <= 25) high = 0;
  else if (temp > 25 && temp < 35) high = (temp - 25) / (35 - 25);
  else high = 1;

  return { low, medium, high };
}

// Soil Moisture membership (0 to 100 %)
export function getMoistureMembership(moisture) {
  // Dry: [0, 0, 25, 45]
  let dry = 0;
  if (moisture <= 25) dry = 1;
  else if (moisture > 25 && moisture < 45) dry = (45 - moisture) / (45 - 25);
  else dry = 0;

  // Medium: [25, 50, 75]
  let medium = 0;
  if (moisture <= 25 || moisture >= 75) medium = 0;
  else if (moisture > 25 && moisture <= 50) medium = (moisture - 25) / (50 - 25);
  else if (moisture > 50 && moisture < 75) medium = (75 - moisture) / (75 - 50);

  // Wet: [55, 75, 100, 100]
  let wet = 0;
  if (moisture <= 55) wet = 0;
  else if (moisture > 55 && moisture < 75) wet = (moisture - 55) / (75 - 55);
  else wet = 1;

  return { dry, medium, wet };
}

const DURATION_CENTERS = {
  'No Irrigation': 0,
  'Short': 20,
  'Medium': 40,
  'Long': 60
};

export function calculateFuzzyIrrigation(temp, moisture) {
  const tempFuzzy = getTemperatureMembership(temp);
  const moistureFuzzy = getMoistureMembership(moisture);

  // 9 Rule Definitions
  const rules = [
    { tempKey: 'low', tempLabel: 'Low', moistureKey: 'wet', moistureLabel: 'Wet', result: 'No Irrigation' },
    { tempKey: 'low', tempLabel: 'Low', moistureKey: 'medium', moistureLabel: 'Medium', result: 'Short' },
    { tempKey: 'low', tempLabel: 'Low', moistureKey: 'dry', moistureLabel: 'Dry', result: 'Medium' },
    { tempKey: 'medium', tempLabel: 'Medium', moistureKey: 'wet', moistureLabel: 'Wet', result: 'No Irrigation' },
    { tempKey: 'medium', tempLabel: 'Medium', moistureKey: 'medium', moistureLabel: 'Medium', result: 'Medium' },
    { tempKey: 'medium', tempLabel: 'Medium', moistureKey: 'dry', moistureLabel: 'Dry', result: 'Long' },
    { tempKey: 'high', tempLabel: 'High', moistureKey: 'wet', moistureLabel: 'Wet', result: 'Short' },
    { tempKey: 'high', tempLabel: 'High', moistureKey: 'medium', moistureLabel: 'Medium', result: 'Medium' },
    { tempKey: 'high', tempLabel: 'High', moistureKey: 'dry', moistureLabel: 'Dry', result: 'Long' },
  ];

  let totalNumerator = 0;
  let totalDenominator = 0;

  let activeRule = null;
  let maxWeight = -1;

  rules.forEach((rule) => {
    const tempDeg = tempFuzzy[rule.tempKey];
    const moistureDeg = moistureFuzzy[rule.moistureKey];
    
    // Fuzzy AND operation (Minimum)
    const weight = Math.min(tempDeg, moistureDeg);
    const center = DURATION_CENTERS[rule.result];

    totalNumerator += weight * center;
    totalDenominator += weight;

    if (weight > maxWeight) {
      maxWeight = weight;
      activeRule = rule;
    }
  });

  // Centroid Defuzzification
  let durationMinutes = 0;
  if (totalDenominator > 0) {
    durationMinutes = Math.round(totalNumerator / totalDenominator);
  }

  // Determine category label based on calculated duration
  let category = 'No Irrigation';
  if (durationMinutes > 45) {
    category = 'Long Irrigation';
  } else if (durationMinutes > 25) {
    category = 'Medium Irrigation';
  } else if (durationMinutes > 5) {
    category = 'Short Irrigation';
  } else {
    category = 'No Irrigation';
  }

  const activeRuleText = activeRule && maxWeight > 0
    ? `${activeRule.tempLabel} Temperature + ${activeRule.moistureLabel} Soil → ${activeRule.result} Irrigation`
    : 'No strongly active rule';

  const explanationText = activeRule && maxWeight > 0
    ? `${activeRule.tempLabel} temperature and ${activeRule.moistureLabel.toLowerCase()} soil → ${activeRule.result} irrigation recommended.`
    : 'Normal conditions → Minimum or no irrigation needed.';

  return {
    tempFuzzy,
    moistureFuzzy,
    durationMinutes,
    category,
    activeRuleText,
    explanationText
  };
}
