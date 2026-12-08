/**
 * Centralized Role-Based Access Control (RBAC) helpers for Zentiq POS.
 */

const ADMIN_ROLES = new Set([
  'ADMIN',
  'CLIENT_ADMIN',
  'TENANT_SUPER_ADMIN',
  'PLATFORM_ADMIN',
]);

const MANAGER_OR_ADMIN_ROLES = new Set([
  ...ADMIN_ROLES,
  'MANAGER',
]);

export function isAdminRole(role?: string | null): boolean {
  if (!role) return false;
  return ADMIN_ROLES.has(String(role).trim().toUpperCase());
}

export function isManagerOrAdminRole(role?: string | null): boolean {
  if (!role) return false;
  return MANAGER_OR_ADMIN_ROLES.has(String(role).trim().toUpperCase());
}
