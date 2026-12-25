import 'package:flutter/material.dart';

class NavItem {
  const NavItem(this.label, this.path, this.icon);
  final String label;
  final String path;
  final IconData icon;
}

/// Side menu on desktop (Flutter web on Windows). Order matches the design spec.
const desktopNav = <NavItem>[
  NavItem('Home', '/home', Icons.home_outlined),
  NavItem('Dashboard', '/dashboard', Icons.insights_outlined),
  NavItem('Counter (POS)', '/pos', Icons.point_of_sale_outlined),
  NavItem('Online orders', '/orders', Icons.shopping_bag_outlined),
  NavItem('Products', '/products', Icons.inventory_2_outlined),
  NavItem('Inventory', '/inventory', Icons.warehouse_outlined),
  NavItem('Purchases', '/purchases', Icons.local_shipping_outlined),
  NavItem('Promos', '/promos', Icons.sell_outlined),
  NavItem('Returns', '/returns', Icons.assignment_return_outlined),
  NavItem('Khata', '/khata', Icons.menu_book_outlined),
  NavItem('Reports', '/reports', Icons.bar_chart_outlined),
  NavItem('Customers', '/customers', Icons.people_outline),
  NavItem('Messages', '/messages', Icons.mail_outline),
  NavItem('Staff', '/staff', Icons.badge_outlined),
  NavItem('Audit log', '/audit', Icons.history),
  NavItem('Settings', '/settings', Icons.settings_outlined),
];

/// Bottom navigation on phones: the five daily jobs.
const phoneNav = <NavItem>[
  NavItem('Home', '/home', Icons.home_outlined),
  NavItem('Bill', '/pos', Icons.point_of_sale_outlined),
  NavItem('Stock', '/stock-check', Icons.qr_code_scanner),
  NavItem('Khata', '/khata', Icons.menu_book_outlined),
  NavItem('More', '/more', Icons.menu),
];
