# kotlinx.serialization: keep generated serializers for the domain model and persisted state.
-keepattributes *Annotation*, InnerClasses
-keepclassmembers class app.repodigest.** {
    *** Companion;
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class app.repodigest.**$$serializer { *; }
# Live2D Cubism Core is reached through JNI.
-keep class com.live2d.sdk.cubism.core.** { *; }
