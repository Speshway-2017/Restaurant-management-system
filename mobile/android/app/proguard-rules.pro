# Razorpay Flutter SDK ProGuard / R8 Rules
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
-keepattributes *Annotation*
-dontwarn com.razorpay.**
-keep class com.razorpay.** {*;}
-optimizations !method/inlining/*
-keepclasseswithmembers class * {
  public void onPaymentSuccess(java.lang.String);
}
-keepclasseswithmembers class * {
  public void onPaymentError(int, java.lang.String);
}
