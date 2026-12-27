plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
}

kotlin {
    jvmToolchain(21)
    compilerOptions {
        allWarningsAsErrors.set(true)
    }
}

dependencies {
    api(libs.serialization.json)
    testImplementation(platform(libs.junit5.bom))
    testImplementation(libs.junit5.jupiter)
    testRuntimeOnly(libs.junit5.launcher)
    testImplementation(libs.kotest.property)
}

tasks.test {
    useJUnitPlatform()
    // Shared fixtures that the TypeScript tests in libs/domain also run, so both sides apply the same rules.
    systemProperty("fixtures", rootProject.file("../../libs/domain/fixtures").absolutePath)
    inputs.dir(rootProject.file("../../libs/domain/fixtures"))
}

tasks.test {
    providers.gradleProperty("dataRepoClone").orNull?.let { systemProperty("dataRepo", rootProject.file(it).absolutePath) }
}
