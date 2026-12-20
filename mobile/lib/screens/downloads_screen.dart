import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../state/session.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/yoru_ui.dart';
import 'anime_search_screen.dart';

/// The anime download queue of the server, for administrators. The episode downloading now goes on
/// top, large; then each anime of the queue. The actions for the whole queue are in the menu of the
/// top bar; those of an anime or an episode in a sheet, from a long press or a tap. The speed and
/// the segments at once are in Ajustes.
class DownloadsScreen extends StatefulWidget {
  const DownloadsScreen({super.key});

  @override
  State<DownloadsScreen> createState() => _DownloadsScreenState();
}

class _DownloadsScreenState extends State<DownloadsScreen> {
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

  Future<void> _act(Future<dynamic> Function() action, {String? done}) async {
    await runAction(context, () async => action(), done: done);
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

  Future<void> _search() async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AnimeSearchScreen()));
    await _load();
  }

  /// The menu of the top bar: what applies to the whole queue.
  Future<void> _menu(List<AnimeItem> items) async {
    final running = items.any((item) => item.status == 'queued' || item.status == 'running');
    final paused = items.any((item) => item.status == 'paused');
    final active = items.any((item) => item.active);
    final failed = items.where((item) => item.status == 'failed').length;
    final finished = items.where((item) => item.status == 'done' || item.status == 'failed' || item.status == 'cancelled').toList();
    await showActions(
      context,
      title: 'La cola',
      actions: [
        if (running)
          SheetAction(icon: Icons.pause, label: 'Pausar todo', onTap: () => _act(() => _api.post('/anime/downloads/pause-all'), done: 'En pausa')),
        if (paused)
          SheetAction(icon: Icons.play_arrow, label: 'Reanudar todo', onTap: () => _act(() => _api.post('/anime/downloads/resume-all'), done: 'Reanudados')),
        if (failed > 0)
          SheetAction(
            icon: Icons.refresh,
            label: 'Reintentar los fallidos',
            detail: '$failed ${failed == 1 ? 'episodio' : 'episodios'}',
            onTap: () => _act(() => _api.post('/anime/downloads/retry-all'), done: 'En cola otra vez'),
          ),
        if (finished.isNotEmpty)
          SheetAction(
            icon: Icons.playlist_remove,
            label: 'Quitar los terminados',
            detail: '${finished.length} de la lista; los archivos se quedan',
            onTap: () => _act(() => _api.post('/anime/downloads/discard', {'ids': [for (final item in finished) item.id]})),
          ),
        if (active)
          SheetAction(
            icon: Icons.clear_all,
            label: 'Vaciar la cola',
            danger: true,
            onTap: () async {
              if (await confirm(context, 'Vaciar la cola',
                  body: 'Se detienen y se quitan los episodios en cola, en curso y en pausa. Los terminados se quedan.',
                  action: 'Vaciar',
                  danger: true)) {
                await _act(() => _api.post('/anime/downloads/clear'));
              }
            },
          ),
      ],
    );
  }

  Future<void> _openGroup(List<AnimeItem> group) async {
    await Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => AnimeQueueFolderScreen(animeId: group.first.animeId, title: group.first.title),
    ));
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final items = _items;
    final running = items?.where((item) => item.status == 'running').firstOrNull;
    final groups = items == null ? const <List<AnimeItem>>[] : groupByAnime(items);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Descargas'),
        actions: [
          IconButton(tooltip: 'Buscar anime', icon: const Icon(Icons.search), onPressed: _search),
          if (items != null && items.isNotEmpty)
            IconButton(tooltip: 'Acciones de la cola', icon: const Icon(Icons.more_vert), onPressed: () => _menu(items)),
          const SizedBox(width: 4),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.only(bottom: 24),
          children: [
            if (items == null && _error == null) const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator())),
            if (_error != null && items == null)
              CenteredMessage(_error!, icon: Icons.cloud_off_outlined, action: FilledButton(onPressed: _load, child: const Text('Reintentar'))),
            if (items != null && items.isEmpty)
              CenteredMessage(
                'No hay nada descargándose. Busca un anime, o toma uno de Descubrir.',
                icon: Icons.download_done,
                action: FilledButton.icon(onPressed: _search, icon: const Icon(Icons.search), label: const Text('Buscar anime')),
              ),
            if (items != null && items.isNotEmpty) ...[
              if (running != null)
                _NowCard(
                  item: running,
                  onTap: () => _openGroup(groups.firstWhere((group) => group.first.animeId == running.animeId)),
                ),
              Heading('En la cola', subtitle: _countsOf(items), padding: const EdgeInsets.fromLTRB(16, 20, 16, 6)),
              for (final group in groups)
                _AnimeGroupRow(
                  items: group,
                  onTap: () => _openGroup(group),
                  onLongPress: () => showGroupActions(context, group, _each),
                ),
            ],
          ],
        ),
      ),
    );
  }
}

