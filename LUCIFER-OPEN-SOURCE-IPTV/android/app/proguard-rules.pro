# LUCIFER OPEN SOURCE IPTV - release keep rules.
-keep class androidx.media3.** { *; }
-keep class com.squareup.okhttp3.** { *; }
-keep class com.bumptech.glide.** { *; }
-keep class com.luciferopensource.iptv.data.** { *; }
-keep class com.luciferopensource.iptv.player.** { *; }
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn org.conscrypt.**
