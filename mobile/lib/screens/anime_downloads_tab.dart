import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../state/session.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'anime_search_screen.dart';

/// The anime download queue of the server: one episode at a time, with its progress; the search of
/// reanime to queue more; and the segments at once and the speed.
class AnimeDownloadsTab extends StatefulWidget {
  const AnimeDownloadsTab({super.key});

  @override
  State<AnimeDownloadsTab> createState() => _AnimeDownloadsTabState();
}

class _AnimeDownloadsTabState extends State<AnimeDownloadsTab> with AutomaticKeepAliveClientMixin {
  List<AnimeItem>? _items;
  AnimeSettings? _settings;
  String? _error;
  Timer? _timer;

  Api get _api => context.read<Session>().api;

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _reload();
    _timer = Timer.periodic(const Duration(seconds: 2), (_) => _loadQueue());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _reload() => Future.wait([_loadQueue(), _loadSettings()]);

  Future<void> _loadQueue() async {
    try {
      final list = await _api.get('/anime/downloads') as List;
      final items = list.map((item) => AnimeItem.fromJson(item as Map<String, dynamic>)).toList();
      if (!mounted) return;
      setState(() {
        _items = items;
        _error = null;
      });
    } catch (error) {
      if (mounted && _items == null) setState(() => _error = '$error');
    }
  }

  Future<void> _loadSettings() async {
    try {
      final settings = AnimeSettings.fromJson(await _api.get('/anime/settings') as Map<String, dynamic>);
      if (mounted) setState(() => _settings = settings);
    } catch (_) {}
  }

  Future<void> _act(Future<dynamic> Function() action, {String? done}) async {
    await runAction(context, () async => action(), done: done);
    await _loadQueue();
  }

  /// The queue by anime, in the order the queue has them, each with its episodes by number.
  List<List<AnimeItem>> _groups(List<AnimeItem> items) {
    final byAnime = <String, List<AnimeItem>>{};
    for (final item in items) {
      byAnime.putIfAbsent(item.animeId, () => []).add(item);
    }
    for (final group in byAnime.values) {
      group.sort((a, b) => a.number.compareTo(b.number));
    }
    return byAnime.values.toList();
  }

  /// Does `action` (pause, resume, cancel) on each episode of an anime that allows it.
  Future<void> _each(List<AnimeItem> items, String action, {String? done}) async {
    await runAction(context, () async {
      for (final item in items) {
        await _api.post('/anime/downloads/${Uri.encodeComponent(item.id)}/$action');
      }
    }, done: done);
    await _loadQueue();
  }

  Future<void> _setThreads() async {
    final value = await askNumber(context,
        title: 'Segmentos a la vez', value: _settings?.threads ?? 8, min: 1, max: 32, help: 'De 1 a 32. Se aplica desde el siguiente episodio.');
    if (value == null || !mounted) return;
    await _act(() => _api.put('/anime/settings', {'threads': value}));
    await _loadSettings();
  }