/// The queue by anime, in the order the queue has them, each with its episodes by number.
List<List<AnimeItem>> groupByAnime(List<AnimeItem> items) {
  final byAnime = <String, List<AnimeItem>>{};
  for (final item in items) {
    byAnime.putIfAbsent(item.animeId, () => []).add(item);
  }
  for (final group in byAnime.values) {
    group.sort((a, b) => a.number.compareTo(b.number));
  }
  return byAnime.values.toList();
}

/// `12 en cola · 2 en pausa · 1 falló`.
String _countsOf(List<AnimeItem> items) {
  int count(String status) => items.where((item) => item.status == status).length;
  return [
    if (count('running') > 0) '${count('running')} descargando',
    if (count('queued') > 0) '${count('queued')} en cola',
    if (count('paused') > 0) '${count('paused')} en pausa',
    if (count('failed') > 0) '${count('failed')} ${count('failed') == 1 ? 'falló' : 'fallaron'}',
    if (count('done') > 0) '${count('done')} ${count('done') == 1 ? 'terminado' : 'terminados'}',
  ].join(' · ');
}

/// The actions of an anime of the queue: pause, resume or cancel all of its episodes that allow it.
Future<void> showGroupActions(
  BuildContext context,
  List<AnimeItem> items,
  Future<void> Function(List<AnimeItem> items, String action, {String? done}) onEach,
) {
  final pausable = items.where((item) => item.status == 'queued' || item.status == 'running').toList();
  final paused = items.where((item) => item.status == 'paused').toList();
  final active = items.where((item) => item.active).toList();
  final title = items.first.title;
  return showActions(
    context,
    title: title,
    actions: [
      if (pausable.isNotEmpty) SheetAction(icon: Icons.pause, label: 'Pausar todos', onTap: () => onEach(pausable, 'pause', done: 'En pausa')),
      if (paused.isNotEmpty) SheetAction(icon: Icons.play_arrow, label: 'Reanudar todos', onTap: () => onEach(paused, 'resume', done: 'Reanudados')),
      if (active.isNotEmpty)
        SheetAction(
          icon: Icons.cancel_outlined,
          label: 'Cancelar todos',
          detail: '${active.length} sin terminar; los terminados se quedan',
          danger: true,
          onTap: () async {
            if (await confirm(context, 'Cancelar $title',
                body: 'Se quitan de la cola sus ${active.length} episodios sin terminar. Los terminados se quedan.',
                action: 'Cancelar todos',
                danger: true)) {
              await onEach(active, 'cancel');
            }
          },
        ),
    ],
  );
}

