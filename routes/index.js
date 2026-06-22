const express = require("express");
const axios = require("axios");

const router = express.Router();

const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

const RAIN_CODES = new Set([
  51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99,
]);

const WEATHER_DESCRIPTIONS = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Foggy",
  48: "Depositing rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  56: "Light freezing drizzle",
  57: "Dense freezing drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Heavy freezing rain",
  71: "Slight snow",
  73: "Moderate snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Slight rain showers",
  81: "Moderate rain showers",
  82: "Violent rain showers",
  85: "Slight snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with slight hail",
  99: "Thunderstorm with heavy hail",
};

function getWeatherDescription(code) {
  return WEATHER_DESCRIPTIONS[code] || "Unknown conditions";
}

function willRain(code, precipitationMm, precipitationChance) {
  return (
    RAIN_CODES.has(code) ||
    precipitationMm > 0.1 ||
    precipitationChance >= 40
  );
}

router.get("/", (req, res) => {
  res.render("index", {
    title: "Skynet",
    location: "",
    error: null,
  });
});

router.post("/weather", async (req, res) => {
  const location = (req.body.location || "").trim();

  if (!location) {
    return res.render("index", {
      title: "Skynet",
      location: "",
      error: "Please enter a city or location.",
    });
  }

  try {
    const geoResponse = await axios.get(GEOCODING_URL, {
      params: {
        name: location,
        count: 1,
        language: "en",
        format: "json",
      },
      timeout: 10000,
    });

    const results = geoResponse.data?.results;

    if (!results || results.length === 0) {
      return res.render("index", {
        title: "Skynet",
        location,
        error: `We couldn't find "${location}". Try a different spelling or add a country (e.g. "Paris, France").`,
      });
    }

    const place = results[0];
    const { latitude, longitude, name, country, admin1 } = place;
    const displayName = [name, admin1, country].filter(Boolean).join(", ");

    const forecastResponse = await axios.get(FORECAST_URL, {
      params: {
        latitude,
        longitude,
        current: "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m",
        daily:
          "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max",
        timezone: "auto",
        forecast_days: 2,
      },
      timeout: 10000,
    });

    const data = forecastResponse.data;
    const tomorrowIndex = 1;

    const tomorrow = {
      date: data.daily.time[tomorrowIndex],
      weatherCode: data.daily.weather_code[tomorrowIndex],
      description: getWeatherDescription(
        data.daily.weather_code[tomorrowIndex]
      ),
      tempMax: data.daily.temperature_2m_max[tomorrowIndex],
      tempMin: data.daily.temperature_2m_min[tomorrowIndex],
      precipitation: data.daily.precipitation_sum[tomorrowIndex],
      rainChance: data.daily.precipitation_probability_max[tomorrowIndex],
      willRain: willRain(
        data.daily.weather_code[tomorrowIndex],
        data.daily.precipitation_sum[tomorrowIndex],
        data.daily.precipitation_probability_max[tomorrowIndex]
      ),
    };

    res.render("result", {
      title: `Skynet — ${displayName}`,
      location: displayName,
      searchedLocation: location,
      current: {
        temperature: data.current.temperature_2m,
        humidity: data.current.relative_humidity_2m,
        windSpeed: data.current.wind_speed_10m,
        description: getWeatherDescription(data.current.weather_code),
        weatherCode: data.current.weather_code,
      },
      tomorrow,
      units: {
        temperature: data.current_units.temperature_2m,
        wind: data.current_units.wind_speed_10m,
        precipitation: data.daily_units.precipitation_sum,
      },
    });
  } catch (err) {
    console.error("Weather API error:", err.message);

    const message =
      err.code === "ECONNABORTED"
        ? "The request timed out. Please try again."
        : "Something went wrong while fetching the weather. Please try again.";

    return res.render("index", {
      title: "Skynet",
      location,
      error: message,
    });
  }
});

module.exports = router;
