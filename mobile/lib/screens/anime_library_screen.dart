import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/models.dart';
import '../state/session.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'anime_series_screen.dart';

/// Which series the library shows: all of them, the ones with episodes on the server, or the ones
/// with every episode there.
enum AnimeFilter {
  all('Todas'),
  downloaded('Descargadas'),
  complete('Completas');

  const AnimeFilter(this.label);
  final String label;

  bool matches(AnimeSeriesCard card) => switch (this) {
        AnimeFilter.all => true,
        AnimeFilter.downloaded => card.episodeCount > 0,
        AnimeFilter.complete =>
          card.episodeCount > 0 && card.totalEpisodes != null && card.episodeCount >= card.totalEpisodes!,
      };
}

/// The anime library: every series on the server, with its poster and how much was watched.
class AnimeLibraryScreen extends StatefulWidget {
  const AnimeLibraryScreen({super.key});

  @override
  State<AnimeLibraryScreen> createState() => _AnimeLibraryScreenState();
}

class _AnimeLibraryScreenState extends State<AnimeLibraryScreen> {
  static const _filterKey = 'anime.filter';
  String _query = '';
  AnimeFilter _filter = AnimeFilter.all;

  @override
  void initState() {
    super.initState();
    // The filter chosen last time.
    SharedPreferences.getInstance().then((prefs) {
      final saved = prefs.getString(_filterKey);
      final filter = AnimeFilter.values.where((value) => value.name == saved).firstOrNull;
      if (filter != null && mounted) setState(() => _filter = filter);
    });
  }

  Future<void> _setFilter(AnimeFilter filter) async {
    setState(() => _filter = filter);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_filterKey, filter.name);
  }

  @override
  Widget build(BuildContext context) {
    final api = context.read<Session>().api;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Anime'),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(108),
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                child: TextField(
                  decoration: const InputDecoration(hintText: 'Buscar en la biblioteca', prefixIcon: Icon(Icons.search)),
                  onChanged: (value) => setState(() => _query = value.trim().toLowerCase()),
                ),
              ),
              SizedBox(
                height: 48,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                  children: [
                    for (final filter in AnimeFilter.values)
                      Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: ChoiceChip(
                          label: Text(filter.label),
                          selected: _filter == filter,
                          onSelected: (_) => _setFilter(filter),
                        ),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
      body: Loader<List<AnimeSeriesCard>>(
        load: () async {
          final list = await api.get('/anime-library') as List;
          return list.map((item) => AnimeSeriesCard.fromJson(item as Map<String, dynamic>)).toList();
        },
        builder: (context, cards, reload) {
          final shown = cards
              .where((card) => _filter.matches(card))
              .where((card) =>
                  _query.isEmpty ||
                  card.title.toLowerCase().contains(_query) ||
                  (card.nativeTitle ?? '').toLowerCase().contains(_query))
              .toList();
          if (shown.isEmpty) {
            final message = _filter == AnimeFilter.all ? 'No hay series.' : 'No hay series ${_filter.label.toLowerCase()}.';
            return ListView(children: [const SizedBox(height: 120), CenteredMessage(message, icon: Icons.movie_outlined)]);
          }
          return GridView.builder(
            padding: const EdgeInsets.all(16),
            physics: const AlwaysScrollableScrollPhysics(),
            gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
              maxCrossAxisExtent: 180,
              childAspectRatio: 0.56,
              mainAxisSpacing: 16,
              crossAxisSpacing: 12,
            ),
            itemCount: shown.length,
            itemBuilder: (context, index) {
              final card = shown[index];
              final total = card.totalEpisodes ?? card.episodeCount;
              return InkWell(
                borderRadius: BorderRadius.circular(12),
                onTap: () async {
                  await Navigator.of(context).push(MaterialPageRoute(builder: (_) => AnimeSeriesScreen(seriesId: card.id, title: card.title)));
                  reload();
                },
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(12),
                        child: Stack(
                          fit: StackFit.expand,
                          children: [
                            NetImage(card.hasPoster ? api.url('/anime-library/${card.id}/poster') : null, icon: Icons.movie_outlined),
                            if (card.newCount > 0)
                              Positioned(
                                left: 6,
                                top: 6,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                  decoration: BoxDecoration(color: Palette.accent, borderRadius: BorderRadius.circular(99)),
                                  child: Text('${card.newCount} ${card.newCount == 1 ? 'nuevo' : 'nuevos'}',
                                      style: const TextStyle(fontSize: 11, color: Palette.onAccent, fontWeight: FontWeight.w600)),
                                ),
                              ),
                            if (card.episodeCount > 0)
                              Positioned(
                                left: 0,
                                right: 0,
                                bottom: 0,
                                child: LinearProgressIndicator(value: card.watchedCount / card.episodeCount, minHeight: 3),
                              ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(card.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13)),
                    Text('${card.episodeCount}${total > card.episodeCount ? '/$total' : ''} ep.',
                        style: const TextStyle(fontSize: 12, color: Palette.textMuted)),
                  ],
                ),
              );
            },
          );
        },
      ),
    );
  }
}
