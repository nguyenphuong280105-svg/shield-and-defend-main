import 'package:flutter/material.dart';

import '../core/theme/app_colors.dart';
import 'audit_log_screen.dart';
import 'defend_ekyc_screen.dart';
import 'home_screen.dart';
import 'shield_screen.dart';

class MainNavigation extends StatefulWidget {
  const MainNavigation({super.key});

  @override
  State<MainNavigation> createState() => _MainNavigationState();
}

class _MainNavigationState extends State<MainNavigation> {
  int _index = 0;
  final Set<int> _visited = <int>{0};

  void _select(int index) {
    setState(() {
      _index = index;
      _visited.add(index);
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: IndexedStack(
        index: _index,
        children: <Widget>[
          HomeScreen(onNavigate: _select),
          _visited.contains(1) ? const ShieldScreen() : const SizedBox.shrink(),
          _visited.contains(2)
              ? DefendEkycScreen(isActive: _index == 2)
              : const SizedBox.shrink(),
          _visited.contains(3)
              ? const AuditLogScreen()
              : const SizedBox.shrink(),
        ],
      ),
      bottomNavigationBar: Container(
        decoration: const BoxDecoration(
          border: Border(top: BorderSide(color: AppColors.borderSubtle)),
        ),
        child: BottomNavigationBar(
          currentIndex: _index,
          onTap: _select,
          items: const <BottomNavigationBarItem>[
            BottomNavigationBarItem(
              icon: Icon(Icons.security_outlined),
              activeIcon: Icon(Icons.security_rounded),
              label: 'Tổng quan',
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.auto_awesome_outlined),
              activeIcon: Icon(Icons.auto_awesome_rounded),
              label: 'Shield',
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.face_retouching_natural_outlined),
              activeIcon: Icon(Icons.face_retouching_natural_rounded),
              label: 'Danh tính',
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.history_rounded),
              activeIcon: Icon(Icons.manage_history_rounded),
              label: 'Lịch sử',
            ),
          ],
        ),
      ),
    );
  }
}