import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../state/session.dart';
import 'anime_library_screen.dart';
import 'device_screen.dart';
import 'discover_screen.dart';
import 'downloads_screen.dart';
import 'settings_screen.dart';

/// The bottom bar. Everyone: Biblioteca and Ajustes. Administrators also get Descubrir, Descargas and En el móvil.
class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    final user = context.watch<Session>().user!;
    final tabs = <({IconData icon, IconData selected, String label, Widget page})>[
      (icon: Icons.video_library_outlined, selected: Icons.video_library, label: 'Biblioteca', page: const AnimeLibraryScreen()),
      if (user.isAdmin)
        (icon: Icons.explore_outlined, selected: Icons.explore, label: 'Descubrir', page: const DiscoverScreen()),
      if (user.isAdmin)
        (icon: Icons.download_outlined, selected: Icons.download, label: 'Descargas', page: const DownloadsScreen()),
      if (user.isAdmin)
        (icon: Icons.phone_android_outlined, selected: Icons.phone_android, label: 'En el móvil', page: const DeviceScreen()),
      (icon: Icons.settings_outlined, selected: Icons.settings, label: 'Ajustes', page: const SettingsScreen()),
    ];
    final index = _index.clamp(0, tabs.length - 1);
    return Scaffold(
      body: IndexedStack(index: index, children: [for (final tab in tabs) tab.page]),
      bottomNavigationBar: NavigationBar(
        selectedIndex: index,
        onDestinationSelected: (value) => setState(() => _index = value),
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        destinations: [
          for (final tab in tabs)
            NavigationDestination(icon: Icon(tab.icon), selectedIcon: Icon(tab.selected), label: tab.label),
        ],
      ),
    );
  }
}
