import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../state/session.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/yoru_mark.dart';
import '../widgets/yoru_ui.dart';
import 'anime_series_screen.dart';
import 'player_screen.dart';

/// Which series the library shows.
enum AnimeFilter {
  all('Todas'),
  fresh('Con nuevos'),
  unfinished('Sin terminar'),
  complete('Completas');

  const AnimeFilter(this.label);
  final String label;

  bool matches(AnimeSeriesCard card) => switch (this) {
        AnimeFilter.all => true,
        AnimeFilter.fresh => card.newCount > 0,
        AnimeFilter.unfinished => card.episodeCount > 0 && !card.finished,
        AnimeFilter.complete => card.complete,
      };
}

/// The anime library, laid out after Crunchyroll: what this account was watching, to carry on with
/// one tap, then every series as a poster, with a filter and a search that opens from the top bar.
class AnimeLibraryScreen extends StatefulWidget {
  const AnimeLibraryScreen({super.key});

  @override
  State<AnimeLibraryScreen> createState() => _AnimeLibraryScreenState();
}

class _AnimeLibraryScreenState extends State<AnimeLibraryScreen> {
  static const _filterKey = 'anime.filter';
  final _search = TextEditingController();
  bool _searching = false;
  String _query = '';
  AnimeFilter _filter = AnimeFilter.all;

  @override
  void initState() {
    super.initState();
    SharedPreferences.getInstance().then((prefs) {
      final saved = prefs.getString(_filterKey);
      final filter = AnimeFilter.values.where((value) => value.name == saved).firstOrNull;
      if (filter != null && mounted) setState(() => _filter = filter);
    });
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _setFilter(AnimeFilter filter) async {
    setState(() => _filter = filter);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_filterKey, filter.name);
  }

  void _toggleSearch() => setState(() {
        _searching = !_searching;
        if (!_searching) {
          _search.clear();
          _query = '';
        }
      });