  Future<void> _setSpeed() async {
    final value = await askNumber(context,
        title: 'Velocidad', value: _settings?.speedLimit ?? 0, min: 0, max: 1000000, help: 'En KB/s. 0: sin límite. Se aplica al momento.');
    if (value == null || !mounted) return;
    await _act(() => _api.put('/anime/settings', {'speed_limit': value}));
    await _loadSettings();
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final items = _items;
    final failed = items?.where((item) => item.status == 'failed').length ?? 0;
    final finished = items?.where((item) => item.status == 'done' || item.status == 'failed' || item.status == 'cancelled').toList() ?? const [];
    final active = items?.any((item) => item.active) ?? false;
    return RefreshIndicator(
      onRefresh: _reload,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.only(bottom: 24),
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
            child: Panel(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Column(
                children: [
                  ListTile(
                    leading: const Icon(Icons.layers_outlined),
                    title: const Text('Segmentos a la vez'),
                    trailing: Text('${_settings?.threads ?? '—'}', style: const TextStyle(fontSize: 16)),
                    onTap: _settings == null ? null : _setThreads,
                  ),
                  ListTile(
                    leading: const Icon(Icons.speed),
                    title: const Text('Velocidad'),
                    trailing: Text(
                      _settings == null ? '—' : (_settings!.speedLimit == 0 ? 'Sin límite' : '${_settings!.speedLimit} KB/s'),
                      style: const TextStyle(fontSize: 16),
                    ),
                    onTap: _settings == null ? null : _setSpeed,
                  ),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.icon(
                  onPressed: () async {
                    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AnimeSearchScreen()));
                    await _loadQueue();
                  },
                  icon: const Icon(Icons.search),
                  label: const Text('Buscar anime'),
                ),
                if (active) ...[
                  OutlinedButton.icon(
                    onPressed: () => _act(() => _api.post('/anime/downloads/pause-all'), done: 'En pausa'),
                    icon: const Icon(Icons.pause),
                    label: const Text('Pausar todo'),
                  ),
                  OutlinedButton.icon(
                    onPressed: () => _act(() => _api.post('/anime/downloads/resume-all'), done: 'Reanudados'),
                    icon: const Icon(Icons.play_arrow),
                    label: const Text('Reanudar todo'),
                  ),
                  OutlinedButton.icon(
                    onPressed: () async {
                      if (await confirm(context, 'Vaciar la cola',
                          body: 'Se detienen y se quitan los episodios en cola, en curso y en pausa. Los terminados se quedan.',
                          action: 'Vaciar',
                          danger: true)) {
                        await _act(() => _api.post('/anime/downloads/clear'));
                      }
                    },
                    icon: const Icon(Icons.clear_all),
                    label: const Text('Vaciar cola'),
                  ),
                ],
                if (failed > 0)
                  OutlinedButton.icon(
                    onPressed: () => _act(() => _api.post('/anime/downloads/retry-all'), done: 'En cola otra vez'),
                    icon: const Icon(Icons.refresh),
                    label: Text('Reintentar $failed'),
                  ),
                if (finished.isNotEmpty)
                  OutlinedButton.icon(
                    onPressed: () => _act(() => _api.post('/anime/downloads/discard', {'ids': [for (final item in finished) item.id]})),
                    icon: const Icon(Icons.playlist_remove),
                    label: const Text('Quitar terminados'),
                  ),
              ],
            ),
          ),
          const SectionTitle('En la cola'),
          if (items == null && _error == null) const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator())),
          if (_error != null && items == null)
            CenteredMessage(_error!, icon: Icons.cloud_off_outlined, action: FilledButton(onPressed: _reload, child: const Text('Reintentar'))),
          if (items != null && items.isEmpty) const CenteredMessage('No hay episodios en la cola.', icon: Icons.download_done),
          if (items != null)
            for (final group in _groups(items))
              _AnimeFolderRow(
                items: group,
                onEach: _each,
                onOpen: () async {
                  await Navigator.of(context).push(MaterialPageRoute(
                    builder: (_) => AnimeQueueFolderScreen(animeId: group.first.animeId, title: group.first.title),
                  ));
                  await _loadQueue();
                },
              ),
        ],
      ),
    );
  }
}

/// What an anime's episodes are doing, in one line: the one downloading and how many in each state.
String _summaryOf(List<AnimeItem> items) {
  final running = items.where((item) => item.status == 'running').firstOrNull;
  int count(String status) => items.where((item) => item.status == status).length;
  return [
    '${items.length} ${items.length == 1 ? 'episodio' : 'episodios'}',
    if (running != null) 'descargando Ep ${running.number.toString().padLeft(2, '0')}',
    if (count('queued') > 0) '${count('queued')} en cola',
    if (count('paused') > 0) '${count('paused')} en pausa',
    if (count('failed') > 0) '${count('failed')} fallidos',
    if (count('done') > 0) '${count('done')} terminados',
  ].join(' · ');
}

/// The menu of an anime: pause, resume or cancel all of its episodes that allow it.
Widget? _groupMenu(
  BuildContext context,
  List<AnimeItem> items,
  Future<void> Function(List<AnimeItem> items, String action, {String? done}) onEach,
) {
  final pausable = items.where((item) => item.status == 'queued' || item.status == 'running').toList();
  final paused = items.where((item) => item.status == 'paused').toList();
  final active = items.where((item) => item.active).toList();
  if (pausable.isEmpty && paused.isEmpty && active.isEmpty) return null;
  final title = items.first.title;
  return PopupMenuButton<VoidCallback>(
    onSelected: (action) => action(),
    itemBuilder: (_) => [
      if (pausable.isNotEmpty) PopupMenuItem(value: () => onEach(pausable, 'pause', done: 'En pausa'), child: const Text('Pausar todos')),
      if (paused.isNotEmpty) PopupMenuItem(value: () => onEach(paused, 'resume', done: 'Reanudados'), child: const Text('Reanudar todos')),
      if (active.isNotEmpty)
        PopupMenuItem(
          value: () async {
            if (await confirm(context, 'Cancelar $title',
                body: 'Se quitan de la cola sus ${active.length} episodios sin terminar. Los terminados se quedan.',
                action: 'Cancelar todos',
                danger: true)) {
              await onEach(active, 'cancel');
            }
          },
          child: const Text('Cancelar todos'),
        ),
    ],
  );
}

