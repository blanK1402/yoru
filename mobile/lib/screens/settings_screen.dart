import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../api/models.dart';
import '../state/download_defaults.dart';
import '../state/session.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// Ajustes, in place of Cuenta: the account, and for administrators how the server downloads
/// (segments at once, speed) and what a new download starts with (audio, quality).
class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  AnimeSettings? _server;
  bool _serverFailed = false;
  DownloadDefaults? _defaults;

  bool get _manages => context.read<Session>().user?.isAdmin ?? false;

  @override
  void initState() {
    super.initState();
    if (_manages) {
      _loadServer();
      DownloadDefaults.load().then((value) {
        if (mounted) setState(() => _defaults = value);
      });
    }
  }

  Future<void> _loadServer() async {
    setState(() => _serverFailed = false);
    try {
      final data = await context.read<Session>().api.get('/anime/settings') as Map<String, dynamic>;
      if (mounted) setState(() => _server = AnimeSettings.fromJson(data));
    } catch (_) {
      if (mounted) setState(() => _serverFailed = true);
    }
  }

  Future<void> _saveServer(Map<String, int> change) async {
    final ok = await runAction(context, () => context.read<Session>().api.put('/anime/settings', change), done: 'Guardado');
    if (ok) await _loadServer();
  }

  Future<void> _pickThreads() async {
    final value = await showModalBottomSheet<int>(
      context: context,
      showDragHandle: true,
      backgroundColor: Palette.surface,
      builder: (_) => _ThreadsSheet(value: _server!.threads),
    );
    if (value != null && value != _server!.threads) await _saveServer({'threads': value});
  }

  Future<void> _pickSpeed() async {
    final value = await showModalBottomSheet<int>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      backgroundColor: Palette.surface,
      builder: (_) => _SpeedSheet(value: _server!.speedLimit),
    );
    if (value != null && value != _server!.speedLimit) await _saveServer({'speed_limit': value});
  }

  Future<void> _pickDefault<T>(String title, List<(T, String)> options, T current, Future<void> Function(T value) save) async {
    final value = await showModalBottomSheet<T>(
      context: context,
      showDragHandle: true,
      backgroundColor: Palette.surface,
      builder: (context) => SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
              child: Text(title, style: const TextStyle(fontFamily: Fonts.display, fontSize: 18, fontWeight: FontWeight.w700)),
            ),
            RadioGroup<T>(
              groupValue: current,
              onChanged: (value) => Navigator.pop(context, value),
              child: Column(children: [
                for (final (option, label) in options) RadioListTile<T>(value: option, title: Text(label)),
              ]),
            ),
            const SizedBox(height: 8),
          ],
        ),
      ),
    );
    if (value == null) return;
    await save(value);
    final defaults = await DownloadDefaults.load();
    if (mounted) setState(() => _defaults = defaults);
  }

  @override
  Widget build(BuildContext context) {
    final session = context.watch<Session>();
    final user = session.user!;
    final server = _server;
    final defaults = _defaults;
    return Scaffold(
      appBar: AppBar(title: const Text('Ajustes')),
      body: RefreshIndicator(
        onRefresh: _manages ? _loadServer : () async {},
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
          children: [
            Panel(
              child: Row(
                children: [
                  ClipOval(child: SizedBox(width: 56, height: 56, child: NetImage(session.api.image(user.avatar), icon: Icons.person))),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(user.name, style: const TextStyle(fontFamily: Fonts.display, fontSize: 20, fontWeight: FontWeight.w700)),
                        const SizedBox(height: 4),
                        StatusChip(user.role.label, color: user.isAdmin ? Palette.accent : Palette.textMuted),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            if (_manages) ...[
              const _Group('Descargas en el servidor'),
              _Card(children: [
                if (_serverFailed)
                  ListTile(
                    leading: const Icon(Icons.cloud_off_outlined, color: Palette.textMuted),
                    title: const Text('No se pudieron leer'),
                    trailing: TextButton(onPressed: _loadServer, child: const Text('Reintentar')),
                  )
                else ...[
                  _Setting(
                    icon: Icons.layers_outlined,
                    title: 'Segmentos a la vez',
                    detail: 'Desde el siguiente episodio',
                    value: server == null ? '—' : '${server.threads}',
                    onTap: server == null ? null : _pickThreads,
                  ),
                  _Setting(
                    icon: Icons.speed,
                    title: 'Velocidad máxima',
                    detail: 'Se aplica al momento',
                    value: server == null ? '—' : speedLabel(server.speedLimit),
                    onTap: server == null ? null : _pickSpeed,
                  ),
                ],
              ]),
              const _Group('Al descargar un anime'),
              _Card(children: [
                _Setting(
                  icon: Icons.translate,
                  title: 'Audio',
                  value: defaults == null ? '—' : audioLabel(defaults.audio),
                  onTap: defaults == null
                      ? null
                      : () => _pickDefault<String>('Audio', [for (final a in DownloadDefaults.audios) (a, audioLabel(a))], defaults.audio, DownloadDefaults.saveAudio),
                ),
                _Setting(
                  icon: Icons.high_quality_outlined,
                  title: 'Calidad',
                  value: defaults == null ? '—' : qualityLabel(defaults.quality),
                  onTap: defaults == null
                      ? null
                      : () => _pickDefault<String>(
                          'Calidad', [for (final q in DownloadDefaults.qualities) (q, qualityLabel(q))], defaults.quality, DownloadDefaults.saveQuality),
                ),
              ]),
              const Padding(
                padding: EdgeInsets.fromLTRB(4, 8, 4, 0),
                child: Text('Lo que elige la hoja de descarga al abrirse; ahí se puede cambiar para cada anime.',
                    style: TextStyle(fontSize: 12, color: Palette.textMuted)),
              ),
            ],
            const _Group('Conexión'),
            _Card(children: [
              _Setting(icon: Icons.dns_outlined, title: 'Servidor', detail: session.server),
              if (user.isAdmin)
                const _Setting(icon: Icons.computer, title: 'Usuarios y ajustes del servidor', detail: 'Se gestionan desde la web en el PC'),
            ]),
            const SizedBox(height: 24),
            OutlinedButton.icon(
              onPressed: () async {
                if (await confirm(context, 'Cerrar sesión', action: 'Salir')) await session.signOut();
              },
              style: OutlinedButton.styleFrom(
                foregroundColor: Palette.danger,
                minimumSize: const Size.fromHeight(48),
                side: const BorderSide(color: Palette.line),
              ),
              icon: const Icon(Icons.logout),
              label: const Text('Cerrar sesión'),
            ),
          ],
        ),
      ),
    );
  }
}

String speedLabel(int kbps) {
  if (kbps <= 0) return 'Sin límite';
  if (kbps >= 1024 && kbps % 1024 == 0) return '${kbps ~/ 1024} MB/s';
  return '$kbps KB/s';
}

/// A small heading over a group of settings.
class _Group extends StatelessWidget {
  const _Group(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(4, 24, 4, 8),
        child: Text(text.toUpperCase(),
            style: const TextStyle(fontFamily: Fonts.display, fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 1.2, color: Palette.accentInk)),
      );
}

class _Card extends StatelessWidget {
  const _Card({required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Material(
        color: Palette.surface,
        borderRadius: BorderRadius.circular(14),
        clipBehavior: Clip.antiAlias,
        child: Column(children: [
          for (var i = 0; i < children.length; i++) ...[
            if (i > 0) const Divider(indent: 56, height: 1),
            children[i],
          ],
        ]),
      );
}

class _Setting extends StatelessWidget {
  const _Setting({required this.icon, required this.title, this.detail, this.value, this.onTap});

  final IconData icon;
  final String title;
  final String? detail;
  final String? value;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => ListTile(
        onTap: onTap,
        leading: Icon(icon, color: Palette.textMuted),
        title: Text(title),
        subtitle: detail == null ? null : Text(detail!, style: const TextStyle(fontSize: 12, color: Palette.textMuted)),
        trailing: value == null
            ? null
            : Row(mainAxisSize: MainAxisSize.min, children: [
                Text(value!, style: const TextStyle(fontWeight: FontWeight.w600, color: Palette.accentInk)),
                if (onTap != null) const Icon(Icons.chevron_right, color: Palette.textMuted),
              ]),
      );
}

/// Segments at once, 1 to 32, with a slider.
class _ThreadsSheet extends StatefulWidget {
  const _ThreadsSheet({required this.value});

  final int value;

  @override
  State<_ThreadsSheet> createState() => _ThreadsSheetState();
}

class _ThreadsSheetState extends State<_ThreadsSheet> {
  late double _value = widget.value.clamp(1, 32).toDouble();

  @override
  Widget build(BuildContext context) => SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text('Segmentos a la vez', style: TextStyle(fontFamily: Fonts.display, fontSize: 18, fontWeight: FontWeight.w700)),
              const SizedBox(height: 4),
              const Text('Más segmentos bajan antes cada episodio, pero cargan más la red. Se aplica desde el siguiente episodio.',
                  style: TextStyle(fontSize: 13, color: Palette.textMuted)),
              const SizedBox(height: 16),
              Center(
                child: Text('${_value.round()}', style: const TextStyle(fontFamily: Fonts.display, fontSize: 44, fontWeight: FontWeight.w700, color: Palette.accent)),
              ),
              Slider(value: _value, min: 1, max: 32, divisions: 31, label: '${_value.round()}', onChanged: (value) => setState(() => _value = value)),
              const SizedBox(height: 8),
              FilledButton(
                onPressed: () => Navigator.pop(context, _value.round()),
                style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                child: const Text('Guardar'),
              ),
            ],
          ),
        ),
      );
}