/// The state of an episode of the queue: its word and its colour.
(String, Color) _stateOf(AnimeItem item) => switch (item.status) {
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

String _detailsOf(AnimeItem item) => [
      if (item.segmentsTotal > 0) '${item.segmentsDone}/${item.segmentsTotal} segmentos',
      if (item.bytesDone > 0) formatBytes(item.bytesDone),
      formatSpeed(item.speed),
      formatEta(item.eta),
    ].where((part) => part.isNotEmpty).join(' · ');

String _audioOf(AnimeItem item) => switch (item.audio) { 'eng' => 'Inglés', 'dual' => 'Dual', _ => 'Japonés' };

String _qualityOf(AnimeItem item) => item.quality == 'best' ? 'mejor calidad' : '${item.quality}p';

/// The episode downloading now, large: its cover, its progress, its speed and what is left.
class _NowCard extends StatelessWidget {
  const _NowCard({required this.item, required this.onTap});

  final AnimeItem item;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final api = context.read<Session>().api;
    final (label, _) = _stateOf(item);
    final details = _detailsOf(item);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      child: Material(
        color: Palette.surface,
        borderRadius: BorderRadius.circular(14),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: SizedBox(width: 72, height: 108, child: NetImage(api.image(item.cover), icon: Icons.movie_outlined)),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('AHORA',
                          style: TextStyle(fontFamily: Fonts.display, fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 1.2, color: Palette.busy)),
                      const SizedBox(height: 4),
                      Text(item.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 2),
                      Text('Episodio ${item.number.toString().padLeft(2, '0')} · $label',
                          style: const TextStyle(fontSize: 13, color: Palette.textMuted)),
                      const SizedBox(height: 10),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(2),
                        child: LinearProgressIndicator(value: item.percent > 0 ? item.percent / 100 : null, minHeight: 4, color: Palette.busy),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        [if (item.percent > 0) '${item.percent.toStringAsFixed(0)} %', if (details.isNotEmpty) details].join(' · '),
                        style: const TextStyle(fontSize: 12, color: Palette.textMuted),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// One anime of the queue: its cover, its title and what its episodes are doing. A tap opens its
/// episodes; a long press its actions.
class _AnimeGroupRow extends StatelessWidget {
  const _AnimeGroupRow({required this.items, required this.onTap, required this.onLongPress});

  final List<AnimeItem> items;
  final VoidCallback onTap;
  final VoidCallback onLongPress;

  @override
  Widget build(BuildContext context) {
    final api = context.read<Session>().api;
    final first = items.first;
    final running = items.where((item) => item.status == 'running').firstOrNull;
    final done = items.where((item) => item.status == 'done').length;
    final failed = items.any((item) => item.status == 'failed');
    return InkWell(
      onTap: onTap,
      onLongPress: onLongPress,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 12, 8),
        child: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(6),
              child: SizedBox(width: 48, height: 72, child: NetImage(api.image(first.cover), icon: Icons.folder_outlined)),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(first.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 3),
                  Text(_countsOf(items), maxLines: 2, style: TextStyle(fontSize: 12, color: failed ? Palette.danger : Palette.textMuted)),
                  const SizedBox(height: 6),
                  if (running != null)
                    ClipRRect(
                      borderRadius: BorderRadius.circular(2),
                      child: LinearProgressIndicator(value: running.percent > 0 ? running.percent / 100 : null, minHeight: 3, color: Palette.busy),
                    )
                  else
                    ThinBar(done / items.length, color: Palette.success, radius: 2),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Text('$done/${items.length}', style: const TextStyle(fontFamily: Fonts.display, fontWeight: FontWeight.w700, color: Palette.textMuted)),
          ],
        ),
      ),
    );
  }
}