/// One anime of the queue, as a folder: its cover, its title and what its episodes are doing, with
/// the progress of the one downloading. It opens to a screen with its episodes.
class _AnimeFolderRow extends StatelessWidget {
  const _AnimeFolderRow({required this.items, required this.onEach, required this.onOpen});

  final List<AnimeItem> items;
  final Future<void> Function(List<AnimeItem> items, String action, {String? done}) onEach;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final api = context.read<Session>().api;
    final first = items.first;
    final running = items.where((item) => item.status == 'running').firstOrNull;
    final menu = _groupMenu(context, items, onEach);
    return InkWell(
      onTap: onOpen,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 4, 8),
        child: Row(
          children: [
            SizedBox(
              width: 48,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(6),
                child: AspectRatio(aspectRatio: 2 / 3, child: NetImage(api.image(first.cover), icon: Icons.folder_outlined)),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(first.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 2),
                  Text(_summaryOf(items), style: const TextStyle(fontSize: 12, color: Palette.textMuted)),
                  if (running != null) ...[
                    const SizedBox(height: 6),
                    LinearProgressIndicator(value: running.percent > 0 ? running.percent / 100 : null),
                  ],
                ],
              ),
            ),
            ?menu,
          ],
        ),
      ),
    );
  }
}

/// The episodes of one anime of the queue, in a screen of their own, refreshed every 2 seconds.
class AnimeQueueFolderScreen extends StatefulWidget {
  const AnimeQueueFolderScreen({super.key, required this.animeId, required this.title});

  final String animeId;
  final String title;

  @override
  State<AnimeQueueFolderScreen> createState() => _AnimeQueueFolderScreenState();
}

class _AnimeQueueFolderScreenState extends State<AnimeQueueFolderScreen> {
  List<AnimeItem>? _items;
  String? _error;
  Timer? _timer;

  Api get _api => context.read<Session>().api;

  @override
  void initState() {
    super.initState();
    _load();
    _timer = Timer.periodic(const Duration(seconds: 2), (_) => _load());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final list = await _api.get('/anime/downloads') as List;
      final items = list
          .map((item) => AnimeItem.fromJson(item as Map<String, dynamic>))
          .where((item) => item.animeId == widget.animeId)
          .toList()
        ..sort((a, b) => a.number.compareTo(b.number));
      if (!mounted) return;
      setState(() {
        _items = items;
        _error = null;
      });
    } catch (error) {
      if (mounted && _items == null) setState(() => _error = '$error');
    }
  }

  Future<void> _act(Future<dynamic> Function() action) async {
    await runAction(context, () async => action());
    await _load();
  }

  Future<void> _each(List<AnimeItem> items, String action, {String? done}) async {
    await runAction(context, () async {
      for (final item in items) {
        await _api.post('/anime/downloads/${Uri.encodeComponent(item.id)}/$action');
      }
    }, done: done);
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final items = _items;
    final menu = items == null || items.isEmpty ? null : _groupMenu(context, items, _each);
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.title, maxLines: 1, overflow: TextOverflow.ellipsis),
        actions: [?menu],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.only(top: 8, bottom: 24),
          children: [
            if (items == null && _error == null) const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator())),
            if (_error != null && items == null)
              CenteredMessage(_error!, icon: Icons.cloud_off_outlined, action: FilledButton(onPressed: _load, child: const Text('Reintentar'))),
            if (items != null && items.isEmpty) const CenteredMessage('Este anime ya no tiene episodios en la cola.', icon: Icons.download_done),
            if (items != null && items.isNotEmpty)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                child: Text(_summaryOf(items), style: const TextStyle(fontSize: 13, color: Palette.textMuted)),
              ),
            if (items != null)
              for (final item in items)
                _AnimeItemRow(
                  item: item,
                  inGroup: true,
                  onPause: () => _act(() => _api.post('/anime/downloads/${Uri.encodeComponent(item.id)}/pause')),
                  onResume: () => _act(() => _api.post('/anime/downloads/${Uri.encodeComponent(item.id)}/resume')),
                  onRetry: () => _act(() => _api.post('/anime/downloads/${Uri.encodeComponent(item.id)}/retry')),
                  onCancel: () => _act(() => _api.post('/anime/downloads/${Uri.encodeComponent(item.id)}/cancel')),
                ),
          ],
        ),
      ),
    );
  }
}

