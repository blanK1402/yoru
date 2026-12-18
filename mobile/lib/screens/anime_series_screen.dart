import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api/models.dart';
import '../state/session.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/keep_button.dart';
import 'anime_download_sheet.dart';
import 'player_screen.dart';

/// A series: its episodes on the server (to play or keep on the phone), and the ones missing.
/// The accounts that manage the downloads can queue the missing ones on the server.
class AnimeSeriesScreen extends StatefulWidget {
  const AnimeSeriesScreen({super.key, required this.seriesId, required this.title});

  final int seriesId;
  final String title;

  @override
  State<AnimeSeriesScreen> createState() => _AnimeSeriesScreenState();
}

class _AnimeSeriesScreenState extends State<AnimeSeriesScreen> {
  String? _season;
  final _loader = GlobalKey<LoaderState<AnimeSeries>>();

  @override
  Widget build(BuildContext context) {
    final session = context.read<Session>();
    final api = session.api;
    final manages = session.user?.isAdmin ?? false;
    return Scaffold(
      appBar: AppBar(title: Text(widget.title, maxLines: 1, overflow: TextOverflow.ellipsis)),
      body: Loader<AnimeSeries>(
        key: _loader,
        load: () async => AnimeSeries.fromJson(await api.get('/anime-library/${widget.seriesId}') as Map<String, dynamic>),
        builder: (context, series, reload) {
          final card = series.card;
          final season = _season ?? (series.seasons.isEmpty ? '' : series.seasons.first);
          final episodes = series.seasons.length > 1 ? series.episodes.where((e) => e.directory == season).toList() : series.episodes;
          final missing = series.episodes.where((e) => e.status == 'missing').length;
          final owned = series.episodes.where((e) => e.status != 'missing' && e.number != null).map((e) => e.number!).toSet();
          final resume = card.resumeVideoId == null ? null : series.episodes.where((e) => e.id == card.resumeVideoId).firstOrNull;
          return ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            children: [
              Padding(
                padding: const EdgeInsets.all(16),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SizedBox(
                      width: 120,
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(12),
                        child: AspectRatio(
                          aspectRatio: 2 / 3,
                          child: NetImage(card.hasPoster ? api.url('/anime-library/${card.id}/poster') : null, icon: Icons.movie_outlined),
                        ),
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(card.title, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600)),
                          if (card.nativeTitle != null) Text(card.nativeTitle!, style: const TextStyle(color: Palette.textMuted)),
                          const SizedBox(height: 6),
                          Text(
                            [?card.year?.toString(), ?card.format, '${card.watchedCount}/${card.episodeCount} vistos'].join(' · '),
                            style: const TextStyle(color: Palette.textMuted, fontSize: 13),
                          ),
                          const SizedBox(height: 12),
                          if (resume != null && resume.playable)
                            FilledButton.icon(
                              onPressed: () async {
                                await _play(resume);
                                reload();
                              },
                              icon: const Icon(Icons.play_arrow),
                              label: Text('Episodio ${resume.code}'),
                            ),
                          // Only for the episodes still missing: there is no "download more" here.
                          if (manages && card.animeId != null && missing > 0)
                            Padding(
                              padding: const EdgeInsets.only(top: 8),
                              child: OutlinedButton.icon(
                                onPressed: () async {
                                  final queued = await showAnimeDownloadSheet(
                                    context,
                                    AnimeTitle(animeId: card.animeId!, title: card.title, cover: series.coverUrl),
                                    owned: owned,
                                  );
                                  if (queued) reload();
                                },
                                icon: const Icon(Icons.cloud_download_outlined),
                                label: Text('Descargar $missing que faltan'),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              if (series.description != null && series.description!.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Text(series.description!, maxLines: 5, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Palette.textMuted, fontSize: 13)),
                ),
              if (series.seasons.length > 1)
                SizedBox(
                  height: 56,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                    children: [
                      for (final name in series.seasons)
                        Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: ChoiceChip(
                            label: Text(name.isEmpty ? 'Principal' : name),
                            selected: name == season,
                            onSelected: (_) => setState(() => _season = name),
                          ),
                        ),
                    ],
                  ),
                ),
              const SectionTitle('Episodios'),
              for (final episode in episodes) _EpisodeRow(episode: episode, onPlay: () async {
                await _play(episode);
                reload();
              }),
              const SizedBox(height: 24),
            ],
          );
        },
      ),
    );
  }

  Future<void> _play(LibraryEpisode episode) => openPlayer(context, _requestOf(episode));

  PlayRequest _requestOf(LibraryEpisode episode) =>
      PlayRequest(kind: 'local', id: episode.id!, title: 'Episodio ${episode.code} · ${episode.title}', subtitle: widget.title);
}

class _EpisodeRow extends StatelessWidget {
  const _EpisodeRow({required this.episode, required this.onPlay});

  final LibraryEpisode episode;
  final VoidCallback onPlay;

  @override
  Widget build(BuildContext context) {
    final state = context.findAncestorStateOfType<_AnimeSeriesScreenState>()!;
    final api = context.read<Session>().api;
    final duration = formatDuration(episode.duration);
    final playable = episode.playable;
    final String status = switch (episode.status) {
      'missing' => 'No está en el servidor',
      'pending' => 'Preparando…',
      'failed' => 'No se pudo leer',
      _ => duration,
    };
    return ListTile(
      enabled: playable,
      onTap: playable ? onPlay : null,
      leading: SizedBox(
        width: 96,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(8),
          child: AspectRatio(
            aspectRatio: 16 / 9,
            child: Stack(
              fit: StackFit.expand,
              children: [
                NetImage(playable ? api.url('/local-videos/${episode.id}/thumbnail') : null, icon: Icons.movie_outlined),
                if (playable && episode.duration > 0 && episode.position > 0)
                  Positioned(
                    left: 0,
                    right: 0,
                    bottom: 0,
                    child: LinearProgressIndicator(value: (episode.position / episode.duration).clamp(0, 1), minHeight: 3),
                  ),
              ],
            ),
          ),
        ),
      ),
      title: Text('${episode.code}  ${episode.title}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14)),
      subtitle: Row(
        children: [
          if (episode.watched) const Padding(padding: EdgeInsets.only(right: 6), child: Icon(Icons.check_circle, size: 14, color: Palette.success)),
          if (episode.isNew) const Padding(padding: EdgeInsets.only(right: 6), child: StatusChip('Nuevo', color: Palette.accent)),
          Flexible(child: Text(status, style: const TextStyle(fontSize: 12, color: Palette.textMuted))),
        ],
      ),
      trailing: playable
          ? KeepButton(
              request: state._requestOf(episode),
              thumbnail: api.url('/local-videos/${episode.id}/thumbnail'),
              extension: 'mkv',
            )
          : null,
    );
  }
}
