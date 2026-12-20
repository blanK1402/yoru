import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api/models.dart';
import '../state/download_defaults.dart';
import '../state/session.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// What a download to the server needs of a title: from the search, or from a series of the library.
class AnimeTitle {
  const AnimeTitle({required this.animeId, required this.title, this.cover, this.hit});

  final String animeId;
  final String title;
  final String? cover;

  /// What the search said of it, kept by the library. Null from the library: it keeps what it has.
  final AnimeHit? hit;
}

/// Chooses episodes, audio and quality of a title and queues them on the server.
/// `owned`: episode numbers the server has already, not chosen at first.
Future<bool> showAnimeDownloadSheet(BuildContext context, AnimeTitle title, {Set<int> owned = const {}}) async {
  final queued = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    backgroundColor: Palette.surface,
    builder: (_) => FractionallySizedBox(heightFactor: 0.9, child: _AnimeDownloadSheet(title: title, owned: owned)),
  );
  return queued ?? false;
}

class _AnimeDownloadSheet extends StatefulWidget {
  const _AnimeDownloadSheet({required this.title, required this.owned});

  final AnimeTitle title;
  final Set<int> owned;

  @override
  State<_AnimeDownloadSheet> createState() => _AnimeDownloadSheetState();
}

class _AnimeDownloadSheetState extends State<_AnimeDownloadSheet> {
  List<AnimeEpisode>? _episodes;
  String? _error;
  final _chosen = <int>{};
  String _audio = 'jpn';
  String _quality = '480';
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    DownloadDefaults.load().then((defaults) {
      if (mounted) {
        setState(() {
          _audio = defaults.audio;
          _quality = defaults.quality;
        });
      }
    });
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final api = context.read<Session>().api;
      final data = await api.get('/anime/${Uri.encodeComponent(widget.title.animeId)}/episodes') as Map<String, dynamic>;
      final episodes = (data['episodes'] as List).map((item) => AnimeEpisode.fromJson(item as Map<String, dynamic>)).toList();
      if (!mounted) return;
      setState(() {
        _episodes = episodes;
        _chosen
          ..clear()
          ..addAll(episodes.map((episode) => episode.number).where((number) => !widget.owned.contains(number)));
      });
    } catch (error) {
      if (mounted) setState(() => _error = '$error');
    }
  }

  Future<void> _send() async {
    final title = widget.title;
    final hit = title.hit;
    setState(() => _sending = true);
    final api = context.read<Session>().api;
    final episodes = _chosen.toList()..sort();
    final ok = await runAction(
      context,
      () => api.post('/anime/downloads', {
        'anime_id': title.animeId,
        'title': title.title,
        'episodes': episodes,
        'audio': _audio,
        'quality': _quality,
        'cover': title.cover,
        if (hit != null) ...{
          'native_title': hit.nativeTitle,
          'description': hit.description,
          'genres': hit.genres,
          'year': hit.year,
          'format': hit.format,
          'status': hit.status,
        },
      }),
      done: '${episodes.length} ${episodes.length == 1 ? 'episodio en cola' : 'episodios en cola'}',
    );
    if (!mounted) return;
    setState(() => _sending = false);
    if (ok) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) {
    final episodes = _episodes;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
          child: Text('Descargar en el servidor: ${widget.title.title}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: Wrap(
            spacing: 8,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              const Text('Audio', style: TextStyle(color: Palette.textMuted)),
              for (final (value, label) in [('jpn', 'Japonés'), ('eng', 'Inglés'), ('dual', 'Ambos')])
                ChoiceChip(label: Text(label), selected: _audio == value, onSelected: (_) => setState(() => _audio = value)),
            ],
          ),
        ),
        const SizedBox(height: 8),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: Wrap(
            spacing: 8,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              const Text('Calidad', style: TextStyle(color: Palette.textMuted)),
              for (final (value, label) in [('best', 'Mejor'), ('1080', '1080p'), ('720', '720p'), ('480', '480p'), ('360', '360p')])
                ChoiceChip(label: Text(label), selected: _quality == value, onSelected: (_) => setState(() => _quality = value)),
            ],
          ),
        ),
        const Divider(height: 24),
        if (episodes != null)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(
              children: [
                Text('  ${_chosen.length} de ${episodes.length}', style: const TextStyle(color: Palette.textMuted)),
                const Spacer(),
                TextButton(onPressed: () => setState(() => _chosen.addAll(episodes.map((e) => e.number))), child: const Text('Todos')),
                TextButton(onPressed: () => setState(_chosen.clear), child: const Text('Ninguno')),
              ],
            ),
          ),
        Expanded(
          child: _error != null
              ? CenteredMessage(_error!, icon: Icons.cloud_off_outlined, action: FilledButton(onPressed: _load, child: const Text('Reintentar')))
              : episodes == null
                  ? const Center(
                      child: Column(mainAxisSize: MainAxisSize.min, children: [
                        CircularProgressIndicator(),
                        SizedBox(height: 12),
                        Text('Pidiendo los episodios (tarda casi un minuto)…', style: TextStyle(color: Palette.textMuted)),
                      ]),
                    )
                  : ListView.builder(
                      itemCount: episodes.length,
                      itemBuilder: (context, index) {
                        final episode = episodes[index];
                        final owned = widget.owned.contains(episode.number);
                        return CheckboxListTile(
                          value: _chosen.contains(episode.number),
                          onChanged: (value) => setState(() => value! ? _chosen.add(episode.number) : _chosen.remove(episode.number)),
                          title: Text('${episode.number.toString().padLeft(2, '0')}  ${episode.title}', maxLines: 1, overflow: TextOverflow.ellipsis),
                          subtitle: Text(
                            [
                              if (owned) 'Ya está en el servidor',
                              if (episode.filler) 'Relleno',
                              if (episode.dubbed) 'Doblado',
                            ].join(' · '),
                            style: const TextStyle(fontSize: 12, color: Palette.textMuted),
                          ),
                          controlAffinity: ListTileControlAffinity.leading,
                        );
                      },
                    ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: FilledButton.icon(
              onPressed: _chosen.isEmpty || _sending ? null : _send,
              icon: _sending ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.download),
              label: Text('Poner en cola ${_chosen.length}'),
            ),
          ),
        ),
      ],
    );
  }
}
