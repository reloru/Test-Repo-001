import type { AssistantTool } from "./index";

// Open-Meteo is free and requires no API key, which keeps the demo tool
// self-contained. Swap the fetch calls for a paid provider if needed.
const WEATHER_CODES: Record<number, string> = {
  0: "clear sky",
  1: "mainly clear",
  2: "partly cloudy",
  3: "overcast",
  45: "fog",
  48: "depositing rime fog",
  51: "light drizzle",
  53: "moderate drizzle",
  55: "dense drizzle",
  61: "slight rain",
  63: "moderate rain",
  65: "heavy rain",
  71: "slight snow",
  73: "moderate snow",
  75: "heavy snow",
  80: "rain showers",
  81: "moderate rain showers",
  82: "violent rain showers",
  95: "thunderstorm",
  96: "thunderstorm with slight hail",
  99: "thunderstorm with heavy hail",
};

export const weatherTool: AssistantTool = {
  definition: {
    name: "get_weather",
    description:
      "Get the current weather for a city. Call this whenever the user asks " +
      "about weather, temperature, rain, or outdoor conditions.",
    input_schema: {
      type: "object",
      properties: {
        city: {
          type: "string",
          description: 'City name, e.g. "Houston" or "Paris, France".',
        },
      },
      required: ["city"],
    },
  },
  async execute(input) {
    const city = String(input.city ?? "").trim();
    if (!city) return "Error: no city provided.";

    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`,
    );
    if (!geoRes.ok) return `Weather lookup failed (geocoding ${geoRes.status}).`;
    const geo = (await geoRes.json()) as {
      results?: { name: string; country?: string; latitude: number; longitude: number }[];
    };
    const place = geo.results?.[0];
    if (!place) return `Could not find a city named "${city}".`;

    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
        `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m` +
        `&temperature_unit=fahrenheit&wind_speed_unit=mph`,
    );
    if (!wxRes.ok) return `Weather lookup failed (forecast ${wxRes.status}).`;
    const wx = (await wxRes.json()) as {
      current: {
        temperature_2m: number;
        apparent_temperature: number;
        relative_humidity_2m: number;
        weather_code: number;
        wind_speed_10m: number;
      };
    };

    const c = wx.current;
    const conditions = WEATHER_CODES[c.weather_code] ?? "unknown conditions";
    return (
      `Weather in ${place.name}${place.country ? ", " + place.country : ""}: ` +
      `${conditions}, ${Math.round(c.temperature_2m)}°F ` +
      `(feels like ${Math.round(c.apparent_temperature)}°F), ` +
      `humidity ${c.relative_humidity_2m}%, wind ${Math.round(c.wind_speed_10m)} mph.`
    );
  },
};