class _AnimeItemRow extends StatelessWidget {
  const _AnimeItemRow({
    required this.item,
    required this.onPause,
    required this.onResume,
    required this.onRetry,
    required this.onCancel,
    this.inGroup = false,
  });

  final AnimeItem item;
  /// In its anime's folder: no cover and only the episode's number.
  final bool inGroup;
  final VoidCallback onPause;
  final VoidCallback onResume;
  final VoidCallback onRetry;
  final VoidCallback onCancel;

  @override
  Widget build(BuildContext context) {
    final api = context.read<Session>().api;
    final (label, color) = switch (item.status) {
      'running' => (
          switch (item.stage) {
            'resolving' => 'Buscando el vídeo',
            'compile' => 'Montando el MKV',
            _ => 'Descargando',
          },
          Palette.accent
        ),
      'paused' => ('En pausa', Palette.textMuted),
      'done' => ('Terminado', Palette.success),
      'failed' => ('Falló', Palette.danger),
      'cancelled' => ('Cancelado', Palette.textMuted),
      _ => ('En cola', Palette.textMuted),
    };
    final running = item.status == 'running';
    final details = running
        ? [
            if (item.segmentsTotal > 0) '${item.segmentsDone}/${item.segmentsTotal} segmentos',
            if (item.bytesDone > 0) formatBytes(item.bytesDone),
            formatSpeed(item.speed),
            formatEta(item.eta),
          ].where((part) => part.isNotEmpty).join(' · ')
        : '';
    final audio = switch (item.audio) { 'eng' => 'Inglés', 'dual' => 'Dual', _ => 'Japonés' };
    final code = item.number.toString().padLeft(2, '0');
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 6, 8, 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (!inGroup) ...[
            SizedBox(
              width: 52,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(6),
                child: AspectRatio(aspectRatio: 2 / 3, child: NetImage(api.image(item.cover), icon: Icons.movie_outlined)),
              ),
            ),
            const SizedBox(width: 12),
          ],
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(inGroup ? 'Episodio $code' : '${item.title} · Ep $code', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13)),
                const SizedBox(height: 4),
                Row(children: [
                  StatusChip(label, color: color),
                  const SizedBox(width: 6),
                  Text('$audio · ${item.quality == 'best' ? 'mejor' : '${item.quality}p'}', style: const TextStyle(fontSize: 11, color: Palette.textMuted)),
                ]),
                if (running) ...[
                  const SizedBox(height: 6),
                  LinearProgressIndicator(value: item.percent > 0 ? item.percent / 100 : null),
                  if (details.isNotEmpty)
                    Padding(padding: const EdgeInsets.only(top: 4), child: Text(details, style: const TextStyle(fontSize: 11, color: Palette.textMuted))),
                ],
                if (item.message != null && item.status == 'failed')
                  Padding(padding: const EdgeInsets.only(top: 4), child: Text(item.message!, style: const TextStyle(fontSize: 11, color: Palette.danger))),
                if (item.note != null)
                  Padding(padding: const EdgeInsets.only(top: 4), child: Text(item.note!, style: const TextStyle(fontSize: 11, color: Palette.textMuted))),
              ],
            ),
          ),
          if (item.status != 'done' && item.status != 'cancelled')
            PopupMenuButton<VoidCallback>(
              onSelected: (action) => action(),
              itemBuilder: (_) => [
                if (item.status == 'queued' || item.status == 'running') PopupMenuItem(value: onPause, child: const Text('Pausar')),
                if (item.status == 'paused') PopupMenuItem(value: onResume, child: const Text('Reanudar')),
                if (item.status == 'failed') PopupMenuItem(value: onRetry, child: const Text('Reintentar')),
                if (item.active) PopupMenuItem(value: onCancel, child: const Text('Cancelar')),
              ],
            ),
        ],
      ),
    );
  }
}
