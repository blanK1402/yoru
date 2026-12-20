import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api/api.dart';
import '../api/models.dart';
import '../state/session.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'anime_download_sheet.dart';
import 'anime_search_screen.dart';
import 'anime_series_screen.dart';

/// Descubrir, for administrators, laid out for the phone: the day's top as a big carousel, the top 10
/// with its numbers, rows of what reanime just aired, added and has coming, and the week's simulcast
/// calendar. Every title opens a sheet with what reanime says of it, to download it or open it.
class DiscoverScreen extends StatefulWidget {
  const DiscoverScreen({super.key});

  @override
  State<DiscoverScreen> createState() => _DiscoverScreenState();
}

/// What every part of the screen shares: the API, the titles already in the library, the top
/// asked for per period (the carousel and the top 10 ask for today's once) and opening a title.
class _Discover {
  _Discover({required this.api, required this.owned, required this.open});

  final Api api;
  final Map<String, AnimeSeriesCard> owned;
  final void Function(DiscoverItem item) open;
  final Map<String, Future<List<DiscoverItem>>> _tops = {};

  Future<List<DiscoverItem>> top(String period) => _tops.putIfAbsent(period, () async {
        try {
          final data = await api.get('/anime/top', query: {'period': period}) as Map<String, dynamic>;
          return DiscoverPage.fromJson(data).items;
        } catch (_) {
          _tops.remove(period);
          rethrow;
        }
      });
}

class _DiscoverScreenState extends State<DiscoverScreen> {
  final _scroll = ScrollController();
  final _owned = <String, AnimeSeriesCard>{};
  late _Discover _discover;
  double _barOpacity = 0;

  /// Raised by pull to refresh: every section starts again.
  int _round = 0;

  @override
  void initState() {
    super.initState();
    _discover = _Discover(api: context.read<Session>().api, owned: _owned, open: _open);
    _scroll.addListener(() {
      final opacity = (_scroll.offset / 220).clamp(0.0, 1.0);
      if (opacity != _barOpacity) setState(() => _barOpacity = opacity);
    });
    _loadOwned();
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _loadOwned() async {
    try {
      final list = await _discover.api.get('/anime-library') as List;
      final cards = list.map((item) => AnimeSeriesCard.fromJson(item as Map<String, dynamic>));
      if (!mounted) return;
      setState(() {
        _owned
          ..clear()
          ..addEntries([for (final card in cards) if (card.animeId != null) MapEntry(card.animeId!, card)]);
      });
    } catch (_) {
      // Without the library no title is marked; the rest still works.
    }
  }

  Future<void> _refresh() async {
    setState(() {
      _round++;
      _discover = _Discover(api: _discover.api, owned: _owned, open: _open);
    });
    await _loadOwned();
  }

  Future<void> _open(DiscoverItem item) async {
    final action = await showModalBottomSheet<_SheetAction>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: Palette.surface,
      builder: (_) => _TitleSheet(item: item, api: _discover.api, owned: _owned[item.hit.animeId]),
    );
    if (!mounted || action == null) return;
    final hit = item.hit;
    switch (action) {
      case _SheetAction.download:
        final queued = await showAnimeDownloadSheet(
          context,
          AnimeTitle(animeId: hit.animeId, title: hit.title, cover: hit.cover, hit: hit),
        );
        if (queued) await _loadOwned();
      case _SheetAction.library:
        final card = _owned[hit.animeId]!;
        await Navigator.of(context).push(MaterialPageRoute(builder: (_) => AnimeSeriesScreen(seriesId: card.id, title: card.title)));
        await _loadOwned();
    }
  }

