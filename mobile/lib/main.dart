import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'firebase_options.dart';
import 'core/theme/app_theme.dart';
import 'providers/auth_provider.dart';
import 'providers/tables_provider.dart';
import 'providers/orders_provider.dart';
import 'screens/splash/splash_screen.dart';
import 'screens/main/main_navigation_screen.dart';
import 'screens/onboarding/onboarding_screen.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const FlavoraWaiterApp());
  _initFirebaseAsync();
}

Future<void> _initFirebaseAsync() async {
  try {
    await Firebase.initializeApp(
      options: DefaultFirebaseOptions.currentPlatform,
    );

    final messaging = FirebaseMessaging.instance;
    final settings = await messaging.requestPermission(
      alert: true,
      badge: true,
      sound: true,
      provisional: false,
    );
    debugPrint('Firebase Notification Permission status: ${settings.authorizationStatus}');
  } catch (e) {
    debugPrint('Firebase initialization notice: $e');
  }
}

class FlavoraWaiterApp extends StatefulWidget {
  const FlavoraWaiterApp({super.key});

  @override
  State<FlavoraWaiterApp> createState() => _FlavoraWaiterAppState();
}

class _FlavoraWaiterAppState extends State<FlavoraWaiterApp> {
  bool _splashCompleted = false;

  void _handleSplashCompleted() {
    if (mounted) {
      setState(() {
        _splashCompleted = true;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider(create: (_) => AuthProvider()),
        ChangeNotifierProvider(create: (_) => TablesProvider()),
        ChangeNotifierProvider(create: (_) => OrdersProvider()),
      ],
      child: Consumer<AuthProvider>(
        builder: (context, auth, _) {
          return MaterialApp(
            title: 'Flavora Kitchen - Waiter Mobile',
            debugShowCheckedModeBanner: false,
            theme: AppTheme.lightTheme,
            home: _buildHome(auth),
          );
        },
      ),
    );
  }

  Widget _buildHome(AuthProvider auth) {
    if (!_splashCompleted || auth.status == AuthStatus.uninitialized) {
      return SplashScreen(
        onComplete: _handleSplashCompleted,
      );
    }

    if (auth.isAuthenticated || auth.isGuestMode) {
      return const MainNavigationScreen();
    }

    return const OnboardingScreen();
  }
}
