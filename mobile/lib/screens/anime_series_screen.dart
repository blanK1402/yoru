import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api/models.dart';
import '../state/device_library.dart';
import '../state/session.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/yoru_ui.dart';
import 'anime_download_sheet.dart';
import 'player_screen.dart';

/// A series, laid out after Crunchyroll: its poster over a blurred copy of itself, one button to
/// carry on watching, and the episodes. The rest is out of the way: the menu of the top bar
/// (download what is missing, keep episodes on the phone), a tap on a missing episode (download it)
/// and a long press on one that is here (keep it on the phone, or take it off).
class AnimeSeriesScreen extends StatefulWidget {
  const AnimeSeriesScreen({super.key, required this.seriesId, required this.title});

  final int seriesId;
  final String title;

  @override
  State<AnimeSeriesScreen> createState() => _AnimeSeriesScreenState();
}

class _AnimeSeriesScreenState extends State<AnimeSeriesScreen> {
  final _loader = GlobalKey<LoaderState<AnimeSeries>>();
  AnimeSeries? _series;
  String? _season;
  bool _fullText = false;

  bool get _manages => context.read<Session>().user?.isAdmin ?? false;

  Future<void> _reload() async => _loader.currentState?.reload(quiet: true);

  PlayRequest _requestOf(LibraryEpisode episode) =>
      PlayRequest(kind: 'local', id: episode.id!, title: 'Episodio ${episode.code} · ${episode.title}', subtitle: widget.title);

  Future<void> _play(LibraryEpisode episode) async {
    await openPlayer(context, _requestOf(episode));
    await _reload();
  }

  /// The episodes that are on the server and not on the phone yet.
  List<LibraryEpisode> _notOnPhone(AnimeSeries series) {
    final device = context.read<DeviceLibrary>();
    return series.episodes.where((e) => e.playable && device.find(_requestOf(e).key) == null).toList();
  }

  Future<void> _downloadMissing(AnimeSeries series) async {
    final card = series.card;
    final owned = series.episodes.where((e) => e.status != 'missing' && e.number != null).map((e) => e.number!).toSet();
    final queued = await showAnimeDownloadSheet(
      context,
      AnimeTitle(animeId: card.animeId!, title: card.title, cover: series.coverUrl),
      owned: owned,
    );
    if (queued) await _reload();
  }

  Future<void> _keep(List<LibraryEpisode> episodes) async {
    final session = context.read<Session>();
    final device = context.read<DeviceLibrary>();
    for (final episode in episodes) {
      final request = _requestOf(episode);
      await device.add(
        key: request.key,
        kind: request.kind,
        url: session.api.url(request.filePath),
        title: request.title,
        subtitle: request.subtitle,
        thumbnail: session.api.url('/local-videos/${episode.id}/thumbnail'),
        extension: 'mkv',
      );
    }
    if (mounted) {
      showMessage(context, episodes.length == 1 ? 'Guardando en el móvil: ${_requestOf(episodes.first).title}' : 'Guardando ${episodes.length} episodios en el móvil');
    }
  }

  /// The menu of the top bar: what used to be buttons under the title.
  Future<void> _menu(AnimeSeries series) async {
    final missing = series.episodes.where((e) => e.status == 'missing').length;
    final toKeep = _notOnPhone(series);
    await showActions(
      context,
      title: series.card.title,
      actions: [
        if (_manages && series.card.animeId != null && missing > 0)
          SheetAction(
            icon: Icons.cloud_download_outlined,
            label: 'Descargar los que faltan',
            detail: '$missing ${missing == 1 ? 'episodio no está' : 'episodios no están'} en el servidor',
            color: Palette.busy,
            onTap: () => _downloadMissing(series),
          ),
        if (_manages && toKeep.isNotEmpty)
          SheetAction(
            icon: Icons.download_for_offline_outlined,
            label: 'Guardar en el móvil',
            detail: 'Elige qué episodios ver sin conexión',
            onTap: () => _pickToKeep(toKeep),
          ),
      ],
    );
  }