  @override
  Widget build(BuildContext context) {
    final discover = _discover;
    return Scaffold(
      extendBodyBehindAppBar: true,
      appBar: AppBar(
        backgroundColor: Palette.bg.withValues(alpha: _barOpacity),
        title: const Text('Descubrir'),
        actions: [
          IconButton(
            tooltip: 'Buscar anime',
            icon: const Icon(Icons.search),
            onPressed: () async {
              await Navigator.of(context).push(MaterialPageRoute(builder: (_) => const AnimeSearchScreen()));
              await _loadOwned();
            },
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _refresh,
        edgeOffset: MediaQuery.paddingOf(context).top + kToolbarHeight,
        child: ListView(
          key: ValueKey(_round),
          controller: _scroll,
          padding: const EdgeInsets.only(bottom: 32),
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            _Hero(discover: discover),
            _TopSection(discover: discover),
            _ListSection(
              discover: discover,
              name: 'latest-aired',
              title: 'Recién emitidos',
              badgeOf: (item) => item.episode == null ? null : 'Ep ${item.episode}',
              lineOf: (item) => _ago(item.airedAt),
            ),
            _ListSection(
              discover: discover,
              name: 'new-on-site',
              title: 'Nuevos en reanime',
              lineOf: (item) => _dot([item.hit.year?.toString(), _format(item.hit.format)]),
            ),
            _ListSection(
              discover: discover,
              name: 'upcoming',
              title: 'Próximamente',
              lineOf: (item) => item.hit.nextEpisodeAt == null
                  ? _dot([item.hit.year?.toString(), _format(item.hit.format)])
                  : 'Ep ${item.hit.nextEpisode} · ${_dayTime(item.hit.nextEpisodeAt!)}',
            ),
            _ScheduleSection(discover: discover),
          ],
        ),
      ),
    );
  }
}

// ---- The carousel -------------------------------------------------------------------------------

/// Today's top, a title per page over its whole art, turning on its own every few seconds.
class _Hero extends StatefulWidget {
  const _Hero({required this.discover});

  final _Discover discover;

  @override
  State<_Hero> createState() => _HeroState();
}

class _HeroState extends State<_Hero> {
  static const _shown = 6;
  final _pages = PageController();
  List<DiscoverItem>? _items;
  bool _failed = false;
  int _page = 0;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _pages.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _failed = false);
    try {
      final items = await widget.discover.top('today');
      if (!mounted) return;
      setState(() => _items = items.take(_shown).toList());
      _restartTimer();
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  void _restartTimer() {
    _timer?.cancel();
    final count = _items?.length ?? 0;
    if (count < 2) return;
    _timer = Timer.periodic(const Duration(seconds: 7), (_) {
      if (!_pages.hasClients) return;
      _pages.animateToPage((_page + 1) % count, duration: const Duration(milliseconds: 500), curve: Curves.easeOutCubic);
    });
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final height = (size.width * 1.3).clamp(380.0, size.height * 0.72);
    final items = _items;
    if (items == null || items.isEmpty) {
      return SizedBox(
        height: height,
        child: Container(
          color: Palette.panel,
          alignment: Alignment.center,
          child: _failed
              ? _RetryLine(onRetry: _load)
              : items == null
                  ? const CircularProgressIndicator()
                  : const Text('reanime no tiene nada hoy.', style: TextStyle(color: Palette.textMuted)),
        ),
      );
    }
    return Column(
      children: [
        SizedBox(
          height: height,
          child: PageView.builder(
            controller: _pages,
            itemCount: items.length,
            onPageChanged: (page) {
              setState(() => _page = page);
              _restartTimer();
            },
            itemBuilder: (context, index) => _HeroPage(item: items[index], discover: widget.discover),
          ),
        ),
        const SizedBox(height: 4),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            for (var index = 0; index < items.length; index++)
              AnimatedContainer(
                duration: const Duration(milliseconds: 250),
                margin: const EdgeInsets.symmetric(horizontal: 3),
                width: index == _page ? 18 : 6,
                height: 6,
                decoration: BoxDecoration(
                  color: index == _page ? Palette.accent : Palette.surface3,
                  borderRadius: BorderRadius.circular(99),
                ),
              ),
          ],
        ),
      ],
    );
  }
}

class _HeroPage extends StatelessWidget {
  const _HeroPage({required this.item, required this.discover});

  final DiscoverItem item;
  final _Discover discover;

