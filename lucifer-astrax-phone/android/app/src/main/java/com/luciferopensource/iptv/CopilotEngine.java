package com.luciferopensource.iptv;

import android.content.Context;

import com.luciferopensource.iptv.data.Channel;
import com.luciferopensource.iptv.data.ChannelMeta;
import com.luciferopensource.iptv.data.EpgRepository;
import com.luciferopensource.iptv.data.Prefs;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Free on-device AI Channel Copilot intent engine (Hinglish + English).
 * No account, no API key and no network call is needed for the core engine:
 * it understands natural language using the channel list, the cached free
 * EPG index, favourites and recent history. Optional AI is handled only by
 * the UI's explicitly configured bring-your-own brain.
 */
public final class CopilotEngine {
    public static final class Action {
        public final String type;       // play | remind | ask | nav
        public final String label, sub, channelId, ask, nav;
        public final EpgRepository.Program program;
        Action(String type, String label, String sub, String channelId, String ask, String nav, EpgRepository.Program program) {
            this.type = type; this.label = label == null ? "" : label; this.sub = sub == null ? "" : sub;
            this.channelId = channelId; this.ask = ask; this.nav = nav; this.program = program;
        }
    }

    public static final class Result {
        public final String say, detail, playChannelId, nav;
        public final List<Action> options;
        public final boolean unknown;
        Result(String say, String detail, String playChannelId, String nav, List<Action> options, boolean unknown) {
            this.say = say == null ? "" : say; this.detail = detail == null ? "" : detail;
            this.playChannelId = playChannelId; this.nav = nav; this.options = options == null ? new ArrayList<Action>() : options; this.unknown = unknown;
        }
    }

    private static final class TimeInfo { final long ms; final String label; TimeInfo(long ms, String label) { this.ms = ms; this.label = label; } }
    private static final class Hit { final Channel ch; final EpgRepository.Program program; final double score; Hit(Channel c, EpgRepository.Program p, double s) { ch = c; program = p; score = s; } }
    private static final class Scan { final Channel ch; final EpgRepository.Program program; final int order; final int tokenHits; Scan(Channel c, EpgRepository.Program p, int o, int th) { ch = c; program = p; order = o; tokenHits = th; } }

    private static final Map<String, Pattern> GENRES = new LinkedHashMap<>();
    private static final Object[][] GENRE_QUERY = new Object[][]{
            {Pattern.compile("movie|movies|film|films|cinema|picture|bollywood|hollywood|फिल्म|मूवी"), "movies"},
            {Pattern.compile("cricket|sports?|footbal|soccer|tennis|kabaddi|khel|खेल|क्रिकेट"), "sports"},
            {Pattern.compile("cartoon|cartoons|kids|kid|children|bacch|bachch|बच्च|कार्टून"), "kids"},
            {Pattern.compile("news|khabar|khabrein|samachar|headline|खबर|समाचार"), "news"},
            {Pattern.compile("music|songs?|gaana|gana|म्यूजिक|गाना"), "music"},
            {Pattern.compile("bhakti|bhajan|devotion|devotional|mandir|भक्ति"), "devotional"},
            {Pattern.compile("comedy|funny|laugh|कॉमेडी"), "comedy"},
            {Pattern.compile("cook|food|recipe|kitchen"), "cooking"},
            {Pattern.compile("nature|wildlife|animal|discovery|history|travel"), "nature"},
            {Pattern.compile("english|hollywood"), "english"},
            {Pattern.compile("hindi"), "hindi"}
    };
    static {
        GENRES.put("movies", Pattern.compile("(^| )(movie|movies|film|films|cinema|picture|pictures|bollywood|hollywood|talkies|filmy)( |$)|star gold|sony max|b4u movies|b4u kadak|zee cinema|zee bollywood|zee action|and flix|and prive|and pictures|hbo|star movies|romedy|movies now|mn plus|goldmines|shemaroo|dangal|manoranjan|wow cinema|enterr|maha movies|eros|hiff|utsav movies|star gold romance|star gold thrills|colors cineplex|ktv|vijay super|surya movies|asianet movies|jaya movies|raj digital|raj movies|sirippoli|zee thirai|vasantham|sony max2|sony max1|star gold 2|star gold select|utv action|utv movies|star utsav movies|sony wah"));
        GENRES.put("sports", Pattern.compile("(^| )(sport|sports|cricket|football|soccer|tennis|kabaddi|olympic|olympics|golf|hockey|badminton|wwe|wrestling|khel)( |$)|star sports|sony sports|sony ten|star select|espn|willow|eurosport|dd sports|sports18|ten sports|1sports|premier sports|fifa|nba|motogp|formula"));
        GENRES.put("kids", Pattern.compile("(^| )(kids|kid|cartoon|cartoons|children|baby|toddler|toon|animation|anime|bacche|bacchon|bachchon)( |$)|cartoon network|pogo|nick|nickelodeon|disney|hungama|chhota bheem|chhoti|sonic|animax|pokemon|doraemon|motu|patlu|ben 10|shin chan|perman|ninja hattori|barbie|bal ganesh|krishna aur|gopal|kids"));
        GENRES.put("news", Pattern.compile("(^| )(news|khabar|khabrein|samachar|headlines|current affairs)( |$)|aaj tak|ndtv|republic|times now|news18|news 18|abp|india today|zee news|india tv|tv9|news24|news x|newsx|wion|al jazeera|bbc|cnn|dw |france 24|rk news|live today|bharat24|good news|sahara|national news"));
        GENRES.put("music", Pattern.compile("(^| )(music|songs|song|gaana|gana|remix)( |$)|9xm|9x jalwa|zoom|vh1|b4u music|mastiii|music india|dil se|isai|raj music|sangeet|svara|maa music|goldmines music|9x"));
        GENRES.put("devotional", Pattern.compile("(^| )(bhakti|devotion|devotional|bhajan|bhajans|spiritual|god|dharm|religious|mandir)( |$)|aastha|sanskar|shraddha|sadhna|divya|jinvani|vedic|peace of mind|praarthana|bhaithak"));
        GENRES.put("comedy", Pattern.compile("(^| )(comedy|funny|hasya|majja|laugh)( |$)|comedy central|sab tv|tarang"));
        GENRES.put("cooking", Pattern.compile("(^| )(food|foodfood|cooking|cook|recipe|recipes|kitchen|taste)( |$)"));
        GENRES.put("nature", Pattern.compile("(^| )(nature|wildlife|animal|animals|discovery|geographic|history|travel)( |$)|nat geo|national geographic|animal planet|travel xp"));
        GENRES.put("english", Pattern.compile("(^| )(english|hollywood)( |$)|hbo|star movies|and flix|and prive|comedy central|cnn|bbc|dw |france 24|wion|news x|romedy|mn plus|movies now"));
        GENRES.put("hindi", Pattern.compile("hindi|star plus|star bharat|star gold|sony entertainment|sony sab|sony max|zee tv|zee cinema|colors|colors cineplex|&tv|and tv|dd national|dd india|aaj tak|india tv|news18|sab tv|rishtey|dangal|shemaroo|b4u"));
    }

