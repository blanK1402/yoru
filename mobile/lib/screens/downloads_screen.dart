import 'package:flutter/material.dart';

import 'anime_downloads_tab.dart';

/// The downloads to the server, for administrators: the anime queue.
class DownloadsScreen extends StatelessWidget {
  const DownloadsScreen({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Descargas')),
        body: const AnimeDownloadsTab(),
      );
}
