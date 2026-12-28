import 'package:flutter/material.dart';

import '../core/theme/app_colors.dart';
import '../core/theme/app_theme.dart';
import '../models/audit_log_item.dart';
import '../services/audit_store.dart';
import '../widgets/responsive_page.dart';
import '../widgets/status_badge.dart';
import '../widgets/surface_card.dart';
import 'verification_result_screen.dart';

class AttackGraphScreen extends StatefulWidget {
  const AttackGraphScreen({super.key});

  @override
  State<AttackGraphScreen> createState() => _AttackGraphScreenState();
}

class _AttackGraphScreenState extends State<AttackGraphScreen> {
  String _selectedId = 'device_a';

  static const List<_GraphNode> _nodes = <_GraphNode>[
    _GraphNode(
      id: 'device_a',
      title: 'Thiết bị A',
      subtitle: 'iPhone 14 · 3 tài khoản',
      kind: 'Thiết bị trung tâm',
      position: Offset(0.46, 0.54),
      tone: AppColors.statusDanger,
      icon: Icons.smartphone_rounded,
      relatedAccounts: 'user_0523, user_0417, user_0782',
      suspiciousCount: 5,
      lastSeen: '16/05/2026 14:57',
      riskNote: 'Phát hiện chèn luồng Virtual Camera trên nhiều tài khoản.',
      isHub: true,
    ),
    _GraphNode(
      id: 'user_0523',
      title: 'Tài khoản 01',
      subtitle: 'user_0523',
      kind: 'Tài khoản rủi ro cao',
      position: Offset(0.50, 0.16),
      tone: AppColors.secondaryAccent,
      icon: Icons.person_outline_rounded,
      relatedAccounts: 'Thiết bị A (iPhone 14)',
      suspiciousCount: 3,
      lastSeen: '16/05/2026 14:57',
      riskNote: 'eKYC thất bại do lệch khẩu hình A/V và virtual camera.',
    ),
    _GraphNode(
      id: 'user_0417',
      title: 'Tài khoản 02',
      subtitle: 'user_0417',
      kind: 'Tài khoản nghi ngờ',
      position: Offset(0.18, 0.44),
      tone: AppColors.primaryAccent,
      icon: Icons.person_outline_rounded,
      relatedAccounts: 'Thiết bị A, Thiết bị C',
      suspiciousCount: 2,
      lastSeen: '16/05/2026 11:20',
      riskNote: 'Tải lên ảnh chân dung nghi vấn Deepfake Face Swap.',
    ),
    _GraphNode(
      id: 'user_0782',
      title: 'Tài khoản 03',
      subtitle: 'user_0782',
      kind: 'Tài khoản liên kết',
      position: Offset(0.24, 0.80),
      tone: AppColors.statusWarning,
      icon: Icons.person_outline_rounded,
      relatedAccounts: 'Thiết bị A, Thiết bị B',
      suspiciousCount: 1,
      lastSeen: '15/05/2026 19:10',
      riskNote: 'Replay video trong khung giờ cao điểm.',
    ),
    _GraphNode(
      id: 'device_b',
      title: 'Thiết bị B',
      subtitle: 'Android 13',
      kind: 'Thiết bị liên đới',
      position: Offset(0.80, 0.34),
      tone: AppColors.statusSuccess,
      icon: Icons.android_rounded,
      relatedAccounts: 'user_0523, user_0031',
      suspiciousCount: 1,
      lastSeen: '16/05/2026 13:24',
      riskNote: 'Phiên xác thực phụ trùng dải IP với Thiết bị A.',
    ),
    _GraphNode(
      id: 'device_c',
      title: 'Thiết bị C',
      subtitle: 'Windows 11',
      kind: 'Thiết bị trình duyệt',
      position: Offset(0.80, 0.72),
      tone: AppColors.primaryAccent,
      icon: Icons.laptop_windows_rounded,
      relatedAccounts: 'user_0417',
      suspiciousCount: 2,
      lastSeen: '16/05/2026 10:05',
      riskNote: 'Phát hiện tải ảnh chỉnh sửa từ trình duyệt desktop.',
    ),
  ];

  static const List<({String from, String to, bool highRisk})> _edges =
      <({String from, String to, bool highRisk})>[
    (from: 'device_a', to: 'user_0523', highRisk: true),
    (from: 'device_a', to: 'user_0417', highRisk: true),
    (from: 'device_a', to: 'user_0782', highRisk: true),
    (from: 'device_a', to: 'device_b', highRisk: false),
    (from: 'device_a', to: 'device_c', highRisk: false),
    (from: 'device_b', to: 'user_0523', highRisk: false),
  ];

  _GraphNode get _selectedNode => _nodes.firstWhere(
        (_GraphNode node) => node.id == _selectedId,
        orElse: () => _nodes.first,
      );