  @override
  Widget build(BuildContext context) {
    final hit = item.hit;
    final owned = discover.owned.containsKey(hit.animeId);
    return GestureDetector(
      onTap: () => discover.open(item),
      child: Stack(
        fit: StackFit.expand,
        children: [
          NetImage(discover.api.image(hit.cover), icon: Icons.movie_outlined),
          // Dark at the top for the bar, clear in the middle, night at the bottom for the text.
          DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  Palette.bg.withValues(alpha: 0.7),
                  Palette.bg.withValues(alpha: 0),
                  Palette.bg.withValues(alpha: 0),
                  Palette.bg.withValues(alpha: 0.88),
                  Palette.bg,
                ],
                stops: const [0, 0.2, 0.42, 0.78, 1],
              ),
            ),
          ),
          Positioned(
            left: 24,
            right: 24,
            bottom: 20,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (item.rank != null)
                  Text(
                    'N.º ${item.rank} EN EL TOP DE HOY',
                    style: const TextStyle(fontFamily: Fonts.display, fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 1.2, color: Palette.accentInk),
                  ),
                const SizedBox(height: 6),
                Text(
                  hit.title,
                  textAlign: TextAlign.center,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontFamily: Fonts.display, fontSize: 26, fontWeight: FontWeight.w700, height: 1.1),
                ),
                const SizedBox(height: 6),
                Text(
                  _dot([hit.year?.toString(), _format(hit.format), _episodes(hit), _score(hit)]),
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 13, color: Palette.textMuted),
                ),
                if (hit.genres.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(
                      hit.genres.take(3).join(' · '),
                      textAlign: TextAlign.center,
                      style: const TextStyle(fontSize: 13, color: Palette.textMuted),
                    ),
                  ),
                const SizedBox(height: 14),
                FilledButton.icon(
                  onPressed: () => discover.open(item),
                  icon: Icon(owned ? Icons.video_library : Icons.download),
                  label: Text(owned ? 'En la biblioteca' : 'Descargar'),
                  style: FilledButton.styleFrom(minimumSize: const Size(200, 46)),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ---- The top 10 ---------------------------------------------------------------------------------

const _periods = [('today', 'Hoy'), ('week', 'Semana'), ('month', 'Mes')];

class _TopSection extends StatefulWidget {
  const _TopSection({required this.discover});

  final _Discover discover;

  @override
  State<_TopSection> createState() => _TopSectionState();
}

class _TopSectionState extends State<_TopSection> {
  String _period = 'today';
  late Future<List<DiscoverItem>> _items = widget.discover.top(_period);

  void _pick(String period) => setState(() {
        _period = period;
        _items = widget.discover.top(period);
      });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _Heading(
          'Top 10',
          trailing: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (final (value, label) in _periods)
                Padding(
                  padding: const EdgeInsets.only(left: 6),
                  child: ChoiceChip(
                    label: Text(label),
                    selected: _period == value,
                    showCheckmark: false,
                    visualDensity: VisualDensity.compact,
                    onSelected: (_) => _pick(value),
                  ),
                ),
            ],
          ),
        ),
        FutureBuilder<List<DiscoverItem>>(
          future: _items,
          builder: (context, snapshot) {
            if (snapshot.hasError) return _RetryLine(onRetry: () => _pick(_period));
            final items = snapshot.data;
            if (items == null) return const _PlaceholderRail(width: _rankWidth, height: _rankHeight);
            return _Rail(
              height: _rankHeight,
              children: [for (final item in items) _RankCard(item: item, discover: widget.discover)],
            );
          },
        ),
      ],
    );
  }
}

const _rankWidth = 158.0;
const _rankHeight = 210.0;

/// A title of the top: its big outlined number, and the poster leaning on it.
class _RankCard extends StatelessWidget {
  const _RankCard({required this.item, required this.discover});

  final DiscoverItem item;
  final _Discover discover;

  @override
  Widget build(BuildContext context) {
    const posterWidth = 112.0;
    final hit = item.hit;
    return SizedBox(
      width: _rankWidth,
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: () => discover.open(item),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            SizedBox(
              height: posterWidth * 1.5,
              child: Stack(
                clipBehavior: Clip.none,
                children: [
                  Positioned(
                    left: 0,
                    bottom: -6,
                    child: Text(
                      '${item.rank ?? ''}',
                      style: TextStyle(
                        fontFamily: Fonts.display,
                        fontSize: 92,
                        fontWeight: FontWeight.w700,
                        height: 1,
                        letterSpacing: -6,
                        foreground: Paint()
                          ..style = PaintingStyle.stroke
                          ..strokeWidth = 2
                          ..color = Palette.accent,
                      ),
                    ),
                  ),
                  Positioned(
                    right: 0,
                    top: 0,
                    bottom: 0,
                    width: posterWidth,
                    child: _Poster(url: discover.api.image(hit.cover), owned: discover.owned.containsKey(hit.animeId)),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 6),
            SizedBox(
              width: posterWidth,
              child: Text(hit.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, height: 1.25)),
            ),
          ],
        ),
      ),
    );
  }
}