    private static final Set<String> FILLER = new HashSet<>(Arrays.asList(
            "play", "open", "put", "start", "launch", "switch", "show", "watch", "tune", "run", "lagao", "laga", "lgao", "chalao", "chala", "chl", "dikhao", "dikha", "dikhaiye", "dho", "de", "do", "karo", "kar", "kardo", "le", "lao", "aao", "chalu", "on", "please", "plz", "zara", "jara", "ek", "abhi", "ab", "mujhe", "main", "me", "mein", "mai", "tv", "channel", "channels", "pe", "par", "pr", "ka", "ki", "ke", "ko", "se", "k", "aur", "ya", "liye", "lie", "kuch", "ye", "yeh", "wo", "is", "iss", "this", "that", "the", "a", "an", "to", "for", "of", "my", "mera", "meri", "apna", "apne", "batao", "bata", "bataiye", "batado", "kaun", "kaunsi", "kaunsa", "kya", "hai", "hain", "ho", "raha", "rahi", "rahe", "chal", "chalta", "chalti", "lag", "what", "which", "whats", "are", "playing", "now", "current", "currently", "right", "today", "tonight", "aaj", "raat", "night", "evening", "shaam", "sham", "subah", "morning", "savere", "dopahar", "afternoon", "kal", "tomorrow", "baje", "bje", "बजे", "am", "pm", "oclock", "clock", "waqt", "time", "at", "program", "programme", "programs", "programmes", "shows", "schedule", "timing", "timings", "next", "agla", "agli", "agle", "aage", "after", "baad", "baadme", "phir", "fir", "aa", "aane", "wala", "wali", "hone", "hoga", "hogi", "upcoming", "coming", "up", "list", "options", "option", "suggest", "recommend", "find", "search", "dhoondo", "dhundo", "khoj", "kholo", "khol", "kholiye", "go", "jao", "chale", "chalo", "home", "guide", "settings", "copilot", "lucifer", "astrax", "sir", "bhai", "yaar", "bhaiya", "toh", "bhi", "hi", "he", "na", "help", "madad", "remind", "reminder", "reminders", "yaad", "dila", "dilao", "dilana", "dilade", "set", "alarm", "movie", "movies", "film", "films", "cinema", "picture", "pictures", "bollywood", "hollywood", "cricket", "sports", "sport", "cartoon", "cartoons", "kids", "kid", "children", "bacchon", "bacche", "bachchon", "news", "khabar", "khabrein", "samachar", "music", "songs", "song", "gaana", "comedy", "funny", "devotional", "bhajan", "bhakti", "food", "cooking", "nature", "wildlife", "english", "hindi", "live", "hd", "saade", "sade", "sava", "sawa", "paune", "pone", "only", "just", "about", "around", "favourite", "favourites", "favorite", "favorites", "favs", "recent", "history", "last", "previous", "pichhla", "pichla", "wahi", "phirse", "wapas"));
    private static final Map<String, Integer> NUMW = new HashMap<>();
    static {
        NUMW.put("one", 1); NUMW.put("two", 2); NUMW.put("three", 3); NUMW.put("four", 4); NUMW.put("five", 5); NUMW.put("six", 6); NUMW.put("seven", 7); NUMW.put("eight", 8); NUMW.put("nine", 9); NUMW.put("ten", 10); NUMW.put("eleven", 11); NUMW.put("twelve", 12);
        NUMW.put("ek", 1); NUMW.put("do", 2); NUMW.put("teen", 3); NUMW.put("tin", 3); NUMW.put("char", 4); NUMW.put("chaar", 4); NUMW.put("paanch", 5); NUMW.put("panch", 5); NUMW.put("chhe", 6); NUMW.put("che", 6); NUMW.put("chhah", 6); NUMW.put("chah", 6); NUMW.put("saat", 7); NUMW.put("sat", 7); NUMW.put("aath", 8); NUMW.put("ath", 8); NUMW.put("nau", 9); NUMW.put("das", 10); NUMW.put("dus", 10); NUMW.put("gyarah", 11); NUMW.put("gyarha", 11); NUMW.put("barah", 12); NUMW.put("bara", 12); NUMW.put("baarah", 12);
    }

