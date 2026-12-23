package com.luciferopensource.iptv.remote;

import org.json.JSONObject;

/** One paired TV remembered by the phone app. */
public final class RemoteDevice {
    public final String host;
    public final int port;
    public final String token;
    public final String tvName;
    public final String platform;
    public final String version;

    public RemoteDevice(String host, int port, String token, String tvName, String platform, String version) {
        this.host = host == null ? "" : host;
        this.port = port > 0 && port < 65536 ? port : 47831;
        this.token = token == null ? "" : token;
        this.tvName = tvName == null || tvName.isEmpty() ? "Lucifer AstraX TV" : tvName;
        this.platform = platform == null ? "" : platform;
        this.version = version == null ? "" : version;
    }

    public String key() { return host + ":" + port; }
    public String address() { return host + ":" + port; }

    public JSONObject toJson() {
        JSONObject o = new JSONObject();
        try {
            o.put("host", host).put("port", port).put("token", token)
                    .put("tvName", tvName).put("platform", platform).put("version", version);
        } catch (Exception ignored) { }
        return o;
    }

    public static RemoteDevice fromJson(JSONObject o) {
        if (o == null) return null;
        String host = o.optString("host", "").trim();
        String token = o.optString("token", "").trim();
        if (host.isEmpty() || !token.matches("^[0-9a-fA-F]{32}$")) return null;
        return new RemoteDevice(host, o.optInt("port", 47831), token.toLowerCase(),
                o.optString("tvName", "Lucifer AstraX TV"), o.optString("platform", ""), o.optString("version", ""));
    }
}
