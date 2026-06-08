export type Role = 'user' | 'admin' | 'system';

export const isAdmin = (role: Role): boolean => role === 'admin' || role === 'system';
export const isSystem = (role: Role): boolean => role === 'system';