  void _openLinkedEvent() {
    final List<AuditLogItem> items = AuditStore.instance.items;
    AuditLogItem? target;
    for (final AuditLogItem item in items) {
      if (item.verification != null || item.imageCheck != null) {
        target = item;
        break;
      }
    }
    if (target == null) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(
            content: Text('Chưa có sự kiện eKYC/ảnh nào để xem chi tiết.'),
          ),
        );
      return;
    }

    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext context) => VerificationResultScreen(
          verification: target!.verification,
          imageCheck: target.imageCheck,
          shield: target.shield,
          auditItem: target,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final _GraphNode selected = _selectedNode;

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: ResponsiveCenter(
          maxWidth: 1120,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(20, 18, 20, 32),
            children: <Widget>[
              Row(
                children: <Widget>[
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(
                          'Mạng lưới tấn công',
                          style: Theme.of(context).textTheme.headlineSmall,
                        ),
                        const SizedBox(height: 4),
                        const Text(
                          'Liên kết các sự kiện dựa trên tài khoản, thiết bị và phiên xác thực.',
                          style: TextStyle(color: AppColors.textSecondary),
                        ),
                      ],
                    ),
                  ),
                  const StatusBadge(
                    label: 'DEMO',
                    tone: StatusTone.warning,
                    icon: Icons.science_outlined,
                  ),
                ],
              ),
              const SizedBox(height: 18),
              LayoutBuilder(
                builder: (BuildContext context, BoxConstraints constraints) {
                  if (constraints.maxWidth >= 860) {
                    return Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Expanded(flex: 7, child: _buildGraphCanvas()),
                        const SizedBox(width: 16),
                        Expanded(flex: 4, child: _buildDetailPanel(selected)),
                      ],
                    );
                  }
                  return Column(
                    children: <Widget>[
                      _buildGraphCanvas(),
                      const SizedBox(height: 14),
                      _buildDetailPanel(selected),
                    ],
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildGraphCanvas() {
    return SurfaceCard(
      padding: const EdgeInsets.all(16),
      borderColor: AppColors.primaryAccent.withValues(alpha: 0.25),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              const Expanded(
                child: Text(
                  'Đồ thị truy vết thiết bị – tài khoản',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
                ),
              ),
              Text(
                'Bấm vào nút để xem chi tiết',
                style: TextStyle(
                  fontSize: 11,
                  color: AppColors.textMuted.withValues(alpha: 0.9),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          SizedBox(
            height: 360,
            width: double.infinity,
            child: LayoutBuilder(
              builder: (BuildContext context, BoxConstraints constraints) {
                final Size area = Size(
                  constraints.maxWidth,
                  constraints.maxHeight,
                );
                return Container(
                  decoration: BoxDecoration(
                    color: AppColors.backgroundPrimary.withValues(alpha: 0.72),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: AppColors.borderSubtle),
                  ),
                  child: Stack(
                    children: <Widget>[
                      Positioned.fill(
                        child: CustomPaint(
                          painter: _AttackEdgesPainter(
                            nodes: _nodes,
                            edges: _edges,
                            selectedId: _selectedId,
                          ),
                        ),
                      ),
                      for (final _GraphNode node in _nodes)
                        Positioned(
                          left: (node.position.dx * area.width - 54)
                              .clamp(6.0, area.width - 114),
                          top: (node.position.dy * area.height - 34)
                              .clamp(6.0, area.height - 74),
                          child: _GraphNodeWidget(
                            node: node,
                            selected: node.id == _selectedId,
                            onTap: () => setState(() => _selectedId = node.id),
                          ),
                        ),
                    ],
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDetailPanel(_GraphNode node) {
    return SurfaceCard(
      padding: const EdgeInsets.all(18),
      borderColor: node.tone.withValues(alpha: 0.35),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              const Expanded(
                child: Text(
                  'Chi tiết liên kết',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: AppColors.textPrimary,
                  ),
                ),
              ),
              StatusBadge(
                label: node.isHub ? 'RỦI RO CAO' : 'LIÊN KẾT',
                tone: node.isHub ? StatusTone.danger : StatusTone.info,
                compact: true,
              ),
            ],
          ),
          const SizedBox(height: 16),
          _LinkInfoTile(
            icon: node.icon,
            accent: node.tone,
            title: node.title,
            value: node.subtitle,
          ),
          const SizedBox(height: 12),
          _LinkInfoTile(
            icon: Icons.group_outlined,
            accent: AppColors.primaryAccent,
            title: 'Tài khoản / Thiết bị liên quan',
            value: node.relatedAccounts,
          ),
          const SizedBox(height: 12),
          _LinkInfoTile(
            icon: Icons.warning_amber_rounded,
            accent: AppColors.statusWarning,
            title: 'Số phiên đáng ngờ',
            value: '${node.suspiciousCount} phiên (Demo)',
          ),
          const SizedBox(height: 12),
          _LinkInfoTile(
            icon: Icons.schedule_rounded,
            accent: AppColors.secondaryAccent,
            title: 'Thời gian gần nhất',
            value: node.lastSeen,
          ),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(11),
            decoration: BoxDecoration(
              color: AppColors.backgroundPrimary.withValues(alpha: 0.6),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppColors.borderSubtle),
            ),
            child: Text(
              node.riskNote,
              style: const TextStyle(
                fontSize: 11.5,
                height: 1.45,
                color: AppColors.textSecondary,
              ),
            ),
          ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: _openLinkedEvent,
            style: FilledButton.styleFrom(
              backgroundColor: AppColors.secondaryAccent,
              foregroundColor: AppColors.textPrimary,
            ),
            child: const Text('Xem chi tiết sự kiện'),
          ),
        ],
      ),
    );
  }
}

class _GraphNode {
  const _GraphNode({
    required this.id,
    required this.title,
    required this.subtitle,
    required this.kind,
    required this.position,
    required this.tone,
    required this.icon,
    required this.relatedAccounts,
    required this.suspiciousCount,
    required this.lastSeen,
    required this.riskNote,
    this.isHub = false,
  });

  final String id;
  final String title;
  final String subtitle;
  final String kind;
  final Offset position;
  final Color tone;
  final IconData icon;
  final String relatedAccounts;
  final int suspiciousCount;
  final String lastSeen;
  final String riskNote;
  final bool isHub;
}

class _GraphNodeWidget extends StatelessWidget {
  const _GraphNodeWidget({
    required this.node,
    required this.selected,
    required this.onTap,
  });

  final _GraphNode node;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: SizedBox(
        width: 108,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            AnimatedContainer(
              duration: const Duration(milliseconds: 180),
              width: node.isHub ? 48 : 40,
              height: node.isHub ? 48 : 40,
              decoration: BoxDecoration(
                color: node.tone.withValues(alpha: selected ? 0.28 : 0.16),
                shape: BoxShape.circle,
                border: Border.all(
                  color: selected ? Colors.white : node.tone,
                  width: selected ? 2.2 : 1.5,
                ),
                boxShadow: <BoxShadow>[
                  if (node.isHub || selected)
                    BoxShadow(
                      color: node.tone.withValues(alpha: 0.45),
                      blurRadius: 16,
                    ),
                ],
              ),
              child: Icon(node.icon, color: node.tone, size: node.isHub ? 23 : 19),
            ),
            const SizedBox(height: 4),
            Text(
              node.title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w700,
                color: AppColors.textPrimary,
              ),
            ),
            Text(
              node.subtitle,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: AppTheme.mono(fontSize: 9.5, color: AppColors.textMuted),
            ),
          ],
        ),
      ),
    );
  }
}

