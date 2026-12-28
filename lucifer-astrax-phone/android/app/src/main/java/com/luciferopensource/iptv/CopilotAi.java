package com.luciferopensource.iptv;

import android.content.Context;
import android.content.SharedPreferences;

import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.ChannelMeta;
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.Prefs;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Strictly optional bring-your-own AI brain for the phone Copilot:
 * local Ollama (free, on your PC) or an OpenAI-compatible endpoint with the
 * user's own key. Core Copilot never needs this; nothing here runs unless the
 * user explicitly selects Ollama or BYO key in Copilot settings.
 */
final class CopilotAi {
    private static final String PREFS = "lucifer_copilot";
    static final class Config {
        String mode = "local";
        String ollamaUrl = "http://127.0.0.1:11434";
        String ollamaModel = "llama3.2:1b";
        String apiUrl = "https://api.openai.com/v1/chat/completions";
        String apiKey = "";
        String apiModel = "gpt-4o-mini";
    }
    private CopilotAi() { }

    static Config load(Context c) {
        SharedPreferences sp = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        Config cfg = new Config();
        cfg.mode = sp.getString("mode", "local");
        if (!cfg.mode.equals("local") && !cfg.mode.equals("ollama") && !cfg.mode.equals("openai")) cfg.mode = "local";
        cfg.ollamaUrl = sp.getString("ollamaUrl", cfg.ollamaUrl);
        cfg.ollamaModel = sp.getString("ollamaModel", cfg.ollamaModel);
        cfg.apiUrl = sp.getString("apiUrl", cfg.apiUrl);
        cfg.apiKey = sp.getString("apiKey", cfg.apiKey);
        cfg.apiModel = sp.getString("apiModel", cfg.apiModel);
        return cfg;
    }