    private static final Pattern P_HM = Pattern.compile("(^|\\s)(\\d{1,2})[:.](\\d{2})(?:\\s*(am|pm))?(?=\\s|$)");
    private static final Pattern P_SPECIAL = Pattern.compile("\\b(saade|sade|sava|sawa|paune|pone)\\s+([a-z]+|\\d{1,2})\\b");
    private static final Pattern P_DIGIT_BAJE = Pattern.compile("(^|\\s)(\\d{1,2})\\s*(baje|bje|बजे|am|pm|oclock|clock)(?=\\s|$)");
    private static final Pattern P_WORD_BAJE = Pattern.compile("\\b([a-z]+)\\s*(baje|bje|बजे|am|pm|oclock|clock)(?=\\s|$)");
    private static final Pattern P_AT = Pattern.compile("\\b(at|around|about|by|from)\\s+(\\d{1,2})(?:\\s*(am|pm))?(?=\\s|$)");

    private CopilotEngine() { }

    static String norm(String s) {
        if (s == null) return "";
        String x = s.toLowerCase(Locale.ROOT).replace('’', '\'').replace('`', '\'');
        x = x.replaceAll("[^\\p{L}\\p{N}']+", " ");
        x = x.replace("'", "");
        return x.trim().replaceAll("\\s+", " ");
    }
    static String compact(String s) { return norm(s).replace(" ", ""); }
    static String[] tokens(String s) { String n = norm(s); return n.isEmpty() ? new String[0] : n.split(" "); }
    static String fmtDay(long ms) { return EpgRepository.fmtDay(ms); }
    static String fmtTime(long ms) { return EpgRepository.fmtTime(ms); }
    static boolean isBlocked(Prefs prefs, Channel c) { return c == null || prefs.isHidden(c.id) || prefs.isChannelBlocked(c); }
    static boolean isVod(Channel c) { return c == null || ChannelMeta.isVod(c); }

    static List<String> queryGenres(String q) {
        List<String> out = new ArrayList<>();
        for (Object[] row : GENRE_QUERY) {
            if (((Pattern) row[0]).matcher(q).find()) {
                String g = String.valueOf(row[1]);
                if (!out.contains(g)) out.add(g);
            }
        }
        return out;
    }
    static boolean genreMatch(Channel ch, String genre, EpgRepository.Program p) {
        Pattern rx = GENRES.get(genre);
        if (rx == null) return false;
        String hay = norm(ch.name);
        if (rx.matcher(hay).find()) return true;
        String pt = p == null ? "" : norm(p.title);
        if (genre.equals("sports") && Pattern.compile("cricket|football|soccer|tennis|kabaddi|sports?|match|league|live").matcher(pt).find()) return true;
        if (genre.equals("movies") && Pattern.compile("movie|film|cinema").matcher(pt).find()) return true;
        if (genre.equals("kids") && Pattern.compile("cartoon|kids|bheem|motu|patlu|doraemon|pokemon|shin chan|ben 10|tom and jerry|oggy|ninja").matcher(pt).find()) return true;
        return false;
    }

    static List<String> keepTokens(String text) {
        List<String> out = new ArrayList<>();
        for (String w : tokens(text)) {
            if (w.length() < 2) continue;
            if (FILLER.contains(w)) continue;
            if (w.matches("\\d+")) continue;
            out.add(w);
        }
        return out;
    }