  @override
  Widget build(BuildContext context) {
    final api = context.read<Session>().api;
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 16,
        title: _searching
            ? TextField(
                controller: _search,
                autofocus: true,
                decoration: const InputDecoration(hintText: 'Buscar en la biblioteca', isDense: true),
                onChanged: (value) => setState(() => _query = value.trim().toLowerCase()),
              )
            : const Row(children: [YoruMark(size: 30), SizedBox(width: 10), Text('Biblioteca')]),
        actions: [
          IconButton(
            tooltip: _searching ? 'Cerrar la búsqueda' : 'Buscar en la biblioteca',
            icon: Icon(_searching ? Icons.close : Icons.search),
            onPressed: _toggleSearch,
          ),
          const SizedBox(width: 4),
        ],
      ),
      body: Loader<List<AnimeSeriesCard>>(
        load: () async {
          final list = await api.get('/anime-library') as List;
          return list.map((item) => AnimeSeriesCard.fromJson(item as Map<String, dynamic>)).toList();
        },
        builder: (context, cards, reload) {
          final searching = _query.isNotEmpty;
          final watching = searching
              ? const <AnimeSeriesCard>[]
              : (cards.where((card) => card.resume != null && card.lastWatchedAt != null && !card.finished).toList()
                ..sort((a, b) => b.lastWatchedAt!.compareTo(a.lastWatchedAt!)));
          final shown = cards
              .where((card) => searching || _filter.matches(card))
              .where((card) =>
                  !searching || card.title.toLowerCase().contains(_query) || (card.nativeTitle ?? '').toLowerCase().contains(_query))
              .toList();
          Future<void> openSeries(AnimeSeriesCard card) async {
            await Navigator.of(context).push(MaterialPageRoute(builder: (_) => AnimeSeriesScreen(seriesId: card.id, title: card.title)));
            await reload();
          }

          return CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [
              if (watching.isNotEmpty) ...[
                const SliverToBoxAdapter(child: Heading('Seguir viendo', padding: EdgeInsets.fromLTRB(16, 8, 8, 10))),
                SliverToBoxAdapter(
                  child: SizedBox(
                    height: 206,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      itemCount: watching.length,
                      separatorBuilder: (_, _) => const SizedBox(width: 12),
                      itemBuilder: (context, index) => _ContinueCard(
                        card: watching[index],
                        api: api,
                        onPlay: () async {
                          final card = watching[index];
                          final resume = card.resume!;
                          await openPlayer(
                            context,
                            PlayRequest(kind: 'local', id: resume.videoId, title: 'Episodio ${resume.code} · ${resume.title}', subtitle: card.title),
                          );
                          await reload();
                        },
                        onOpen: () => openSeries(watching[index]),
                      ),
                    ),
                  ),
                ),
              ],
              SliverToBoxAdapter(
                child: Heading(
                  searching ? 'Resultados' : 'Mis series',
                  padding: EdgeInsets.fromLTRB(16, watching.isEmpty ? 8 : 24, 16, 10),
                  trailing: Text('${shown.length} ${shown.length == 1 ? 'serie' : 'series'}', style: const TextStyle(fontSize: 13, color: Palette.textMuted)),
                ),
              ),
              if (!searching)
                SliverToBoxAdapter(
                  child: SizedBox(
                    height: 50,
                    child: ListView(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
                      children: [
                        for (final filter in AnimeFilter.values)
                          Padding(
                            padding: const EdgeInsets.only(right: 8),
                            child: ChoiceChip(
                              label: Text(filter.label),
                              selected: _filter == filter,
                              showCheckmark: false,
                              shape: const StadiumBorder(),
                              onSelected: (_) => _setFilter(filter),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              if (shown.isEmpty)
                SliverToBoxAdapter(
                  child: CenteredMessage(
                    searching
                        ? 'Ninguna serie se llama así.'
                        : _filter == AnimeFilter.all
                            ? 'Aún no hay series.'
                            : 'No hay series ${_filter.label.toLowerCase()}.',
                    icon: Icons.movie_outlined,
                  ),
                )
              else
                SliverPadding(
                  padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
                  sliver: SliverGrid(
                    gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                      maxCrossAxisExtent: 140,
                      childAspectRatio: 0.47,
                      mainAxisSpacing: 14,
                      crossAxisSpacing: 10,
                    ),
                    delegate: SliverChildBuilderDelegate(
                      (context, index) => _SeriesTile(card: shown[index], api: api, onTap: () => openSeries(shown[index])),
                      childCount: shown.length,
                    ),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}

/// A series this account is watching: the episode to carry on with, wide, with how much is left.
/// A tap plays it where it was left; a long press opens the series.
class _ContinueCard extends StatelessWidget {
  const _ContinueCard({required this.card, required this.api, required this.onPlay, required this.onOpen});

  final AnimeSeriesCard card;
  final Api api;
  final VoidCallback onPlay;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final resume = card.resume!;
    return SizedBox(
      width: 264,
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onPlay,
        onLongPress: onOpen,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: SizedBox(
                height: 148,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    NetImage(api.url('/local-videos/${resume.videoId}/thumbnail'), icon: Icons.movie_outlined),
                    Center(
                      child: Container(
                        width: 48,
                        height: 48,
                        decoration: BoxDecoration(color: Palette.bg.withValues(alpha: 0.72), shape: BoxShape.circle),
                        child: const Icon(Icons.play_arrow_rounded, color: Palette.accent, size: 30),
                      ),
                    ),
                    Positioned(
                      right: 8,
                      bottom: 10,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        decoration: BoxDecoration(color: Palette.bg.withValues(alpha: 0.8), borderRadius: BorderRadius.circular(4)),
                        child: Text(resume.started ? timeLeft(resume.secondsLeft) : 'Empezar',
                            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                      ),
                    ),
                    Positioned(left: 0, right: 0, bottom: 0, child: ThinBar(resume.progress, height: 4)),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 8),
            Text(card.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: Palette.textMuted)),
            const SizedBox(height: 2),
            Text.rich(
              TextSpan(children: [
                TextSpan(text: 'E${resume.code}', style: const TextStyle(color: Palette.accentInk)),
                TextSpan(text: ' · ${resume.title}'),
              ]),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
            ),
          ],
        ),
      ),
    );
  }
}

/// A series as a poster: new episodes on top, a check when it was all watched, and how much was.
class _SeriesTile extends StatelessWidget {
  const _SeriesTile({required this.card, required this.api, required this.onTap});

  final AnimeSeriesCard card;
  final Api api;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final total = card.totalEpisodes ?? card.episodeCount;
    return InkWell(
      borderRadius: BorderRadius.circular(10),
      onTap: onTap,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          AspectRatio(
            aspectRatio: 2 / 3,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: Stack(
                fit: StackFit.expand,
                children: [
                  NetImage(card.hasPoster ? api.url('/anime-library/${card.id}/poster') : null, icon: Icons.movie_outlined),
                  if (card.newCount > 0)
                    Positioned(left: 6, top: 6, child: Badge2('${card.newCount} ${card.newCount == 1 ? 'nuevo' : 'nuevos'}')),
                  if (card.finished)
                    Positioned(
                      right: 6,
                      top: 6,
                      child: Container(
                        width: 22,
                        height: 22,
                        decoration: BoxDecoration(color: Palette.bg.withValues(alpha: 0.8), shape: BoxShape.circle),
                        child: const Icon(Icons.check_rounded, size: 15, color: Palette.success, semanticLabel: 'Vista'),
                      ),
                    ),
                  if (card.episodeCount > 0)
                    Positioned(left: 0, right: 0, bottom: 0, child: ThinBar(card.watchedCount / card.episodeCount)),
                ],
              ),
            ),
          ),
          const SizedBox(height: 6),
          Text(card.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, height: 1.25)),
          Text(
            total > card.episodeCount ? '${card.episodeCount}/$total ep.' : '${card.episodeCount} ep.',
            style: const TextStyle(fontSize: 12, color: Palette.textMuted),
          ),
        ],
      ),
    );
  }
}
