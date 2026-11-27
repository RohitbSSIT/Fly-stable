import { describe, it, expect } from 'vitest';
import { destinationAfterLogin, homeFor, loginUrlFor, safeNextPath } from './redirect';

describe('safeNextPath', () => {
  it('accepts portal paths with a query and hash', () => {
    expect(safeNextPath('/exams')).toBe('/exams');
    expect(safeNextPath('/study?module=m1#notes')).toBe('/study?module=m1#notes');
    expect(safeNextPath('/admin')).toBe('/admin');
    expect(safeNextPath('/dashboard/psychometric/attempt/attempt-1')).toBe('/dashboard/psychometric/attempt/attempt-1');
  });

  it.each([
    ['empty', ''],
    ['missing', null],
    ['absolute URL', 'https://evil.example/dashboard'],
    ['protocol-relative URL', '//evil.example/dashboard'],
    ['backslash trick', '/\\evil.example'],
    ['encoded slashes', '/%2F%2Fevil.example'],
    ['javascript URL', 'javascript:alert(1)'],
    ['whitespace', '/dash board'],
    ['unknown page', '/settings'],
    ['public page', '/about'],
    ['login page', '/login'],
    ['admin login page', '/admin/login'],
    ['admin sub-path', '/admin/users'],
  ])('rejects %s', (_label, value) => {
    expect(safeNextPath(value)).toBeNull();
  });
});

describe('destinationAfterLogin', () => {
  it('sends each role to its home without a usable next', () => {
    expect(destinationAfterLogin('student')).toBe('/dashboard');
    expect(destinationAfterLogin('admin')).toBe('/admin');
    expect(destinationAfterLogin('student', '//evil.example')).toBe('/dashboard');
    expect(homeFor('admin')).toBe('/admin');
  });

  it('honours next when the role can open it', () => {
    expect(destinationAfterLogin('student', '/exams?subject=nav')).toBe('/exams?subject=nav');
    expect(destinationAfterLogin('admin', '/study')).toBe('/study');
    expect(destinationAfterLogin('admin', '/admin')).toBe('/admin');
    expect(destinationAfterLogin('super_admin', '/admin/notifications')).toBe('/admin/notifications');
    expect(destinationAfterLogin('sub_admin', '/admin/rentals/rental-id')).toBe('/admin/rentals/rental-id');
    expect(destinationAfterLogin('sub_admin', '/admin/subscriptions/subscription-id')).toBe('/admin/subscriptions/subscription-id');
  });

  it('never sends a role to a page reserved for the other role', () => {
    expect(destinationAfterLogin('student', '/admin')).toBe('/dashboard');
    expect(destinationAfterLogin('student', '/admin/notifications')).toBe('/dashboard');
    expect(destinationAfterLogin('admin', '/dashboard')).toBe('/admin');
    expect(destinationAfterLogin('admin', '/dashboard/psychometric/history')).toBe('/admin');
    expect(destinationAfterLogin('student', '/dashboard/psychometric/history')).toBe('/dashboard/psychometric/history');
    expect(destinationAfterLogin('student', '/dashboard/referrals')).toBe('/dashboard/referrals');
    expect(destinationAfterLogin('admin', '/dashboard/referrals')).toBe('/admin');
  });
});

describe('loginUrlFor', () => {
  it('uses the admin login page for the admin panel', () => {
    expect(loginUrlFor('/admin')).toBe('/admin/login?next=%2Fadmin');
    expect(loginUrlFor('/admin/notifications')).toBe('/admin/login?next=%2Fadmin%2Fnotifications');
  });

  it('uses the student login page for other portal pages', () => {
    expect(loginUrlFor('/study?module=m1')).toBe('/login?next=%2Fstudy%3Fmodule%3Dm1');
    expect(loginUrlFor('/dashboard/psychometric')).toBe('/login?next=%2Fdashboard%2Fpsychometric');
    expect(loginUrlFor('/dashboard/referrals')).toBe('/login?next=%2Fdashboard%2Freferrals');
  });

  it('drops a next that is not a portal page', () => {
    expect(loginUrlFor('/somewhere')).toBe('/login');
  });
});
