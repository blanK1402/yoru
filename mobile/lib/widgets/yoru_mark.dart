import 'package:flutter/material.dart';

import '../theme.dart';

/// Yoru's mark, as the web's `AppLogo`: a cyan crescent moon holding a play button, on the night tile.
class YoruMark extends StatelessWidget {
  const YoruMark({super.key, this.size = 32});

  final double size;

  @override
  Widget build(BuildContext context) => CustomPaint(size: Size.square(size), painter: const _MarkPainter());
}

class _MarkPainter extends CustomPainter {
  const _MarkPainter();

  @override
  void paint(Canvas canvas, Size size) {
    // Drawn on the web icon's 48×48 grid.
    canvas.scale(size.width / 48);
    final night = Paint()..color = Palette.bg;
    final cyan = Paint()..color = Palette.accent;
    canvas.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(0, 0, 48, 48), const Radius.circular(11)), night);
    final moon = Path.combine(
      PathOperation.difference,
      Path()..addOval(Rect.fromCircle(center: const Offset(23, 25), radius: 15)),
      Path()..addOval(Rect.fromCircle(center: const Offset(29, 20), radius: 12.5)),
    );
    canvas.drawPath(moon, cyan);
    final play = Path()
      ..moveTo(25.5, 14.6)
      ..lineTo(37.2, 20)
      ..lineTo(25.5, 25.4)
      ..close();
    canvas.drawPath(play, cyan..strokeJoin = StrokeJoin.round);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
