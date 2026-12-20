import 'package:flutter/material.dart';

import '../theme.dart';

/// The pieces of the phone layout (after Crunchyroll, chosen on 2026-12-19): section headings,
/// thin progress bars, round buttons over pictures, and the sheet of actions that takes the place
/// of rows of buttons.

/// A section's title in the display face, with what may sit under or beside it.
class Heading extends StatelessWidget {
  const Heading(this.text, {super.key, this.subtitle, this.trailing, this.padding = const EdgeInsets.fromLTRB(16, 24, 8, 10)});

  final String text;
  final String? subtitle;
  final Widget? trailing;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) => Padding(
        padding: padding,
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

/// How much was seen or downloaded, as a thin cyan line over a faint track.
class ThinBar extends StatelessWidget {
  const ThinBar(this.value, {super.key, this.height = 3, this.color = Palette.accent, this.radius = 0});

  final double value;
  final double height;
  final Color color;
  final double radius;

  @override
  Widget build(BuildContext context) => ClipRRect(
        borderRadius: BorderRadius.circular(radius),
        child: SizedBox(
          height: height,
          child: Stack(
            fit: StackFit.expand,
            children: [
              ColoredBox(color: Palette.text.withValues(alpha: 0.16)),
              FractionallySizedBox(
                alignment: Alignment.centerLeft,
                widthFactor: value.clamp(0.0, 1.0),
                child: ColoredBox(color: color),
              ),
            ],
          ),
        ),
      );
}

/// A round button of 44 px, dark and see-through, to sit over a picture.
class RoundIconButton extends StatelessWidget {
  const RoundIconButton({super.key, required this.icon, required this.tooltip, this.onPressed});

  final IconData icon;
  final String tooltip;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => IconButton(
        tooltip: tooltip,
        onPressed: onPressed,
        style: IconButton.styleFrom(backgroundColor: Palette.bg.withValues(alpha: 0.55), fixedSize: const Size(44, 44)),
        icon: Icon(icon, color: Palette.text),
      );
}

/// A small label on a picture: `2 nuevos`, `Ep 5`.
class Badge2 extends StatelessWidget {
  const Badge2(this.text, {super.key, this.color = Palette.accent, this.ink = Palette.onAccent});

  final String text;
  final Color color;
  final Color ink;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
        decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(99)),
        child: Text(text, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: ink)),
      );
}

/// One action of a sheet. `danger` paints it red and asks nothing: the caller confirms if needed.
class SheetAction {
  const SheetAction({required this.icon, required this.label, required this.onTap, this.detail, this.danger = false, this.color});

  final IconData icon;
  final String label;
  final String? detail;
  final VoidCallback onTap;
  final bool danger;
  final Color? color;
}

/// The actions of something, in a sheet from the bottom: what a row of buttons used to show.
/// `header` goes above them (a title, a cover). Nothing happens when `actions` is empty.
Future<void> showActions(BuildContext context, {required List<SheetAction> actions, Widget? header, String? title}) async {
  if (actions.isEmpty) return;
  final chosen = await showModalBottomSheet<SheetAction>(
    context: context,
    showDragHandle: true,
    backgroundColor: Palette.surface,
    builder: (context) => SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ?header,
            if (title != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
                child: Text(title, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontFamily: Fonts.display, fontSize: 18, fontWeight: FontWeight.w700)),
              ),
            for (final action in actions)
              ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 20),
                leading: Icon(action.icon, color: action.danger ? Palette.danger : (action.color ?? Palette.text)),
                title: Text(action.label, style: TextStyle(color: action.danger ? Palette.danger : (action.color ?? Palette.text))),
                subtitle: action.detail == null ? null : Text(action.detail!, style: const TextStyle(fontSize: 12, color: Palette.textMuted)),
                onTap: () => Navigator.pop(context, action),
              ),
          ],
        ),
      ),
    ),
  );
  chosen?.onTap();
}

/// reanime's (AniList's) status of a series, in Spanish: `Releasing`, `NOT_YET_RELEASED`…
String? statusLabel(String? value) => switch (value?.toUpperCase().replaceAll(RegExp('[^A-Z]'), '')) {
      'RELEASING' => 'En emisión',
      'FINISHED' => 'Finalizado',
      'NOTYETRELEASED' => 'Próximamente',
      'CANCELLED' => 'Cancelado',
      'HIATUS' => 'En pausa',
      _ => null,
    };

/// `Quedan 9 min`, from the seconds still to see.
String timeLeft(int seconds) {
  if (seconds <= 0) return 'Terminado';
  final minutes = (seconds / 60).ceil();
  if (minutes < 60) return 'Quedan $minutes min';
  return 'Quedan ${minutes ~/ 60} h ${minutes % 60} min';
}
