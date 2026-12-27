import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.roborazzi)
}

// The licensed Live2D Cubism SDK for Java (Core .aar + Framework source), never committed. Without it the
// app builds with a drawn stand-in for the receptionist, as CI does. See live2d-sdk.md.
val live2dSdk = rootProject.file("live2d-sdk")
val live2dCore = File(live2dSdk, "Core/android/Live2DCubismCore.aar")
val live2dFramework = File(live2dSdk, "Framework/framework/src/main/java")
val hasLive2D = live2dCore.exists() && live2dFramework.isDirectory

/** The GitHub repo that the app syncs with. */
val dataRepo = providers.gradleProperty("dataRepo").getOrElse("repo-digest/repo-digest-data")
require(Regex("[A-Za-z0-9_-]+/[A-Za-z0-9._-]+").matches(dataRepo)) {
    "dataRepo must be owner/name, not '$dataRepo'. For the round-trip test, use -PdataRepoClone."
}

android {
    namespace = "app.repodigest"
    compileSdk {
        version = release(37) { minorApiLevel = 1 }
    }

    defaultConfig {
        applicationId = "app.repodigest"
        minSdk = 29
        targetSdk = 37
        versionCode = 1
        versionName = "0.1.0"
        buildConfigField("String", "DATA_REPO", "\"$dataRepo\"")
        buildConfigField("boolean", "LIVE2D", "$hasLive2D")
    }

    // Release signing key lives outside git (keystore/). Keep a backup: losing it means updates need an uninstall.
    val signing = rootProject.file("keystore/keystore.properties").takeIf { it.exists() }?.let { f ->
        Properties().apply { f.inputStream().use { load(it) } }
    }
    signingConfigs {
        if (signing != null) create("release") {
            storeFile = rootProject.file("keystore/${signing.getProperty("storeFile")}")
            storePassword = signing.getProperty("storePassword")
            keyAlias = signing.getProperty("keyAlias")
            keyPassword = signing.getProperty("keyPassword")
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.findByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    sourceSets["main"].kotlin.directories += if (hasLive2D) "src/live2d/kotlin" else "src/nolive2d/kotlin"
    if (hasLive2D) {
        sourceSets["main"].java.directories += live2dFramework.path
        sourceSets["main"].assets.directories += File(live2dSdk, "Framework/framework/src/main/assets").path // its shaders
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }

    testOptions {
        unitTests.isIncludeAndroidResources = true
        unitTests.all { it.systemProperty("robolectric.pixelCopyRenderMode", "hardware") }
    }
}

kotlin {
    jvmToolchain(21)
    compilerOptions {
        allWarningsAsErrors.set(true)
    }
}

dependencies {
    implementation(project(":domain"))
    implementation(libs.core.ktx)
    implementation(libs.activity.compose)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.lifecycle.process)
    implementation(libs.lifecycle.viewmodel.compose)
    implementation(libs.work.runtime)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.compose.material3)
    debugImplementation(libs.compose.ui.tooling)
    debugImplementation(libs.compose.ui.test.manifest)
    implementation(libs.coroutines.android)
    implementation(libs.okhttp)
    if (hasLive2D) implementation(files(live2dCore))

    testImplementation(libs.junit4)
    testImplementation(libs.androidx.test.ext)
    testImplementation(libs.robolectric)
    testImplementation(libs.roborazzi)
    testImplementation(libs.roborazzi.compose)
    testImplementation(libs.roborazzi.rule)
    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.compose.ui.test.junit4)
    testImplementation(libs.coroutines.test)
    testImplementation(libs.okhttp.mockwebserver)
}