class _AttackEdgesPainter extends CustomPainter {
  const _AttackEdgesPainter({
    required this.nodes,
    required this.edges,
    required this.selectedId,
  });

  final List<_GraphNode> nodes;
  final List<({String from, String to, bool highRisk})> edges;
  final String selectedId;

  @override
  void paint(Canvas canvas, Size size) {
    final Map<String, Offset> centers = <String, Offset>{
      for (final _GraphNode n in nodes)
        n.id: Offset(
          (n.position.dx * size.width).clamp(50.0, size.width - 50.0),
          (n.position.dy * size.height - 8).clamp(32.0, size.height - 42.0),
        ),
    };

    for (final ({String from, String to, bool highRisk}) edge in edges) {
      final Offset? a = centers[edge.from];
      final Offset? b = centers[edge.to];
      if (a == null || b == null) {
        continue;
      }
      final bool highlighted = edge.from == selectedId || edge.to == selectedId;
      final Color color = edge.highRisk
          ? AppColors.statusDanger
          : AppColors.primaryAccent;
      canvas.drawLine(
        a,
        b,
        Paint()
          ..color = color.withValues(alpha: highlighted ? 0.85 : 0.35)
          ..strokeWidth = highlighted ? 2.4 : 1.4,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _AttackEdgesPainter oldDelegate) =>
      oldDelegate.selectedId != selectedId;
}

class _LinkInfoTile extends StatelessWidget {
  const _LinkInfoTile({
    required this.icon,
    required this.accent,
    required this.title,
    required this.value,
  });

  final IconData icon;
  final Color accent;
  final String title;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Container(
          width: 32,
          height: 32,
          decoration: BoxDecoration(
            color: accent.withValues(alpha: 0.14),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Icon(icon, size: 16, color: accent),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                title,
                style: const TextStyle(fontSize: 11, color: AppColors.textMuted),
              ),
              const SizedBox(height: 2),
              Text(
                value,
                style: const TextStyle(
                  fontSize: 12.5,
                  fontWeight: FontWeight.w600,
                  color: AppColors.textPrimary,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
