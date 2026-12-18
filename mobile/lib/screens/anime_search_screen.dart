import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../state/session.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'anime_download_sheet.dart';

/// Searches reanime by name and queues episodes of a title on the server.
class AnimeSearchScreen extends StatefulWidget {
  const AnimeSearchScreen({super.key});

  @override
  State<AnimeSearchScreen> createState() => _AnimeSearchScreenState();
}

class _AnimeSearchScreenState extends State<AnimeSearchScreen> {
  final _query = TextEditingController();
  List<AnimeHit>? _results;
  bool _searching = false;
  String? _error;

  Future<void> _search() async {
    final text = _query.text.trim();
    if (text.isEmpty) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _searching = true;
      _error = null;
    });
    try {
      final data = await context.read<Session>().api.get('/anime/search', query: {'q': text}) as Map<String, dynamic>;
      final results = (data['results'] as List).map((item) => AnimeHit.fromJson(item as Map<String, dynamic>)).toList();
      if (mounted) setState(() => _results = results);
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } finally {
      if (mounted) setState(() => _searching = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = context.read<Session>().api;
    final results = _results;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Buscar anime'),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(60),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: TextField(
              controller: _query,
              autofocus: true,
              textInputAction: TextInputAction.search,
              onSubmitted: (_) => _search(),
              decoration: InputDecoration(
                hintText: 'Nombre del anime',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: IconButton(onPressed: _searching ? null : _search, icon: const Icon(Icons.arrow_forward)),
              ),
            ),
          ),
        ),
      ),
      body: _searching
          ? const Center(
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                CircularProgressIndicator(),
                SizedBox(height: 12),
                Text('Buscando en reanime (tarda unos 30 s)…', style: TextStyle(color: Palette.textMuted)),
              ]),
            )
          : _error != null
              ? CenteredMessage(_error!, icon: Icons.error_outline, action: FilledButton(onPressed: _search, child: const Text('Reintentar')))
              : results == null
                  ? const CenteredMessage('Escribe el nombre y busca.', icon: Icons.search)
                  : results.isEmpty
                      ? const CenteredMessage('No se encontró nada.', icon: Icons.search_off)
                      : ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: results.length,
                          separatorBuilder: (_, _) => const SizedBox(height: 12),
                          itemBuilder: (context, index) {
                            final hit = results[index];
                            return InkWell(
                              borderRadius: BorderRadius.circular(12),
                              onTap: () => showAnimeDownloadSheet(
                                context,
                                AnimeTitle(animeId: hit.animeId, title: hit.title, cover: hit.cover, hit: hit),
                              ),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  SizedBox(
                                    width: 80,
                                    child: ClipRRect(
                                      borderRadius: BorderRadius.circular(8),
                                      child: AspectRatio(aspectRatio: 2 / 3, child: NetImage(api.image(hit.cover), icon: Icons.movie_outlined)),
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        Text(hit.title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                                        if (hit.nativeTitle != null) Text(hit.nativeTitle!, style: const TextStyle(fontSize: 12, color: Palette.textMuted)),
                                        const SizedBox(height: 4),
                                        Text(
                                          [
                                            ?hit.year?.toString(),
                                            ?hit.format,
                                            if (hit.episodes != null) '${hit.episodes} ep.',
                                            if (hit.dubbed != null && hit.dubbed! > 0) '${hit.dubbed} doblados',
                                          ].join(' · '),
                                          style: const TextStyle(fontSize: 12, color: Palette.textMuted),
                                        ),
                                        if (hit.description != null)
                                          Padding(
                                            padding: const EdgeInsets.only(top: 4),
                                            child: Text(hit.description!, maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12)),
                                          ),
                                      ],
                                    ),
                                  ),
                                ],
                              ),
                            );
                          },
                        ),
    );
  }
}