    static void save(Context c, Config cfg) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("mode", cfg.mode)
                .putString("ollamaUrl", cfg.ollamaUrl)
                .putString("ollamaModel", cfg.ollamaModel)
                .putString("apiUrl", cfg.apiUrl)
                .putString("apiKey", cfg.apiKey)
                .putString("apiModel", cfg.apiModel)
                .apply();
    }

    private static String contextText(List<Channel> all, Prefs prefs) {
        StringBuilder sb = new StringBuilder();
        Channel cur = CopilotEngine.currentOrRecent(all, prefs);
        if (cur != null) {
            EpgRepository.Program n = EpgRepository.freeNow(cur), nx = EpgRepository.freeNext(cur);
            sb.append("Current/recent channel: ").append(cur.name);
            if (n != null) sb.append(" | now: ").append(n.title);
            if (nx != null) sb.append(" | next: ").append(nx.title).append(" at ").append(EpgRepository.fmtTime(nx.start));
            sb.append("\n");
        }
        sb.append("Channels (name | id): ");
        int count = 0;
        for (Channel c : all) {
            if (ChannelMeta.isVod(c) || prefs.isHidden(c.id) || count >= 220) continue;
            if (count++ > 0) sb.append("; ");
            sb.append(c.name).append(" | ").append(c.id);
        }
        sb.append("\nNow playing (sample): ");
        count = 0;
        for (Channel c : all) {
            if (count >= 60 || ChannelMeta.isVod(c)) continue;
            EpgRepository.Program n = EpgRepository.freeNow(c);
            if (n == null) continue;
            if (count++ > 0) sb.append("; ");
            sb.append(c.name).append(": ").append(n.title).append(" (").append(EpgRepository.fmtTime(n.start)).append("-").append(EpgRepository.fmtTime(n.end)).append(")");
        }
        return sb.toString();
    }

    static CopilotEngine.Result ask(Context ctx, List<Channel> all, Prefs prefs, String text) {
        Config cfg = load(ctx);
        if (cfg.mode.equals("local")) return null;
        if (cfg.mode.equals("openai") && cfg.apiKey.trim().isEmpty()) {
            return new CopilotEngine.Result("Optional AI ke liye pehle Settings (⚙) me apni API key ya local Ollama choose karo. Free on-device Copilot bina key ke bhi kaam karta hai.", "", null, null, null, false);
        }
        String sys = "You are Lucifer Copilot inside a free IPTV app. Answer briefly in Hinglish (Latin script), max 2 short sentences. " +
                "If the user wants to watch a channel, return action \"play\" and the exact channel name from the list. " +
                "If they ask what is on TV/now/next, return action \"guide\". Otherwise action \"none\". " +
                "Reply ONLY JSON: {\"say\":\"...\",\"action\":\"play|guide|search|none\",\"channel\":\"exact channel name or empty\",\"query\":\"search words or empty\"}.\n" + contextText(all, prefs);
        try {
            String endpoint, body;
            if (cfg.mode.equals("ollama")) {
                endpoint = cfg.ollamaUrl.replaceAll("/+$", "") + "/api/chat";
                JSONObject b = new JSONObject();
                b.put("model", cfg.ollamaModel);
                b.put("stream", false);
                b.put("format", "json");
                JSONArray msgs = new JSONArray();
                msgs.put(new JSONObject().put("role", "system").put("content", sys));
                msgs.put(new JSONObject().put("role", "user").put("content", text));
                b.put("messages", msgs);
                body = b.toString();
            } else {
                endpoint = cfg.apiUrl;
                JSONObject b = new JSONObject();
                b.put("model", cfg.apiModel);
                b.put("temperature", 0.2);
                JSONArray msgs = new JSONArray();
                msgs.put(new JSONObject().put("role", "system").put("content", sys));
                msgs.put(new JSONObject().put("role", "user").put("content", text));
                b.put("messages", msgs);
                body = b.toString();
            }
            HttpURLConnection conn = (HttpURLConnection) new URL(endpoint).openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(25000);
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type", "application/json");
            if (cfg.mode.equals("openai")) conn.setRequestProperty("Authorization", "Bearer " + cfg.apiKey.trim());
            conn.setDoOutput(true);
            try (OutputStream os = conn.getOutputStream()) { os.write(body.getBytes(StandardCharsets.UTF_8)); }
            int code = conn.getResponseCode();
            InputStream is = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
            StringBuilder raw = new StringBuilder();
            if (is != null) try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) { String line; while ((line = br.readLine()) != null) raw.append(line); }
            conn.disconnect();
            if (code < 200 || code >= 300) throw new IllegalStateException("HTTP " + code);
            JSONObject root = new JSONObject(raw.toString());
            String content;
            if (cfg.mode.equals("ollama")) content = root.optJSONObject("message") != null ? root.optJSONObject("message").optString("content", "") : "";
            else content = root.optJSONArray("choices") != null && root.optJSONArray("choices").length() > 0
                    ? root.optJSONArray("choices").optJSONObject(0).optJSONObject("message").optString("content", "") : "";
            content = content.trim().replaceAll("^```(?:json)?", "").replaceAll("```$", "").trim();
            String say = content, action = "none", channel = "", query = "";
            try {
                JSONObject out = new JSONObject(content);
                say = out.optString("say", content);
                action = out.optString("action", "none").toLowerCase(java.util.Locale.ROOT);
                channel = out.optString("channel", "");
                query = out.optString("query", "");
            } catch (Exception ignored) { say = content; }
            if (say.length() > 500) say = say.substring(0, 500);
            if ("play".equals(action) && !channel.trim().isEmpty()) {
                Channel rec = CopilotEngine.matchChannel(all, prefs, CopilotEngine.keepTokens(channel));
                if (rec == null && !channel.trim().isEmpty()) {
                    for (Channel c : all) if (c.name.equalsIgnoreCase(channel.trim())) { rec = c; break; }
                }
                if (rec != null) {
                    List<CopilotEngine.Action> opts = new ArrayList<>();
                    opts.add(CopilotEngine.playOpt(rec, "AI pick"));
                    return new CopilotEngine.Result(say.isEmpty() ? ("Playing " + rec.name + "...") : say, "", rec.id, null, opts, false);
                }
            }
            if ("guide".equals(action)) return new CopilotEngine.Result(say.isEmpty() ? "TV Guide khol raha hoon..." : say, "", null, "guide", new ArrayList<CopilotEngine.Action>(), false);
            if ("search".equals(action) && !query.trim().isEmpty()) {
                CopilotEngine.Result local = CopilotEngine.resolve(ctx, all, prefs, query);
                if (!local.unknown) {
                    List<CopilotEngine.Action> opts = new ArrayList<>(local.options);
                    return new CopilotEngine.Result((say.isEmpty() ? "" : say + "\n") + local.say, local.detail, local.playChannelId, local.nav, opts, false);
                }
            }
            return new CopilotEngine.Result(say.isEmpty() ? "Optional AI ne koi action nahi diya." : say, "", null, null, CopilotEngine.help(null).options.subList(0, 4), false);
        } catch (Exception e) {
            String msg = e.getMessage() == null ? "unavailable" : e.getMessage();
            return new CopilotEngine.Result("Optional AI jawab nahi de paya (" + msg + "). Free on-device Copilot se phir try karo - neeche suggestions available hain.", "", null, null, CopilotEngine.help(null).options.subList(0, 4), false);
        }
    }
}