    static TimeInfo parseTime(String raw) {
        String q = norm(raw);
        Calendar cal = Calendar.getInstance();
        long now = System.currentTimeMillis();
        int hour = -1, minute = 0, dayOffset = 0;
        boolean explicitPeriod = false;
        if (Pattern.compile("\\b(kal|tomorrow|कल)\\b").matcher(q).find()) dayOffset = 1;
        if (Pattern.compile("\\b(parso|parson)\\b").matcher(q).find()) dayOffset = 2;
        boolean pm = Pattern.compile("\\b(raat|night|tonight|shaam|sham|evening|dopahar|afternoon|pm)\\b").matcher(q).find();
        boolean am = Pattern.compile("\\b(subah|savere|saware|morning|am)\\b").matcher(q).find();
        Matcher m = P_HM.matcher(q);
        if (m.find()) {
            hour = Integer.parseInt(m.group(2)); minute = Integer.parseInt(m.group(3));
            if (m.group(4) != null) { explicitPeriod = true; if ("pm".equals(m.group(4))) pm = true; else { am = true; pm = false; } }
        }
        if (hour < 0) {
            m = P_SPECIAL.matcher(q);
            if (m.find()) {
                String w = m.group(2);
                Integer n = w.matches("\\d+") ? Integer.valueOf(w) : NUMW.get(w);
                if (n != null && n >= 1 && n <= 12) {
                    String kind = m.group(1);
                    hour = n;
                    if (kind.equals("sava") || kind.equals("sawa")) minute = 15;
                    else if (kind.equals("paune") || kind.equals("pone")) { hour = n == 1 ? 12 : n - 1; minute = 45; }
                    else minute = 30;
                }
            }
        }
        if (hour < 0) {
            m = P_DIGIT_BAJE.matcher(q);
            if (m.find()) {
                hour = Integer.parseInt(m.group(2)); String tok = m.group(3);
                if (tok.equals("pm")) { pm = true; explicitPeriod = true; } else if (tok.equals("am")) { am = true; explicitPeriod = true; }
            }
        }
        if (hour < 0) {
            m = P_WORD_BAJE.matcher(q);
            if (m.find()) {
                Integer n = NUMW.get(m.group(1));
                if (n != null) {
                    hour = n; String tok = m.group(2);
                    if (tok.equals("pm")) { pm = true; explicitPeriod = true; } else if (tok.equals("am")) { am = true; explicitPeriod = true; }
                }
            }
        }
        if (hour < 0) {
            m = P_AT.matcher(q);
            if (m.find()) {
                hour = Integer.parseInt(m.group(2));
                if (m.group(3) != null) { explicitPeriod = true; if (m.group(3).equals("pm")) pm = true; else { am = true; pm = false; } }
            }
        }
        if (hour < 0 || hour > 23) return null;
        if (minute > 59) minute = 0;
        Calendar nowCal = Calendar.getInstance();
        if (hour < 12) {
            if (pm) hour += 12;
            else if (!am) {
                if (hour >= 1 && hour <= 5) hour += 12;
                else if (hour >= 6 && hour <= 11 && nowCal.get(Calendar.HOUR_OF_DAY) >= 12) hour += 12;
            }
        } else if (hour == 12) {
            if (am && !pm) hour = 0;
            else if (pm && !am && !explicitPeriod && Pattern.compile("\\b(raat|night|midnight)\\b").matcher(q).find()) { hour = 0; dayOffset += 1; }
        }
        cal.add(Calendar.DAY_OF_YEAR, dayOffset);
        cal.set(Calendar.HOUR_OF_DAY, hour);
        cal.set(Calendar.MINUTE, minute);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        long target = cal.getTimeInMillis();
        boolean explicitDay = Pattern.compile("\\b(aaj|today|tonight|kal|tomorrow|parso|parson|आज|कल)\\b").matcher(q).find();
        if (!explicitDay && target < now - 40 * 60 * 1000L) { cal.add(Calendar.DAY_OF_YEAR, 1); target = cal.getTimeInMillis(); }
        return new TimeInfo(target, fmtDay(target) + " " + fmtTime(target));
    }

    static EpgRepository.Program programAt(Channel c, long ms) { return EpgRepository.at(EpgRepository.freePrograms(c), ms); }
    static EpgRepository.Program now(Channel c) { return EpgRepository.freeNow(c); }
    static EpgRepository.Program next(Channel c) { return EpgRepository.freeNext(c); }

    static List<Scan> scanAt(List<Channel> channels, Prefs prefs, long target, List<String> genres, List<String> kt, int limit) {
        List<Scan> out = new ArrayList<>();
        Map<String, Integer> byTitle = new HashMap<>();
        int order = 0;
        for (Channel c : channels) {
            int ord = order++;
            if (isVod(c) || isBlocked(prefs, c)) continue;
            EpgRepository.Program p = programAt(c, target);
            if (p == null) continue;
            boolean genreOk = genres.isEmpty();
            if (!genres.isEmpty()) for (String g : genres) if (genreMatch(c, g, p)) { genreOk = true; break; }
            if (!genreOk) continue;
            String hay = norm(c.name + " " + (p.title == null ? "" : p.title));
            int tokHits = 0;
            for (String t : kt) if (hay.contains(t)) tokHits++;
            if (!kt.isEmpty() && tokHits == 0 && genres.isEmpty()) continue;
            String titleKey = compact(p.title == null ? "" : p.title);
            if (!titleKey.isEmpty() && byTitle.containsKey(titleKey)) {
                int prev = byTitle.get(titleKey);
                Scan old = out.get(prev);
                if (tokHits > old.tokenHits || (tokHits == old.tokenHits && ord < old.order)) out.set(prev, new Scan(c, p, ord, tokHits));
                continue;
            }
            byTitle.put(titleKey, out.size());
            out.add(new Scan(c, p, ord, tokHits));
        }
        Collections.sort(out, (a, b) -> {
            int ah = a.tokenHits, bh = b.tokenHits;
            if (ah != bh) return bh - ah;
            return Integer.compare(a.order, b.order);
        });
        return out.size() > limit ? new ArrayList<>(out.subList(0, limit)) : out;
    }

    /** Best channel whose name matches the query tokens; returns null if nothing reasonably matches. */
    static Channel matchChannel(List<Channel> channels, Prefs prefs, List<String> kt) {
        if (kt.isEmpty()) return null;
        String phrase = compact(join(kt, " "));
        Channel best = null; int bestScore = 0;
        for (Channel c : channels) {
            if (prefs.isHidden(c.id)) continue;
            String nm = norm(c.name), cp = compact(c.name); int score = 0;
            if (phrase.length() >= 3 && cp.contains(phrase)) score += 70;
            for (String t : kt) {
                if (t.length() < 2) continue;
                if (nm.contains(t)) score += 28;
                else if (t.length() >= 4 && cp.contains(t.replace("hd", "").replace("sd", ""))) score += 16;
            }
            if (score > bestScore) { bestScore = score; best = c; }
        }
        return bestScore >= 28 ? best : null;
    }
    static String join(List<String> list, String sep) { StringBuilder b = new StringBuilder(); for (int i = 0; i < list.size(); i++) { if (i > 0) b.append(sep); b.append(list.get(i)); } return b.toString(); }

    static Channel currentOrRecent(List<Channel> channels, Prefs prefs) {
        List<String> rec = prefs.recents();
        if (rec != null) for (String id : rec) for (Channel c : channels) if (c.id.equals(id)) return c;
        return null;
    }