  Future<void> _pickToKeep(List<LibraryEpisode> episodes) async {
    final chosen = await showModalBottomSheet<List<LibraryEpisode>>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: Palette.surface,
      builder: (_) => FractionallySizedBox(heightFactor: 0.8, child: _KeepSheet(episodes: episodes)),
    );
    if (chosen != null && chosen.isNotEmpty) await _keep(chosen);
  }

  /// A long press on an episode that is on the server: keep it on the phone, or take it off.
  Future<void> _episodeActions(LibraryEpisode episode) async {
    if (!_manages || !episode.playable) return;
    final device = context.read<DeviceLibrary>();
    final kept = device.find(_requestOf(episode).key);
    await showActions(
      context,
      title: 'Episodio ${episode.code} · ${episode.title}',
      actions: [
        SheetAction(icon: Icons.play_arrow_rounded, label: 'Reproducir', onTap: () => _play(episode)),
        if (kept == null || kept.status == 'failed')
          SheetAction(
            icon: Icons.download_for_offline_outlined,
            label: kept == null ? 'Guardar en el móvil' : 'Volver a guardar en el móvil',
            onTap: () => _keep([episode]),
          )
        else
          SheetAction(
            icon: Icons.delete_outline,
            label: kept.done ? 'Quitar del móvil' : 'Dejar de guardarlo',
            danger: true,
            onTap: () async {
              if (await confirm(context, kept.done ? 'Quitar del móvil' : 'Cancelar la descarga', body: kept.title, action: 'Quitar', danger: true)) {
                await device.remove(kept);
              }
            },
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final api = context.read<Session>().api;
    final series = _series;
    final hasMenu = _manages &&
        series != null &&
        ((series.card.animeId != null && series.episodes.any((e) => e.status == 'missing')) || _notOnPhone(series).isNotEmpty);
    return Scaffold(
      extendBodyBehindAppBar: true,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        leading: Padding(
          padding: const EdgeInsets.only(left: 8),
          child: RoundIconButton(icon: Icons.arrow_back, tooltip: 'Volver', onPressed: () => Navigator.maybePop(context)),
        ),
        actions: [
          if (hasMenu) RoundIconButton(icon: Icons.more_vert, tooltip: 'Más opciones', onPressed: () => _menu(series)),
          const SizedBox(width: 8),
        ],
      ),
      body: Loader<AnimeSeries>(
        key: _loader,
        load: () async {
          final series = AnimeSeries.fromJson(await api.get('/anime-library/${widget.seriesId}') as Map<String, dynamic>);
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) setState(() => _series = series);
          });
          return series;
        },
        builder: (context, series, reload) {
          context.watch<DeviceLibrary>();
          final card = series.card;
          final season = _season ?? (series.seasons.isEmpty ? '' : series.seasons.first);
          final episodes = series.seasons.length > 1 ? series.episodes.where((e) => e.directory == season).toList() : series.episodes;
          final playable = series.episodes.where((e) => e.playable).toList();
          final resume = card.resume == null ? null : series.episodes.where((e) => e.id == card.resume!.videoId && e.playable).firstOrNull;
          final next = resume ?? playable.firstOrNull;
          final poster = card.hasPoster ? api.url('/anime-library/${card.id}/poster') : null;
          return ListView(
            padding: EdgeInsets.zero,
            physics: const AlwaysScrollableScrollPhysics(),
            children: [
              _Hero(poster: poster),
              Transform.translate(
                offset: const Offset(0, -36),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(card.title, style: const TextStyle(fontFamily: Fonts.display, fontSize: 26, fontWeight: FontWeight.w700, height: 1.12)),
                      if (card.nativeTitle != null)
                        Padding(
                          padding: const EdgeInsets.only(top: 6),
                          child: Text(card.nativeTitle!, style: const TextStyle(fontSize: 13, color: Palette.textMuted)),
                        ),
                      const SizedBox(height: 8),
                      Text(
                        [
                          ?card.year?.toString(),
                          ?card.format,
                          '${card.totalEpisodes ?? card.episodeCount} ep.',
                          ?statusLabel(card.status),
                        ].join(' · '),
                        style: const TextStyle(fontSize: 13, color: Palette.textMuted),
                      ),
                      if (card.genres.isNotEmpty)
                        Text(card.genres.take(4).join(' · '), style: const TextStyle(fontSize: 13, color: Palette.textMuted)),
                      const SizedBox(height: 18),
                      if (next != null)
                        FilledButton.icon(
                          onPressed: () => _play(next),
                          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50), textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                          icon: const Icon(Icons.play_arrow_rounded, size: 26),
                          label: Text(_playLabel(card, next)),
                        )
                      else
                        const Text('Aún no hay episodios en el servidor.', style: TextStyle(color: Palette.textMuted)),
                      if (card.episodeCount > 0) ...[
                        const SizedBox(height: 14),
                        Row(children: [
                          Expanded(child: ThinBar(card.watchedCount / card.episodeCount, height: 4, radius: 2)),
                          const SizedBox(width: 10),
                          Text('${card.watchedCount} de ${card.episodeCount} vistos', style: const TextStyle(fontSize: 12, color: Palette.textMuted)),
                        ]),
                      ],
                      if (series.description != null && series.description!.trim().isNotEmpty) ...[
                        const SizedBox(height: 16),
                        GestureDetector(
                          onTap: () => setState(() => _fullText = !_fullText),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                series.description!.trim(),
                                maxLines: _fullText ? null : 3,
                                overflow: _fullText ? null : TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 14, height: 1.5, color: Color(0xFFC9D1E4)),
                              ),
                              Padding(
                                padding: const EdgeInsets.only(top: 4),
                                child: Text(_fullText ? 'Menos' : 'Más',
                                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Palette.accentInk)),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
              const Divider(height: 1),
              Heading(
                'Episodios',
                padding: const EdgeInsets.fromLTRB(20, 16, 12, 6),
                trailing: series.seasons.length > 1
                    ? _SeasonPicker(seasons: series.seasons, value: season, onChanged: (value) => setState(() => _season = value))
                    : Text('${episodes.length}', style: const TextStyle(color: Palette.textMuted)),
              ),
              for (final episode in episodes)
                _EpisodeRow(
                  episode: episode,
                  kept: episode.playable ? context.read<DeviceLibrary>().find(_requestOf(episode).key) : null,
                  thumbnail: episode.playable ? api.url('/local-videos/${episode.id}/thumbnail') : null,
                  onTap: episode.playable
                      ? () => _play(episode)
                      : (_manages && card.animeId != null && episode.status == 'missing' ? () => _downloadMissing(series) : null),
                  onLongPress: _manages && episode.playable ? () => _episodeActions(episode) : null,
                ),
              const SizedBox(height: 32),
            ],
          );
        },
      ),
    );
  }

  String _playLabel(AnimeSeriesCard card, LibraryEpisode next) {
    final resume = card.resume;
    if (resume != null && resume.videoId == next.id && resume.started) {
      return 'Seguir con E${next.code} · ${timeLeft(resume.secondsLeft).toLowerCase()}';
    }
    if (card.finished) return 'Volver a ver E${next.code}';
    return 'Ver E${next.code}';
  }
}

