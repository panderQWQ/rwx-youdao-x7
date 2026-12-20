// SPDX-License-Identifier: MIT
import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:openfalcon_flutter/openfalcon_flutter.dart';

void main() {
  runApp(const StarterFlutterStripApp());
}

class StarterFlutterStripApp extends StatelessWidget {
  const StarterFlutterStripApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Flutter 实验室',
      debugShowCheckedModeBanner: false,
      theme: OpenFalcon.buildStripTheme(seedColor: const Color(0xFF38BDF8)),
      home: const StripHomePage(),
    );
  }
}

class StripHomePage extends StatefulWidget {
  const StripHomePage({super.key});

  @override
  State<StripHomePage> createState() => _StripHomePageState();
}

class _StripHomePageState extends State<StripHomePage>
    with SingleTickerProviderStateMixin {
  late final AnimationController _pulseCtrl;
  OpenFalconDeviceInfo? _deviceInfo;
  String _errorMsg = '';
  int _counter = 0;

  @override
  void initState() {
    super.initState();
    _pulseCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1800),
    )..repeat();
    _initStateAsync();
  }

  Future<void> _initStateAsync() async {
    try {
      final info = await OpenFalcon.getDeviceInfo();
      int saved = 0;
      final counterPath = OpenFalcon.resolveUri('data://counter.txt', dirs: info.dirs);
      if (counterPath.isNotEmpty) {
        final f = File(counterPath);
        if (await f.exists()) {
          final txt = (await f.readAsString()).trim();
          saved = int.tryParse(txt) ?? 0;
        }
      }
      if (!mounted) return;
      setState(() {
        _deviceInfo = info;
        _counter = saved;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _errorMsg = e.toString();
      });
    }
  }

  Future<void> _incrementCounter() async {
    final next = _counter + 1;
    setState(() => _counter = next);
    try {
      final p = OpenFalcon.resolveUri('data://counter.txt', dirs: _deviceInfo?.dirs);
      if (p.isNotEmpty) {
        final f = File(p);
        await f.parent.create(recursive: true);
        await f.writeAsString('$next');
      }
    } catch (_) {}
  }

  @override
  void dispose() {
    _pulseCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final dpr = MediaQuery.devicePixelRatioOf(context);
    final info = _deviceInfo;

    return Scaffold(
      backgroundColor: Colors.black,
      body: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        child: Column(
          children: [
            // Header bar (height ~36spx)
            SizedBox(
              height: 34,
              child: Row(
                children: [
                  AnimatedBuilder(
                    animation: _pulseCtrl,
                    builder: (context, _) {
                      final t = _pulseCtrl.value * 2 * math.pi;
                      final glow = 0.55 + 0.45 * math.sin(t);
                      return Container(
                        width: 10,
                        height: 10,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: Color.lerp(
                            const Color(0xFF0EA5E9),
                            const Color(0xFF34D399),
                            glow,
                          ),
                        ),
                      );
                    },
                  ),
                  const SizedBox(width: 8),
                  const Text(
                    'Flutter 实验室',
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w700,
                      color: Colors.white,
                    ),
                  ),
                  const SizedBox(width: 10),
                  _Badge(
                    label:
                        '${size.width.round()}×${size.height.round()} spx  ·  dpr ${dpr.toStringAsFixed(2)}',
                    color: const Color(0xFF1E293B),
                    textColor: const Color(0xFF7DD3FC),
                  ),
                  const Spacer(),
                  _Badge(
                    label: info != null
                        ? '${info.shortModel} · 电量 ${info.batteryPercent}%'
                        : (_errorMsg.isNotEmpty ? 'RPC 异常' : '探测设备中…'),
                    color: const Color(0xFF14211D),
                    textColor: const Color(0xFF6EE7B7),
                  ),
                  const SizedBox(width: 8),
                  _CompactButton(
                    label: '退出',
                    bg: const Color(0xFF27171A),
                    fg: const Color(0xFFFCA5A5),
                    onTap: () => OpenFalcon.finish(),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 8),
            // Main split body
            Expanded(
              child: Row(
                children: [
                  // Left hardware & runtime status card
                  Expanded(
                    flex: 11,
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFF0E131A),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: const Color(0xFF1E293B)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Row(
                            children: [
                              const Text(
                                'Sidecar 运行态',
                                style: TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w600,
                                  color: Color(0xFF94A3B8),
                                ),
                              ),
                              const Spacer(),
                              Text(
                                '计数 $_counter',
                                style: const TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w700,
                                  color: Color(0xFF38BDF8),
                                ),
                              ),
                            ],
                          ),
                          Text(
                            info == null
                                ? (_errorMsg.isEmpty ? '正在读取设备参数…' : _errorMsg)
                                : '机型: ${info.deviceModel} (${info.boardId})\n'
                                  '物理屏: ${info.screenWidth}×${info.screenHeight}  握持: ${info.gripHand}  可用内存: ${(info.memAvailableKB / 1024).round()} MB',
                            maxLines: 3,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 12,
                              height: 1.38,
                              color: Color(0xFFE2E8F0),
                            ),
                          ),
                          // 60fps smooth animated bar
                          SizedBox(
                            height: 18,
                            child: AnimatedBuilder(
                              animation: _pulseCtrl,
                              builder: (context, _) {
                                return CustomPaint(
                                  painter: _WaveBarPainter(_pulseCtrl.value),
                                  size: Size.infinite,
                                );
                              },
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  // Right action panel
                  Expanded(
                    flex: 9,
                    child: Column(
                      children: [
                        Expanded(
                          child: Row(
                            children: [
                              Expanded(
                                child: _ActionTile(
                                  title: '+1 持久化计数',
                                  subtitle: '写入 data://',
                                  accent: const Color(0xFF38BDF8),
                                  onTap: _incrementCounter,
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: _ActionTile(
                                  title: '弹系统 Toast',
                                  subtitle: '宿主叠加浮层',
                                  accent: const Color(0xFF34D399),
                                  onTap: () => OpenFalcon.showToast(
                                    'Flutter Sidecar 正常 · 计数=$_counter',
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 8),
                        Expanded(
                          child: Row(
                            children: [
                              Expanded(
                                child: _ActionTile(
                                  title: '输入法 / 扫描测试',
                                  subtitle: '二级页面与 IME',
                                  accent: const Color(0xFFA78BFA),
                                  onTap: () {
                                    Navigator.of(context).push(
                                      MaterialPageRoute<void>(
                                        builder: (_) => const ImeScanTestPage(),
                                      ),
                                    );
                                  },
                                ),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: _ActionTile(
                                  title: '切换左右手',
                                  subtitle: '当前 ${info?.gripHand ?? "right"}',
                                  accent: const Color(0xFFFBBF24),
                                  onTap: () async {
                                    final next = (info?.gripHand == 'left')
                                        ? 'right'
                                        : 'left';
                                    await OpenFalcon.setGripHand(next);
                                    await _initStateAsync();
                                  },
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class ImeScanTestPage extends StatefulWidget {
  const ImeScanTestPage({super.key});

  @override
  State<ImeScanTestPage> createState() => _ImeScanTestPageState();
}

class _ImeScanTestPageState extends State<ImeScanTestPage> {
  final TextEditingController _ctrl = TextEditingController();
  StreamSubscription<OpenFalconAidEvent>? _aidSub;
  String _lastAid = '等待笔尖扫描或语音输入事件…';

  @override
  void initState() {
    super.initState();
    _aidSub = OpenFalcon.onAidEvent.listen((ev) {
      if (!mounted) return;
      setState(() {
        _lastAid = '[${ev.type}] ${ev.data}';
      });
    });
  }

  @override
  void dispose() {
    _aidSub?.cancel();
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SizedBox(
              height: 34,
              child: Row(
                children: [
                  _CompactButton(
                    label: '< 返回',
                    bg: const Color(0xFF1E293B),
                    fg: Colors.white,
                    onTap: () => Navigator.of(context).maybePop(),
                  ),
                  const SizedBox(width: 10),
                  const Text(
                    '系统 IME / 笔尖扫描桥接测试',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                      color: Colors.white,
                    ),
                  ),
                  const Spacer(),
                  _Badge(
                    label: '点击输入框唤起宿主拼音/扫描/语音键盘',
                    color: const Color(0xFF1E1B2E),
                    textColor: const Color(0xFFC4B5FD),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _ctrl,
              onChanged: (_) => setState(() {}),
              style: const TextStyle(color: Colors.white, fontSize: 15),
              decoration: InputDecoration(
                hintText: '点击这里测试中文输入法、笔尖扫描上屏或语音输入…',
                hintStyle: const TextStyle(color: Color(0xFF64748B), fontSize: 13),
                filled: true,
                fillColor: const Color(0xFF0F172A),
                contentPadding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(10),
                  borderSide: const BorderSide(color: Color(0xFF334155)),
                ),
                focusedBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(10),
                  borderSide: const BorderSide(color: Color(0xFF38BDF8), width: 1.5),
                ),
              ),
            ),
            const SizedBox(height: 10),
            Expanded(
              child: Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: const Color(0xFF0B0F15),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFF1E293B)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '当前输入内容: ${_ctrl.text.isEmpty ? "(空)" : _ctrl.text}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: Color(0xFF7DD3FC),
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      _lastAid,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        color: Color(0xFF94A3B8),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Badge extends StatelessWidget {
  final String label;
  final Color color;
  final Color textColor;

  const _Badge({
    required this.label,
    required this.color,
    required this.textColor,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: textColor,
        ),
      ),
    );
  }
}

class _CompactButton extends StatelessWidget {
  final String label;
  final Color bg;
  final Color fg;
  final VoidCallback onTap;

  const _CompactButton({
    required this.label,
    required this.bg,
    required this.fg,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(8),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w600,
            color: fg,
          ),
        ),
      ),
    );
  }
}

class _ActionTile extends StatelessWidget {
  final String title;
  final String subtitle;
  final Color accent;
  final VoidCallback onTap;

  const _ActionTile({
    required this.title,
    required this.subtitle,
    required this.accent,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: const Color(0xFF111827),
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: accent.withValues(alpha: 0.35)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(
                title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: accent,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontSize: 11,
                  color: Color(0xFF94A3B8),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _WaveBarPainter extends CustomPainter {
  final double phase;
  _WaveBarPainter(this.phase);

  @override
  void paint(Canvas canvas, Size size) {
    final bgPaint = Paint()
      ..color = const Color(0xFF1E293B)
      ..style = PaintingStyle.fill;
    canvas.drawRRect(
      RRect.fromRectAndRadius(Offset.zero & size, const Radius.circular(6)),
      bgPaint,
    );

    final wavePaint = Paint()
      ..color = const Color(0xFF38BDF8)
      ..strokeWidth = 2.0
      ..style = PaintingStyle.stroke;

    final path = Path();
    const int steps = 48;
    for (int i = 0; i <= steps; i++) {
      final t = i / steps;
      final x = t * size.width;
      final y = size.height * 0.5 +
          math.sin((t * 4.0 + phase) * 2.0 * math.pi) * (size.height * 0.30);
      if (i == 0) {
        path.moveTo(x, y);
      } else {
        path.lineTo(x, y);
      }
    }
    canvas.drawPath(path, wavePaint);
  }

  @override
  bool shouldRepaint(covariant _WaveBarPainter oldDelegate) =>
      oldDelegate.phase != phase;
}