// ---- The rows of reanime's lists ----------------------------------------------------------------

const _cardWidth = 118.0;
const _cardHeight = 250.0;

/// One of reanime's home lists, part by part: the row ends with a tile that brings the next part.
class _ListSection extends StatefulWidget {
  const _ListSection({required this.discover, required this.name, required this.title, required this.lineOf, this.badgeOf});

  final _Discover discover;
  final String name;
  final String title;
  final String? Function(DiscoverItem item) lineOf;
  final String? Function(DiscoverItem item)? badgeOf;

  @override
  State<_ListSection> createState() => _ListSectionState();
}

class _ListSectionState extends State<_ListSection> {
  List<DiscoverItem>? _items;
  String? _cursor;
  bool _loading = false;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _load(null);
  }

  Future<void> _load(String? from) async {
    setState(() {
      _loading = true;
      _failed = false;
    });
    try {
      final data = await widget.discover.api.get(
        '/anime/lists/${widget.name}',
        query: {'limit': '24', 'cursor': ?from},
      ) as Map<String, dynamic>;
      final page = DiscoverPage.fromJson(data);
      if (!mounted) return;
      setState(() {
        final before = from == null ? <DiscoverItem>[] : (_items ?? []);
        final seen = {for (final item in before) '${item.hit.animeId}-${item.episode}'};
        _items = [...before, ...page.items.where((item) => seen.add('${item.hit.animeId}-${item.episode}'))];
        _cursor = page.nextCursor;
      });
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final items = _items;
    final Widget body;
    if (items == null) {
      body = _failed ? _RetryLine(onRetry: () => _load(null)) : const _PlaceholderRail(width: _cardWidth, height: _cardHeight);
    } else if (items.isEmpty) {
      body = const Padding(
        padding: EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        child: Text('No hay nada aquí ahora.', style: TextStyle(color: Palette.textMuted)),
      );
    } else {
      body = _Rail(
        height: _cardHeight,
        children: [
          for (final item in items)
            _PosterCard(
              item: item,
              discover: widget.discover,
              badge: widget.badgeOf?.call(item),
              line: widget.lineOf(item),
            ),
          if (_cursor != null || _failed)
            _MoreTile(
              label: _failed ? 'Reintentar' : 'Ver más',
              loading: _loading,
              onTap: () => _load(_cursor),
            ),
        ],
      );
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [_Heading(widget.title), body]);
  }
}

class _PosterCard extends StatelessWidget {
  const _PosterCard({required this.item, required this.discover, this.badge, this.line});

  final DiscoverItem item;
  final _Discover discover;
  final String? badge;
  final String? line;

  @override
  Widget build(BuildContext context) {
    final hit = item.hit;
    return SizedBox(
      width: _cardWidth,
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: () => discover.open(item),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              height: _cardWidth * 1.5,
              child: _Poster(url: discover.api.image(hit.cover), owned: discover.owned.containsKey(hit.animeId), badge: badge),
            ),
            const SizedBox(height: 6),
            Text(hit.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, height: 1.25)),
            if (line != null && line!.isNotEmpty)
              Text(line!, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: Palette.textMuted)),
          ],
        ),
      ),
    );
  }
}

class _MoreTile extends StatelessWidget {
  const _MoreTile({required this.label, required this.loading, required this.onTap});

