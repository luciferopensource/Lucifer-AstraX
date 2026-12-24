plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.luciferopensource.tv"
    compileSdk = 34
    defaultConfig {
        // Kept as com.vistaar.tv so the LUCIFER TV app updates the old VISTAAR
        // installation in place (same debug signing key, user data kept).
        applicationId = "com.vistaar.tv"
        minSdk = 23
        targetSdk = 34
        versionCode = 14
        versionName = "0.13.0"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.media3:media3-exoplayer:1.3.1")
    implementation("androidx.media3:media3-exoplayer-hls:1.3.1")
    implementation("androidx.media3:media3-exoplayer-dash:1.3.1")
    implementation("androidx.media3:media3-ui:1.3.1")
    implementation("androidx.core:core:1.13.1")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
}