    static Action playOpt(Channel c, String sub) { return new Action("play", "Play " + c.name, sub == null ? "Start watching now" : sub, c.id, null, null, null); }
    static Action remindOpt(Channel c, EpgRepository.Program p) {
        return new Action("remind", "Remind me", (p.title == null ? "" : p.title + " · ") + fmtDay(p.start) + " " + fmtTime(p.start), c.id, null, null, p);
    }
    static Action askOpt(String label, String sub, String ask) { return new Action("ask", label, sub, null, ask, null, null); }
    static Result nav(String say, String nav) { return new Result(say, "", null, nav, new ArrayList<>(), false); }

    static Result help(String say) {
        List<Action> opts = new ArrayList<>();
        opts.add(askOpt("Cricket lagao", "Live cricket channel", "cricket lagao"));
        opts.add(askOpt("Aaj raat 9 baje movie", "Movies at 9:00 pm", "aaj raat 9 baje kya movie hai"));
        opts.add(askOpt("Cartoon dikhao", "Kids channels for children", "bacchon ke liye cartoon dikhao"));
        opts.add(askOpt("Abhi kya chal raha hai?", "Now & next on popular channels", "abhi kya chal raha hai"));
        opts.add(askOpt("Next programme", "What comes next", "next programme kya hai"));
        opts.add(new Action("nav", "Open TV Guide", "Full schedule", null, null, "guide", null));
        opts.add(new Action("nav", "Favourites", "Your saved channels", null, null, "favourites", null));
        return new Result(say == null ? "Namaste! Main Lucifer Copilot hoon — free aur on-device. Hinglish ya English me bolkar/type karke poochho." : say, "", null, null, opts, false);
    }