  final String label;
  final bool loading;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => SizedBox(
        width: _cardWidth,
        height: _cardWidth * 1.5,
        child: Material(
          color: Palette.surface,
          borderRadius: BorderRadius.circular(10),
          child: InkWell(
            borderRadius: BorderRadius.circular(10),
            onTap: loading ? null : onTap,
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                loading
                    ? const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.chevron_right, size: 32, color: Palette.accent),
                const SizedBox(height: 6),
                Text(label, style: const TextStyle(fontSize: 13, color: Palette.textMuted)),
              ],
            ),
          ),
        ),
      );
}

// ---- The simulcast calendar ---------------------------------------------------------------------

/// The episodes that air in a week, a day at a time, in this phone's time.
class _ScheduleSection extends StatefulWidget {
  const _ScheduleSection({required this.discover});

  final _Discover discover;

  @override
  State<_ScheduleSection> createState() => _ScheduleSectionState();
}

class _ScheduleSectionState extends State<_ScheduleSection> {
  int _week = 0;
  String? _picked;
  late Future<(String?, String?, List<DiscoverDay>)> _schedule = _load();

  Future<(String?, String?, List<DiscoverDay>)> _load() async {
    final data = await widget.discover.api.get('/anime/schedule', query: {'week': '$_week', 'tz': _timeZone()}) as Map<String, dynamic>;
    final days = (data['days'] as List? ?? []).whereType<Map<String, dynamic>>().map(DiscoverDay.fromJson).toList();
    return (data['week_start'] as String?, data['week_end'] as String?, days);
  }

  void _goTo(int week) => setState(() {
        _week = week;
        _picked = null;
        _schedule = _load();
      });

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<(String?, String?, List<DiscoverDay>)>(
      future: _schedule,
      builder: (context, snapshot) {
        final data = snapshot.data;
        final loading = snapshot.connectionState != ConnectionState.done;
        final range = data == null ? null : _range(data.$1, data.$2);
        final heading = _Heading(
          'Calendario',
          subtitle: range,
          trailing: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              IconButton(
                tooltip: 'Semana anterior',
                onPressed: _week <= -8 ? null : () => _goTo(_week - 1),
                icon: const Icon(Icons.chevron_left),
              ),
              if (_week != 0) TextButton(onPressed: () => _goTo(0), child: const Text('Hoy')),
              IconButton(
                tooltip: 'Semana siguiente',
                onPressed: _week >= 8 ? null : () => _goTo(_week + 1),
                icon: const Icon(Icons.chevron_right),
              ),
            ],
          ),
        );
        if (snapshot.hasError && !loading) {
          return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [heading, _RetryLine(onRetry: () => _goTo(_week))]);
        }
        if (data == null || data.$3.isEmpty) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [heading, const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))],
          );
        }
        final days = data.$3;
        final today = _dayKey(DateTime.now());
        final shown = days.where((day) => day.date == _picked).firstOrNull ??
            days.where((day) => day.date == today).firstOrNull ??
            days.where((day) => day.episodes.isNotEmpty).firstOrNull ??
            days.first;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            heading,
            SizedBox(
              height: 74,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16),
                itemCount: days.length,
                separatorBuilder: (_, _) => const SizedBox(width: 8),
                itemBuilder: (context, index) {
                  final day = days[index];
                  return _DayTile(
                    day: day,
                    selected: day.date == shown.date,
                    today: day.date == today,
                    onTap: () => setState(() => _picked = day.date),
                  );
                },
              ),
            ),
            const SizedBox(height: 8),
            AnimatedOpacity(
              opacity: loading ? 0.5 : 1,
              duration: const Duration(milliseconds: 150),
              child: shown.episodes.isEmpty
                  ? const Padding(
                      padding: EdgeInsets.symmetric(horizontal: 16, vertical: 20),
                      child: Text('Ningún episodio este día.', style: TextStyle(color: Palette.textMuted)),
                    )
                  : Column(
                      children: [
                        for (final item in shown.episodes) _ScheduleRow(item: item, discover: widget.discover),
                      ],
                    ),
            ),
          ],
        );
      },
    );
  }
}

class _DayTile extends StatelessWidget {
  const _DayTile({required this.day, required this.selected, required this.today, required this.onTap});