/// The speed limit: a few usual values, or one typed in KB/s.
class _SpeedSheet extends StatefulWidget {
  const _SpeedSheet({required this.value});

  final int value;

  @override
  State<_SpeedSheet> createState() => _SpeedSheetState();
}

class _SpeedSheetState extends State<_SpeedSheet> {
  static const _presets = [0, 512, 1024, 2048, 5120, 10240];
  late int _value = widget.value;
  late final _custom = TextEditingController(text: _presets.contains(widget.value) ? '' : '${widget.value}');

  @override
  void dispose() {
    _custom.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => SafeArea(
        top: false,
        child: Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, 16 + MediaQuery.viewInsetsOf(context).bottom),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text('Velocidad máxima', style: TextStyle(fontFamily: Fonts.display, fontSize: 18, fontWeight: FontWeight.w700)),
              const SizedBox(height: 4),
              const Text('Lo más que baja el servidor. Se aplica al momento.', style: TextStyle(fontSize: 13, color: Palette.textMuted)),
              const SizedBox(height: 16),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final preset in _presets)
                    ChoiceChip(
                      label: Text(speedLabel(preset)),
                      selected: _value == preset && _custom.text.isEmpty,
                      showCheckmark: false,
                      onSelected: (_) => setState(() {
                        _value = preset;
                        _custom.clear();
                      }),
                    ),
                ],
              ),
              const SizedBox(height: 16),
              TextField(
                controller: _custom,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(labelText: 'Otra, en KB/s', suffixText: 'KB/s'),
                onChanged: (text) => setState(() => _value = int.tryParse(text.trim()) ?? _value),
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: _value < 0 || _value > 1000000 ? null : () => Navigator.pop(context, _value),
                style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(48)),
                child: Text('Guardar · ${speedLabel(_value)}'),
              ),
            ],
          ),
        ),
      );
}