/// The top of the page: the poster over a blurred, darkened copy of itself.
class _Hero extends StatelessWidget {
  const _Hero({required this.poster});

  final String? poster;

  @override
  Widget build(BuildContext context) {
    final top = MediaQuery.paddingOf(context).top;
    return SizedBox(
      height: 320 + top,
      child: Stack(
        fit: StackFit.expand,
        children: [
          ImageFiltered(
            imageFilter: ImageFilter.blur(sigmaX: 22, sigmaY: 22),
            child: NetImage(poster, icon: Icons.movie_outlined),
          ),
          DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  Palette.bg.withValues(alpha: 0.6),
                  Palette.bg.withValues(alpha: 0.25),
                  Palette.bg.withValues(alpha: 0.35),
                  Palette.bg.withValues(alpha: 0.92),
                  Palette.bg,
                ],
                stops: const [0, 0.28, 0.55, 0.86, 1],
              ),
            ),
          ),
          Positioned(
            top: top + 48,
            left: 0,
            right: 0,
            child: Center(
              child: Container(
                width: 150,
                height: 225,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(12),
                  boxShadow: const [BoxShadow(color: Color(0x73000000), blurRadius: 40, offset: Offset(0, 18))],
                ),
                child: ClipRRect(borderRadius: BorderRadius.circular(12), child: NetImage(poster, icon: Icons.movie_outlined)),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SeasonPicker extends StatelessWidget {
  const _SeasonPicker({required this.seasons, required this.value, required this.onChanged});

  final List<String> seasons;
  final String value;
  final ValueChanged<String> onChanged;

  static String _name(String season) => season.isEmpty ? 'Principal' : season;

  @override
  Widget build(BuildContext context) => PopupMenuButton<String>(
        tooltip: 'Temporada',
        initialValue: value,
        onSelected: onChanged,
        color: Palette.surface2,
        itemBuilder: (_) => [for (final season in seasons) PopupMenuItem(value: season, child: Text(_name(season)))],
        child: Container(
          height: 36,
          padding: const EdgeInsets.only(left: 12, right: 8),
          decoration: BoxDecoration(color: Palette.surface, border: Border.all(color: Palette.line), borderRadius: BorderRadius.circular(18)),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 150),
              child: Text(_name(value), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500)),
            ),
            const SizedBox(width: 4),
            const Icon(Icons.expand_more, size: 18),
          ]),
        ),
      );
}