  final DiscoverDay day;
  final bool selected;
  final bool today;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final date = _parseDay(day.date);
    final ink = selected ? Palette.onAccent : Palette.text;
    return Material(
      color: selected ? Palette.accent : Palette.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(10),
        side: BorderSide(color: selected ? Palette.accent : (today ? Palette.accentInk : Palette.line)),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: SizedBox(
          width: 54,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(
                date == null ? '' : _weekdays[date.weekday - 1].toUpperCase(),
                style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: 0.8, color: selected ? ink : Palette.textMuted),
              ),
              Text(
                date == null ? day.date : '${date.day}',
                style: TextStyle(fontFamily: Fonts.display, fontSize: 20, fontWeight: FontWeight.w700, color: ink, height: 1.2),
              ),
              Text(
                '${day.episodes.length} ep.',
                style: TextStyle(fontSize: 10, color: selected ? ink : Palette.textMuted),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ScheduleRow extends StatelessWidget {
  const _ScheduleRow({required this.item, required this.discover});

  final DiscoverItem item;
  final _Discover discover;

  @override
  Widget build(BuildContext context) {
    final hit = item.hit;
    final owned = discover.owned.containsKey(hit.animeId);
    return InkWell(
      onTap: () => discover.open(item),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        child: Row(
          children: [
            SizedBox(
              width: 50,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    item.airsAt == null ? '—' : _time(item.airsAt!),
                    style: TextStyle(
                      fontFamily: Fonts.display,
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: item.aired ? Palette.textMuted : Palette.accentInk,
                    ),
                  ),
                  if (item.aired) const Text('emitido', style: TextStyle(fontSize: 10, color: Palette.textMuted)),
                ],
              ),
            ),
            ClipRRect(
              borderRadius: BorderRadius.circular(6),
              child: SizedBox(width: 48, height: 68, child: NetImage(discover.api.image(hit.cover), icon: Icons.movie_outlined)),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(hit.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500)),
                  const SizedBox(height: 2),
                  Text(
                    _dot([if (item.episode != null) 'Episodio ${item.episode}', _format(hit.format)]),
                    style: const TextStyle(fontSize: 12, color: Palette.textMuted),
                  ),
                  if (owned) ...[const SizedBox(height: 4), const StatusChip('En la biblioteca', color: Palette.success)],
                ],
              ),
            ),
            const Icon(Icons.chevron_right, color: Palette.textMuted),
          ],
        ),
      ),
    );
  }
}

// ---- A title's sheet ----------------------------------------------------------------------------

enum _SheetAction { download, library }

/// What reanime says of a title, with what to do with it: download it to the server, or open it
/// in the library when it is there already.
class _TitleSheet extends StatelessWidget {
  const _TitleSheet({required this.item, required this.api, this.owned});

  final DiscoverItem item;
  final Api api;
  final AnimeSeriesCard? owned;

