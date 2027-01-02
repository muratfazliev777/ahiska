package com.aura.tv;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;

/** Current weather in Kant, from the free Open-Meteo service. */
final class Weather {
    private static final String URL = "https://api.open-meteo.com/v1/forecast"
            + "?latitude=42.89&longitude=74.85&current=temperature_2m,weather_code";

    private Weather() {}

    static String now() throws IOException, JSONException {
        return describe(new JSONObject(Net.text(URL, 20_000, 10_000)).getJSONObject("current"));
    }

    static String describe(JSONObject current) throws JSONException {
        long t = Math.round(current.getDouble("temperature_2m"));
        return (t > 0 ? "+" : t < 0 ? "\u2212" : "") + Math.abs(t) + "°  " + words(current.getInt("weather_code"));
    }

    private static String words(int code) {
        if (code == 0) return "Ясно";
        if (code <= 2) return "Малооблачно";
        if (code == 3) return "Облачно";
        if (code <= 48) return "Туман";
        if (code <= 57) return "Морось";
        if (code <= 67) return "Дождь";
        if (code <= 77) return "Снег";
        if (code <= 82) return "Ливень";
        if (code <= 86) return "Снегопад";
        return "Гроза";
    }
}