/// An episode: its picture with the length and how much was seen, its number, its title and its
/// state, with no buttons of its own.
class _EpisodeRow extends StatelessWidget {
  const _EpisodeRow({required this.episode, required this.kept, required this.thumbnail, this.onTap, this.onLongPress});

  final LibraryEpisode episode;
  final DeviceItem? kept;
  final String? thumbnail;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;

  @override
  Widget build(BuildContext context) {
    final playable = episode.playable;
    final started = playable && !episode.watched && episode.position > 0 && episode.duration > 0;
    final (String note, Color ink) = switch (episode.status) {
      'missing' => (onTap == null ? 'No está en el servidor' : 'No está en el servidor · toca para descargarlo', Palette.textMuted),
      'pending' => ('Preparando…', Palette.textMuted),
      'failed' => ('No se pudo leer', Palette.danger),
      _ when episode.watched => ('✓ Visto', Palette.success),
      _ when started => (timeLeft(episode.duration - episode.position), Palette.accentInk),
      _ => (formatDuration(episode.duration), Palette.textMuted),
    };
    final phone = kept;
    return InkWell(
      onTap: onTap,
      onLongPress: onLongPress,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 10, 16, 10),
        child: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: SizedBox(
                width: 132,
                height: 74,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    if (playable)
                      NetImage(thumbnail, icon: Icons.movie_outlined)
                    else
                      Container(
                        color: Palette.surface,
                        alignment: Alignment.center,
                        child: Icon(episode.status == 'missing' ? Icons.cloud_off_outlined : Icons.hourglass_empty, color: Palette.textMuted),
                      ),
                    if (playable && episode.duration > 0)
                      Positioned(
                        right: 6,
                        bottom: 8,
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                          decoration: BoxDecoration(color: Palette.bg.withValues(alpha: 0.8), borderRadius: BorderRadius.circular(4)),
                          child: Text(formatDuration(episode.duration), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600)),
                        ),
                      ),
                    if (playable && (episode.watched || started))
                      Positioned(
                        left: 0,
                        right: 0,
                        bottom: 0,
                        child: ThinBar(episode.watched ? 1 : episode.position / episode.duration),
                      ),
                  ],
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(children: [
                    Text('E${episode.code}',
                        style: const TextStyle(fontFamily: Fonts.display, fontSize: 13, fontWeight: FontWeight.w700, color: Palette.accentInk)),
                    if (episode.isNew) ...[const SizedBox(width: 6), const Badge2('Nuevo')],
                  ]),
                  const SizedBox(height: 2),
                  Text(episode.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: playable ? Palette.text : Palette.textMuted)),
                  const SizedBox(height: 3),
                  Text(note, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: ink)),
                  if (phone != null) ...[const SizedBox(height: 3), _PhoneState(item: phone)],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Where an episode stands on the phone, in one small line.