  @override
  Widget build(BuildContext context) {
    final hit = item.hit;
    final card = owned;
    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.85),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Flexible(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(10),
                        child: SizedBox(width: 104, height: 156, child: NetImage(api.image(hit.cover), icon: Icons.movie_outlined)),
                      ),
                      const SizedBox(width: 16),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(hit.title, style: const TextStyle(fontFamily: Fonts.display, fontSize: 20, fontWeight: FontWeight.w700, height: 1.15)),
                            if (hit.nativeTitle != null)
                              Padding(
                                padding: const EdgeInsets.only(top: 4),
                                child: Text(hit.nativeTitle!, style: const TextStyle(fontSize: 13, color: Palette.textMuted)),
                              ),
                            const SizedBox(height: 8),
                            Text(
                              _dot([hit.year?.toString(), _format(hit.format), _episodes(hit), _status(hit.status)]),
                              style: const TextStyle(fontSize: 13, color: Palette.textMuted),
                            ),
                            if (hit.score != null)
                              Padding(
                                padding: const EdgeInsets.only(top: 6),
                                child: Row(children: [
                                  const Icon(Icons.star_rounded, size: 18, color: Palette.accent),
                                  const SizedBox(width: 4),
                                  Text('${hit.score} %', style: const TextStyle(fontWeight: FontWeight.w600)),
                                ]),
                              ),
                            if (card != null) ...[
                              const SizedBox(height: 8),
                              StatusChip('En la biblioteca · ${card.episodeCount} ep.', color: Palette.success),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ),
                  if (hit.nextEpisode != null && hit.nextEpisodeAt != null) ...[
                    const SizedBox(height: 16),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                      decoration: BoxDecoration(color: Palette.accentSoft, borderRadius: BorderRadius.circular(10)),
                      child: Row(children: [
                        const Icon(Icons.schedule, size: 18, color: Palette.accentInk),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Episodio ${hit.nextEpisode}: ${_dayTime(hit.nextEpisodeAt!)}',
                            style: const TextStyle(color: Palette.accentInk, fontWeight: FontWeight.w500),
                          ),
                        ),
                      ]),
                    ),
                  ],
                  if (hit.genres.isNotEmpty) ...[
                    const SizedBox(height: 14),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        for (final genre in hit.genres)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                            decoration: BoxDecoration(border: Border.all(color: Palette.line), borderRadius: BorderRadius.circular(99)),
                            child: Text(genre, style: const TextStyle(fontSize: 12)),
                          ),
                      ],
                    ),
                  ],
                  if (hit.description != null && hit.description!.trim().isNotEmpty) ...[
                    const SizedBox(height: 14),
                    Text(hit.description!.trim(), style: const TextStyle(fontSize: 14, height: 1.45, color: Palette.text)),
                  ],
                ],
              ),
            ),
          ),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
              child: card != null
                  ? FilledButton.icon(
                      onPressed: () => Navigator.pop(context, _SheetAction.library),
                      icon: const Icon(Icons.video_library),
                      label: const Text('Abrir en la biblioteca'),
                      style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                    )
                  : FilledButton.icon(
                      onPressed: () => Navigator.pop(context, _SheetAction.download),
                      icon: const Icon(Icons.download),
                      label: const Text('Descargar en el servidor'),
                      style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

// ---- Pieces -------------------------------------------------------------------------------------

class _Heading extends StatelessWidget {
  const _Heading(this.text, {this.subtitle, this.trailing});

  final String text;
  final String? subtitle;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 24, 8, 10),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(text, style: const TextStyle(fontFamily: Fonts.display, fontSize: 19, fontWeight: FontWeight.w700)),
                  if (subtitle != null) Text(subtitle!, style: const TextStyle(fontSize: 12, color: Palette.textMuted)),
                ],
              ),
            ),
            ?trailing,
          ],
        ),
      );
}

/// A cover with what goes on it: a badge on top, and a mark when the title is in the library.
class _Poster extends StatelessWidget {
  const _Poster({required this.url, required this.owned, this.badge});

  final String? url;
  final bool owned;
  final String? badge;

  @override
  Widget build(BuildContext context) => ClipRRect(
        borderRadius: BorderRadius.circular(10),
        child: Stack(
          fit: StackFit.expand,
          children: [
            NetImage(url, icon: Icons.movie_outlined),
            if (badge != null)
              Positioned(
                left: 6,
                top: 6,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(color: Palette.accent, borderRadius: BorderRadius.circular(4)),
                  child: Text(badge!, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Palette.onAccent)),
                ),
              ),
            if (owned)
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                child: Container(
                  padding: const EdgeInsets.symmetric(vertical: 3),
                  color: Palette.bg.withValues(alpha: 0.82),
                  child: const Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.check_circle, size: 12, color: Palette.success),
                      SizedBox(width: 4),
                      Text('En la biblioteca', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: Palette.success)),
                    ],
                  ),
                ),
              ),
          ],
        ),
      );
}

class _Rail extends StatelessWidget {
  const _Rail({required this.height, required this.children});

  final double height;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => SizedBox(
        height: height,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 16),
          itemCount: children.length,
          separatorBuilder: (_, _) => const SizedBox(width: 12),
          itemBuilder: (_, index) => Align(alignment: Alignment.topLeft, child: children[index]),
        ),
      );
}

/// Blank posters while the real ones come.
class _PlaceholderRail extends StatelessWidget {
  const _PlaceholderRail({required this.width, required this.height});

  final double width;
  final double height;

  @override
  Widget build(BuildContext context) => _Rail(
        height: height,
        children: [
          for (var index = 0; index < 5; index++)
            Container(
              width: width,
              height: _cardWidth * 1.5,
              decoration: BoxDecoration(color: Palette.surface, borderRadius: BorderRadius.circular(10)),
            ),
        ],
      );
}