/// The episodes of one anime of the queue, refreshed every 2 seconds. A tap on one shows what can
/// be done with it; the menu of the top bar, what can be done with all of them.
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

  Future<void> _each(List<AnimeItem> items, String action, {String? done}) async {
    await runAction(context, () async {
      for (final item in items) {
        await _api.post('/anime/downloads/${Uri.encodeComponent(item.id)}/$action');
      }
    }, done: done);
    await _load();
  }

  Future<void> _itemActions(AnimeItem item) {
    Future<void> one(String action) => _each([item], action);
    return showActions(
      context,
      title: 'Episodio ${item.number.toString().padLeft(2, '0')}',
      actions: [
        if (item.status == 'queued' || item.status == 'running') SheetAction(icon: Icons.pause, label: 'Pausar', onTap: () => one('pause')),
        if (item.status == 'paused') SheetAction(icon: Icons.play_arrow, label: 'Reanudar', onTap: () => one('resume')),
        if (item.status == 'failed') SheetAction(icon: Icons.refresh, label: 'Reintentar', onTap: () => one('retry')),
        if (item.active) SheetAction(icon: Icons.cancel_outlined, label: 'Cancelar', danger: true, onTap: () => one('cancel')),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final items = _items;
    final hasActions = items != null && items.any((item) => item.active);
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.title, maxLines: 1, overflow: TextOverflow.ellipsis),
        actions: [
          if (hasActions)
            IconButton(tooltip: 'Acciones de este anime', icon: const Icon(Icons.more_vert), onPressed: () => showGroupActions(context, items, _each)),
          const SizedBox(width: 4),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.only(top: 4, bottom: 24),
          children: [
            if (items == null && _error == null) const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator())),
            if (_error != null && items == null)
              CenteredMessage(_error!, icon: Icons.cloud_off_outlined, action: FilledButton(onPressed: _load, child: const Text('Reintentar'))),
            if (items != null && items.isEmpty) const CenteredMessage('Este anime ya no tiene episodios en la cola.', icon: Icons.download_done),
            if (items != null && items.isNotEmpty)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                child: Text(_countsOf(items), style: const TextStyle(fontSize: 13, color: Palette.textMuted)),
              ),
            if (items != null)
              for (final item in items) _ItemRow(item: item, onTap: () => _itemActions(item)),
          ],
        ),
      ),
    );
  }
}

/// An episode of the queue: number, state, audio and quality, and while it downloads its progress.
class _ItemRow extends StatelessWidget {
  const _ItemRow({required this.item, required this.onTap});

  final AnimeItem item;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final (label, color) = _stateOf(item);
    final running = item.status == 'running';
    final details = running ? _detailsOf(item) : '';
    final canAct = item.status != 'done' && item.status != 'cancelled';
    return InkWell(
      onTap: canAct ? onTap : null,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              width: 44,
              child: Text('E${item.number.toString().padLeft(2, '0')}',
                  style: const TextStyle(fontFamily: Fonts.display, fontSize: 16, fontWeight: FontWeight.w700, color: Palette.accentInk)),
            ),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(children: [
                    StatusChip(label, color: color),
                    const SizedBox(width: 8),
                    Flexible(
                      child: Text('${_audioOf(item)} · ${_qualityOf(item)}',
                          maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: Palette.textMuted)),
                    ),
                  ]),
                  if (running) ...[
                    const SizedBox(height: 8),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(2),
                      child: LinearProgressIndicator(value: item.percent > 0 ? item.percent / 100 : null, minHeight: 3, color: Palette.busy),
                    ),
                    if (details.isNotEmpty)
                      Padding(padding: const EdgeInsets.only(top: 4), child: Text(details, style: const TextStyle(fontSize: 11, color: Palette.textMuted))),
                  ],
                  if (item.message != null && item.status == 'failed')
                    Padding(padding: const EdgeInsets.only(top: 4), child: Text(item.message!, style: const TextStyle(fontSize: 12, color: Palette.danger))),
                  if (item.note != null)
                    Padding(padding: const EdgeInsets.only(top: 4), child: Text(item.note!, style: const TextStyle(fontSize: 12, color: Palette.textMuted))),
                ],
              ),
            ),
            if (canAct) const Icon(Icons.chevron_right, color: Palette.textMuted),
          ],
        ),
      ),
    );
  }
}