class _PhoneState extends StatelessWidget {
  const _PhoneState({required this.item});

  final DeviceItem item;

  @override
  Widget build(BuildContext context) {
    final (IconData icon, String text, Color color) = switch (item.status) {
      'done' => (Icons.offline_pin, 'En el móvil', Palette.success),
      'failed' => (Icons.error_outline, 'No se guardó en el móvil', Palette.danger),
      'paused' => (Icons.pause_circle_outline, 'En pausa en el móvil', Palette.textMuted),
      _ => (Icons.downloading, 'Guardando · ${(item.progress * 100).toStringAsFixed(0)} %', Palette.accentInk),
    };
    return Row(children: [
      Icon(icon, size: 14, color: color),
      const SizedBox(width: 4),
      Flexible(child: Text(text, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: color))),
    ]);
  }
}

/// Picks which episodes to keep on the phone; those not watched yet come chosen.
class _KeepSheet extends StatefulWidget {
  const _KeepSheet({required this.episodes});

  final List<LibraryEpisode> episodes;

  @override
  State<_KeepSheet> createState() => _KeepSheetState();
}

class _KeepSheetState extends State<_KeepSheet> {
  late final Set<int> _chosen = {for (final e in widget.episodes) if (!e.watched) e.id!};

  @override
  Widget build(BuildContext context) {
    final episodes = widget.episodes;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, 4),
          child: Text('Guardar en el móvil', style: TextStyle(fontFamily: Fonts.display, fontSize: 18, fontWeight: FontWeight.w700)),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            Text('  ${_chosen.length} de ${episodes.length}', style: const TextStyle(color: Palette.textMuted)),
            const Spacer(),
            TextButton(onPressed: () => setState(() => _chosen.addAll(episodes.map((e) => e.id!))), child: const Text('Todos')),
            TextButton(onPressed: () => setState(_chosen.clear), child: const Text('Ninguno')),
          ]),
        ),
        Expanded(
          child: ListView(
            children: [
              for (final episode in episodes)
                CheckboxListTile(
                  value: _chosen.contains(episode.id),
                  onChanged: (value) => setState(() => value! ? _chosen.add(episode.id!) : _chosen.remove(episode.id)),
                  title: Text('E${episode.code}  ${episode.title}', maxLines: 1, overflow: TextOverflow.ellipsis),
                  subtitle: Text(episode.watched ? 'Visto' : formatDuration(episode.duration), style: const TextStyle(fontSize: 12, color: Palette.textMuted)),
                  controlAffinity: ListTileControlAffinity.leading,
                ),
            ],
          ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: FilledButton.icon(
              onPressed: _chosen.isEmpty ? null : () => Navigator.pop(context, episodes.where((e) => _chosen.contains(e.id)).toList()),
              style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
              icon: const Icon(Icons.download_for_offline_outlined),
              label: Text('Guardar ${_chosen.length}'),
            ),
          ),
        ),
      ],
    );
  }
}