class _RetryLine extends StatelessWidget {
  const _RetryLine({required this.onRetry});

  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        child: Row(
          children: [
            const Icon(Icons.cloud_off_outlined, size: 18, color: Palette.textMuted),
            const SizedBox(width: 8),
            const Expanded(child: Text('reanime no respondió', style: TextStyle(color: Palette.textMuted))),
            TextButton(onPressed: onRetry, child: const Text('Reintentar')),
          ],
        ),
      );
}

// ---- Words and dates ----------------------------------------------------------------------------

const _weekdays = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const _months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];

String _dot(List<String?> parts) => parts.whereType<String>().where((part) => part.isNotEmpty).join(' · ');

String _two(int value) => value.toString().padLeft(2, '0');

String _time(DateTime value) => '${_two(value.hour)}:${_two(value.minute)}';

/// `vie 20, 18:30`; `hoy, 18:30` and `mañana, 18:30` when it is that close.
String _dayTime(DateTime value) {
  final now = DateTime.now();
  final days = DateTime(value.year, value.month, value.day).difference(DateTime(now.year, now.month, now.day)).inDays;
  final day = switch (days) {
    0 => 'hoy',
    1 => 'mañana',
    _ => '${_weekdays[value.weekday - 1]} ${value.day} ${_months[value.month - 1]}',
  };
  return '$day, ${_time(value)}';
}

/// `hace 5 min`, `hace 3 h`, `hace 2 d`.
String? _ago(DateTime? value) {
  if (value == null) return null;
  final passed = DateTime.now().difference(value);
  if (passed.inMinutes < 1) return 'ahora';
  if (passed.inMinutes < 60) return 'hace ${passed.inMinutes} min';
  if (passed.inHours < 24) return 'hace ${passed.inHours} h';
  return 'hace ${passed.inDays} d';
}

String _dayKey(DateTime value) => '${value.year}-${_two(value.month)}-${_two(value.day)}';

DateTime? _parseDay(String value) {
  final parts = value.split('-').map(int.tryParse).toList();
  if (parts.length != 3 || parts.contains(null)) return null;
  return DateTime(parts[0]!, parts[1]!, parts[2]!);
}

/// `15 – 21 dic`, or `29 dic – 4 ene` across months.
String? _range(String? start, String? end) {
  final from = start == null ? null : _parseDay(start);
  final to = end == null ? null : _parseDay(end);
  if (from == null || to == null) return null;
  if (from.month == to.month) return '${from.day} – ${to.day} ${_months[to.month - 1]}';
  return '${from.day} ${_months[from.month - 1]} – ${to.day} ${_months[to.month - 1]}';
}

/// The phone's time zone for the schedule, which wants an IANA name. Dart only knows the offset,
/// so a whole-hour offset goes as `Etc/GMT±N` (whose sign is the other way round); else UTC.
String _timeZone() {
  final offset = DateTime.now().timeZoneOffset;
  if (offset.inMinutes % 60 != 0 || offset.inHours == 0) return 'UTC';
  final hours = offset.inHours;
  return 'Etc/GMT${hours > 0 ? '-' : '+'}${hours.abs()}';
}

String? _format(String? value) => switch (value?.toUpperCase()) {
      null => null,
      'TV' => 'TV',
      'TV_SHORT' => 'TV corto',
      'MOVIE' => 'Película',
      'SPECIAL' => 'Especial',
      'MUSIC' => 'Música',
      final other => other,
    };

String? _status(String? value) => switch (value?.toUpperCase().replaceAll(RegExp('[^A-Z]'), '')) {
      'RELEASING' => 'En emisión',
      'FINISHED' => 'Finalizado',
      'NOTYETRELEASED' => 'Próximamente',
      'CANCELLED' => 'Cancelado',
      'HIATUS' => 'En pausa',
      _ => null,
    };

String? _episodes(AnimeHit hit) => hit.episodes == null ? null : '${hit.episodes} ep.';

String? _score(AnimeHit hit) => hit.score == null ? null : '★ ${hit.score} %';