    public static Result resolve(Context ctx, List<Channel> all, Prefs prefs, String raw) {
        String text = raw == null ? "" : raw.trim();
        if (text.isEmpty()) return help(null);
        String q = norm(text);
        List<String> genres = queryGenres(q);
        TimeInfo ti = parseTime(text);
        List<String> kt = keepTokens(text);

        if (Pattern.compile("^(help|madad|kya kar sakte|what can you do|commands|capabilities|tum kya)").matcher(q).find()) return help(null);
        if (Pattern.compile("\\b(guide|epg|tv guide)\\b").matcher(q).find() && Pattern.compile("\\b(khol|kholo|kholiye|open|dikha|dikhao|dikhaiye|show|chalu|start|batao|bata|chahiye|lao|le|de)\\b").matcher(q).find()) return nav("TV Guide khol raha hoon...", "guide");
        if (Pattern.compile("\\b(settings?|seting|setting)\\b").matcher(q).find() && Pattern.compile("\\b(khol|kholo|open|dikha|dikhao|show|jao|chalo|chale)\\b").matcher(q).find()) return nav("Settings khol raha hoon...", "settings");
        if (Pattern.compile("\\bhome\\b").matcher(q).find() && Pattern.compile("\\b(jao|chalo|chale|khol|kholo|open|go|jump|le)\\b").matcher(q).find()) return nav("Home par le ja raha hoon...", "home");
        if (Pattern.compile("\\b(search|khoj)\\b").matcher(q).find() && Pattern.compile("\\b(khol|kholo|open|dikha|dikhao|show|jao|chalo|chale|start)\\b").matcher(q).find()) return nav("Search khol raha hoon...", "search");
        if (Pattern.compile("\\b(free ?tv|free channels?)\\b").matcher(q).find() && Pattern.compile("\\b(khol|kholo|open|dikha|dikhao|show|jao|chalo|chale|lagao|chalao)\\b").matcher(q).find() && !Pattern.compile("\\b(kya|what|kaunsi|kaun|abhi|now)\\b").matcher(q).find()) return nav("Free TV khol raha hoon...", "freetv");
        if (Pattern.compile("\\b(guide|epg)\\b").matcher(q).find() && !Pattern.compile("\\b(kya|what|abhi|now|next|agle|agla|kaunsi|kaun|time|baje|movie|film|cartoon|news|cricket|sports?)\\b").matcher(q).find()) return nav("TV Guide khol raha hoon...", "guide");
        if (Pattern.compile("\\b(favourites?|favs?|favorites?)\\b").matcher(q).find() && Pattern.compile("\\b(dikha|dikhao|dikhaiye|show|list|open|khol|kholo|kaunse|kaunsi|kya|batao|chahiye|lao)\\b").matcher(q).find()) {
            List<Channel> favs = new ArrayList<>();
            Set<String> ids = new HashSet<>(prefs.favourites());
            for (Channel c : all) if (ids.contains(c.id) && !prefs.isHidden(c.id)) favs.add(c);
            if (favs.isEmpty()) return new Result("Abhi koi favourite channel saved nahi hai. Kisi channel ko favourite add karo, phir yahan dikhega.", "", null, null, new ArrayList<>(), false);
            List<Action> opts = new ArrayList<>();
            for (int i = 0; i < favs.size() && i < 8; i++) opts.add(playOpt(favs.get(i), "Favourite"));
            return new Result("Aapke " + favs.size() + " favourite channel" + (favs.size() == 1 ? "" : "s") + ":", "", null, null, opts, false);
        }
        if (Pattern.compile("\\b(favourites?|favs?|favorites?)\\b").matcher(q).find() && Pattern.compile("\\b(lagao|chalao|play|open|dikhao|start)\\b").matcher(q).find()) {
            List<Channel> favs = new ArrayList<>();
            Set<String> ids = new HashSet<>(prefs.favourites());
            for (Channel c : all) if (ids.contains(c.id) && !prefs.isHidden(c.id)) favs.add(c);
            if (!favs.isEmpty()) {
                List<Action> opts = new ArrayList<>();
                for (int i = 0; i < favs.size() && i < 8; i++) opts.add(playOpt(favs.get(i), "Favourite"));
                return new Result("Aapka pehla favourite: " + favs.get(0).name, "", favs.get(0).id, null, opts, false);
            }
        }
        // recent / last channel
        if (Pattern.compile("\\b(last|previous|pichhla|pichla|phir se|fir se|wahi|wahi|recent|history|continue|wapas)\\b").matcher(q).find()) {
            Channel pick = null;
            for (String id : prefs.recents()) { for (Channel c : all) if (c.id.equals(id) && !prefs.isHidden(c.id)) { pick = c; break; } if (pick != null) break; }
            if (pick != null) {
                List<Action> opts = new ArrayList<>(); opts.add(playOpt(pick, "Recent"));
                for (String id : prefs.recents()) { if (opts.size() >= 4) break; if (id.equals(pick.id)) continue; for (Channel c : all) if (c.id.equals(id)) { opts.add(playOpt(c, "Recent")); break; } }
                return new Result("Recent channel: " + pick.name + " — wapas laga raha hoon.", "", pick.id, null, opts, false);
            }
            if (Pattern.compile("\\b(recent|history)\\b").matcher(q).find()) return new Result("Abhi recent channels ki history khaali hai.", "", null, null, new ArrayList<>(), false);
        }

        // reminders
        boolean remindWanted = Pattern.compile("\\b(remind|reminder|reminders|yaad dila|yaad dilao|yaad dilana|yaad dilade|alarm)\\b").matcher(q).find() || text.contains("याद दिला");
        if (remindWanted) {
            if (Pattern.compile("\\b(list|dikhao|show|kaunse|kaunsi|upcoming|aane wale)\\b").matcher(q).find() && ti == null && !raw.contains("reminder lagao")) {
                List<com.luciferopensource.iptv.data.RemindersStore.Reminder> rms = com.luciferopensource.iptv.data.RemindersStore.upcoming(ctx);
                if (rms.isEmpty()) return new Result("Abhi koi reminder set nahi hai.", "", null, null, new ArrayList<>(), false);
                StringBuilder sb = new StringBuilder();
                int n = 0; for (com.luciferopensource.iptv.data.RemindersStore.Reminder rm : rms) { if (n++ > 0) sb.append("\n"); sb.append("• ").append(rm.programTitle).append(" — ").append(rm.channelName).append(" · ").append(fmtDay(rm.startMs)).append(" ").append(fmtTime(rm.startMs)); if (n >= 8) break; }
                return new Result("Aapke upcoming reminders:", sb.toString(), null, null, new ArrayList<>(), false);
            }
            String cleaned = text.replaceAll("(?i)\\b(remind|reminder|reminders|me|set|lagao|laga|do|for|ka|ki|ke|yaad|dila|dilao|dilana|dilade|alarm)\\b", " ");
            List<String> rkt = keepTokens(cleaned);
            Channel cur = currentOrRecent(all, prefs);
            Channel chosenCh = null; EpgRepository.Program chosenP = null;
            boolean nextAsk = Pattern.compile("\\b(next|agla|agli|agle|aage|baad|after|coming|upcoming)\\b").matcher(q).find();
            if (ti == null && nextAsk && cur != null) {
                EpgRepository.Program nx = next(cur);
                if (nx != null) { chosenCh = cur; chosenP = nx; }
                else return new Result(cur.name + " par agla programme abhi EPG me nahi hai.", "", null, null, new ArrayList<>(), false);
            } else {
                List<Hit> hits = new ArrayList<>();
                Channel hint = matchChannel(all, prefs, rkt);
                long target = ti != null ? ti.ms : System.currentTimeMillis();
                int order = 0;
                for (Channel c : all) {
                    int ord = order++;
                    if (isVod(c) || isBlocked(prefs, c)) continue;
                    List<EpgRepository.Program> progs = EpgRepository.freePrograms(c);
                    if (progs == null) continue;
                    for (EpgRepository.Program p : progs) {
                        if (p.end < System.currentTimeMillis()) continue;
                        if (ti != null) { if (!(target >= p.start && target < p.end)) continue; }
                        else if (!(p.start > System.currentTimeMillis() - 60000L)) continue;
                        boolean gOk = genres.isEmpty();
                        if (!genres.isEmpty()) for (String g : genres) if (genreMatch(c, g, p)) { gOk = true; break; }
                        if (!gOk) continue;
                        if (!rkt.isEmpty()) {
                            String hay = norm(c.name + " " + (p.title == null ? "" : p.title)); int th = 0;
                            for (String t : rkt) if (hay.contains(t)) th++;
                            if (th == 0 && genres.isEmpty()) continue;
                        }
                        if (hint != null && hint.id.equals(c.id)) { chosenCh = c; chosenP = p; break; }
                        hits.add(new Hit(c, p, (prefs.isFavourite(c.id) ? 12 : 0) + (c.hd ? 3 : 0) + Math.max(0, 10 - ord / 200.0)));
                        break;
                    }
                    if (chosenCh != null) break;
                }
                if (chosenCh == null && !hits.isEmpty()) {
                    Collections.sort(hits, (a, b) -> Double.compare(b.score, a.score));
                    chosenCh = hits.get(0).ch; chosenP = hits.get(0).program;
                }
                if (chosenCh == null && cur != null) {
                    EpgRepository.Program nx = next(cur);
                    if (nx != null) { chosenCh = cur; chosenP = nx; }
                }
            }
            if (chosenCh == null) return new Result("Reminder ke liye channel/programme aur time batao — jaise \"Star Gold par 9 baje movie ka reminder lagao\".", "", null, null, help(null).options.subList(1, 4), false);
            boolean added = com.luciferopensource.iptv.data.RemindersStore.add(ctx, chosenCh, chosenP);
            String when = fmtDay(chosenP.start) + " " + fmtTime(chosenP.start);
            List<Action> opts = new ArrayList<>();
            if (added) return new Result("Reminder set: " + chosenP.title + " — " + chosenCh.name + " · " + when, "", null, null, opts, false);
            return new Result("Reminder pehle se set hai: " + chosenP.title + " — " + chosenCh.name + " · " + when, "", null, null, opts, false);
        }

        // next / now on a channel
        boolean nextWanted = Pattern.compile("\\b(next|agla|agli|agle|aage|upcoming|coming up|baad me|baad mein)\\b").matcher(q).find();
        boolean nowWanted = Pattern.compile("\\b(abhi|now|currently|is waqt|is time|chal raha|chal rahi|chal rahe|on air|running)\\b").matcher(q).find();
        Channel hint = matchChannel(all, prefs, kt);
        boolean currentPhrase = Pattern.compile("\\b(this|is|current|ye|yeh)\\s+channel\\b").matcher(q).find();
        if (nextWanted || (nowWanted && genres.isEmpty())) {
            Channel focus = (!currentPhrase && hint != null) ? hint : ((nextWanted || currentPhrase) ? currentOrRecent(all, prefs) : null);
            if (focus == null && currentPhrase) focus = currentOrRecent(all, prefs);
            if (focus != null) {
                EpgRepository.Program n = now(focus), nx = next(focus);
                StringBuilder lines = new StringBuilder(); List<Action> opts = new ArrayList<>();
                if (n != null) lines.append(focus.name).append(" par abhi: ").append(n.title).append(" (").append(fmtTime(n.start)).append(" – ").append(fmtTime(n.end)).append(")");
                if (nx != null) { if (lines.length() > 0) lines.append("\n"); lines.append("Next: ").append(nx.title).append(" (").append(fmtTime(nx.start)).append(" – ").append(fmtTime(nx.end)).append(")"); opts.add(playOpt(focus, "Watch this channel now")); opts.add(remindOpt(focus, nx)); }
                opts.add(new Action("nav", "Open TV Guide", "Full schedule", null, null, "guide", null));
                if (lines.length() == 0) return new Result(focus.name + " ke liye abhi EPG schedule nahi mila.", "", null, null, opts, false);
                return new Result(lines.toString(), "", null, null, opts, false);
            }
            if (nextWanted && genres.isEmpty()) {
                List<Action> opts = new ArrayList<>();
                for (String id : prefs.recents()) { for (Channel c : all) if (c.id.equals(id)) { opts.add(playOpt(c, "Recent")); break; } if (opts.size() >= 5) break; }
                return new Result("Kis channel ka next programme chahiye? Channel ka naam bolo, ya pehle koi channel play karo.", "", null, null, opts, false);
            }
        }

        // time / genre EPG scan
        boolean timeScan = ti != null || (!genres.isEmpty() && Pattern.compile("\\b(kya|what|kaunsi|kaun|kaunsa|which|list|options?|dikhao|show|batao|hain|hai|chal|playing)\\b").matcher(q).find()) || (nowWanted && genres.isEmpty());
        if (timeScan) {
            long target = ti != null ? ti.ms : System.currentTimeMillis();
            List<Scan> found = scanAt(all, prefs, target, genres, kt, 8);
            if (found.isEmpty() && !genres.isEmpty()) found = scanAt(all, prefs, target, Collections.<String>emptyList(), kt, 8);
            if (found.isEmpty()) {
                if (!EpgRepository.isFreeEpgLoaded()) return new Result("TV Guide data load ho raha hai — ek second baad phir poochho.", "", null, null, new ArrayList<>(), false);
                return new Result((ti != null ? ti.label : "Abhi") + " ke liye programme nahi mile. Koi aur time ya genre try karo.", "", null, null, help(null).options.subList(1, 4), false);
            }
            StringBuilder detail = new StringBuilder(); List<Action> opts = new ArrayList<>();
            for (int i = 0; i < found.size(); i++) {
                Scan s = found.get(i);
                if (i > 0) detail.append("\n");
                detail.append("• ").append(s.ch.name).append(" — ").append(s.program.title).append(" (").append(fmtTime(s.program.start)).append("–").append(fmtTime(s.program.end)).append(")");
                boolean future = s.program.start > System.currentTimeMillis() + 30000L;
                if (future && opts.size() < 12) opts.add(remindOpt(s.ch, s.program));
                if (opts.size() < 12) opts.add(playOpt(s.ch, s.program.title + " · " + fmtTime(s.program.start) + " – " + fmtTime(s.program.end)));
            }
            String gLabel = join(genres, " + ");
            String say = ti != null ? (ti.label + " par " + (gLabel.isEmpty() ? "" : gLabel + " ") + "programmes:") : (!genres.isEmpty() ? ("Abhi TV par " + gLabel + " programmes:") : "Abhi TV par ye programmes chal rahe hain:");
            return new Result(say, detail.toString(), null, null, opts, false);
        }

        // play / open intent
        boolean playIntent = Pattern.compile("\\b(lagao|laga|chalao|chala|dikhao|dikha|play|open|put|start|switch|tune|lao|le|aao|chalu|on)\\b").matcher(q).find() || (!kt.isEmpty() && !Pattern.compile("\\b(kya|what|kaun|kaunsi|which|batao|hai|hain|list|options?|search|find|remind)\\b").matcher(q).find()) || (!genres.isEmpty() && ti == null && !nowWanted && !nextWanted && !Pattern.compile("\\b(kya|what|kaun|kaunsi|which|batao|hai|hain|list|options?|search|find|remind|schedule|time|baje)\\b").matcher(q).find());
        if (playIntent) {
            if (hint != null) return new Result("Playing " + hint.name + "...", "", hint.id, null, Collections.singletonList(playOpt(hint, "Start watching now")), false);
            if (!genres.isEmpty()) {
                if (genres.contains("sports") && Pattern.compile("cricket|क्रिकेट").matcher(q).find()) {
                    Channel best = null; double bestScore = -1; int ci = 0;
                    for (Channel c : all) {
                        int ord = ci++;
                        if (isVod(c) || isBlocked(prefs, c)) continue;
                        String nm = norm(c.name); EpgRepository.Program n = now(c);
                        boolean isName = nm.contains("cricket");
                        boolean isSports = Pattern.compile("star sports|sony sports|star select|sports").matcher(nm).find();
                        boolean isLive = n != null && n.title != null && norm(n.title).contains("cricket") && genreMatch(c, "sports", n);
                        if (!isName && !isSports && !isLive) continue;
                        double sc = (isLive ? 25 : 0) + (isName ? 55 : 0) + (isSports ? 55 : 0) + (prefs.isFavourite(c.id) ? 8 : 0) + Math.max(0, 10 - ord / 150.0);
                        if (sc > bestScore) { bestScore = sc; best = c; }
                    }
                    if (best != null) {
                        EpgRepository.Program n = now(best);
                        return new Result("Cricket: " + (n != null && n.title != null ? n.title + " — " : "") + best.name + ". Play kar raha hoon...", "", best.id, null, Collections.singletonList(playOpt(best, n != null ? n.title : "Live cricket")), false);
                    }
                }
                List<Channel> genreMatches = new ArrayList<>();
                for (Channel c : all) {
                    if (isVod(c) || isBlocked(prefs, c)) continue;
                    boolean gm = false; for (String g : genres) if (genreMatch(c, g, now(c))) { gm = true; break; }
                    if (gm) genreMatches.add(c);
                    if (genreMatches.size() >= 6) break;
                }
                if (genreMatches.size() == 1) return new Result("Playing " + genreMatches.get(0).name + "...", "", genreMatches.get(0).id, null, Collections.singletonList(playOpt(genreMatches.get(0), null)), false);
                if (!genreMatches.isEmpty()) {
                    List<Action> opts = new ArrayList<>();
                    for (Channel c : genreMatches) { EpgRepository.Program n = now(c); opts.add(playOpt(c, n != null ? "Now: " + n.title : "Live TV")); }
                    return new Result(join(genres, "/") + " ke liye ye channels hain — kaunsa play karun?", "", null, null, opts, false);
                }
            }
            // fallback search by tokens
            List<Hit> matched = new ArrayList<>();
            for (Channel c : all) {
                if (isBlocked(prefs, c)) continue;
                String hay = norm(c.name + " " + c.category + " " + c.language);
                int hits = 0; for (String t : kt) if (hay.contains(t)) hits++;
                if (hits > 0) matched.add(new Hit(c, null, hits * 20 + (prefs.isFavourite(c.id) ? 5 : 0) + (isVod(c) ? 1 : 3)));
            }
            Collections.sort(matched, (a, b) -> Double.compare(b.score, a.score));
            if (!matched.isEmpty()) {
                if (matched.size() == 1) return new Result("Playing " + matched.get(0).ch.name + "...", "", matched.get(0).ch.id, null, Collections.singletonList(playOpt(matched.get(0).ch, null)), false);
                List<Action> opts = new ArrayList<>();
                for (int i = 0; i < matched.size() && i < 8; i++) opts.add(playOpt(matched.get(i).ch, isVod(matched.get(i).ch) ? "VOD" : "Live TV"));
                return new Result("Ye options mile — kaunsa play karun?", "", null, null, opts, false);
            }
        }

        // generic search fallback
        if (!kt.isEmpty()) {
            List<Action> opts = new ArrayList<>();
            if (hint != null) {
                opts.add(playOpt(hint, "Channel"));
                EpgRepository.Program nx = next(hint);
                if (nx != null) opts.add(remindOpt(hint, nx));
            }
            int found = 0;
            for (Channel c : all) {
                if (found >= 4 || isVod(c) || isBlocked(prefs, c)) continue;
                List<EpgRepository.Program> progs = EpgRepository.freePrograms(c);
                if (progs == null) continue;
                for (EpgRepository.Program p : progs) {
                    if (p.end < System.currentTimeMillis()) continue;
                    String hay = norm((p.title == null ? "" : p.title) + " " + c.name); boolean hit = false;
                    for (String t : kt) if (hay.contains(t)) { hit = true; break; }
                    if (hit) { if (opts.size() < 8) { if (p.start > System.currentTimeMillis()) opts.add(remindOpt(c, p)); else opts.add(playOpt(c, p.title + " (now)")); } found++; break; }
                }
            }
            if (!opts.isEmpty()) return new Result("\"" + text + "\" ke liye ye mila:", "", null, null, opts, false);
        }
        return new Result("", "", null, null, new ArrayList<>(), true);
    }
}
