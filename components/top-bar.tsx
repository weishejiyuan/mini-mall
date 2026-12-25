'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { logoutAction } from '@/app/actions/auth';

export type TopBarUser = {
  username: string;
  role: string;
};

export type TopBarProps = {
  user?: TopBarUser | null;
  cartCount?: number;
};

function CartIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 4h2l2.4 12.2a1.5 1.5 0 0 0 1.47 1.3h8.76a1.5 1.5 0 0 0 1.47-1.18L21 8H6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="9.5" cy="20" r="1.4" fill="currentColor" />
      <circle cx="17.5" cy="20" r="1.4" fill="currentColor" />
    </svg>
  );
}

export function TopBar({ user, cartCount }: TopBarProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const navItems = [
    { href: '/', label: '首页', active: pathname === '/' },
    {
      href: '/orders',
      label: '我的订单',
      active: pathname.startsWith('/orders'),
    },
    ...(user?.role === 'ADMIN'
      ? [{ href: '/admin', label: '后台管理', active: pathname.startsWith('/admin') }]
      : []),
  ];

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  return (
    <header className="buyer-top">
      <div className="buyer-top-in">
        <Link href="/" className="brand-logo" aria-label="Mini Mall 首页">
          Mini <span>Mall</span>
        </Link>

        <nav className="desktop-nav" aria-label="主导航">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={item.active ? 'active' : ''}
              aria-current={item.active ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="top-actions">
          {user ? (
            <div className="top-auth-user desktop-auth">
              <span className="top-user-name" title={user.username}>
                你好，{user.username}
              </span>
              <form action={logoutAction} style={{ display: 'flex' }}>
                <button
                  type="submit"
                  className="logout-btn"
                  data-testid="logout-button"
                >
                  退出
                </button>
              </form>
            </div>
          ) : (
            <div className="top-auth desktop-auth">
              <Link href="/login" className="top-auth-link">
                登录
              </Link>
              <Link href="/register" className="top-auth-link">
                注册
              </Link>
            </div>
          )}

          <Link href="/cart" className="cart-link" aria-label="购物车">
            <CartIcon />
            {user && cartCount !== undefined && cartCount > 0 ? (
              <span className="cart-badge" data-testid="cart-badge">{cartCount}</span>
            ) : null}
          </Link>

          <button
            type="button"
            className="mobile-menu-btn"
            aria-label="菜单"
            aria-expanded={open}
            aria-controls="mobile-nav-sheet"
            data-testid="mobile-menu-button"
            onClick={() => setOpen(true)}
          >
            菜单
          </button>
        </div>
      </div>

      {open ? (
        <div
          className="m-sheet-overlay"
          data-testid="mobile-sheet-backdrop"
          onClick={() => setOpen(false)}
        >
          <div
            className="m-sheet"
            id="mobile-nav-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="手机导航菜单"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="m-handle" />
            <div className="m-grid-2">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`m-tile ${item.active ? 'active' : ''}`}
                  aria-current={item.active ? 'page' : undefined}
                  onClick={() => setOpen(false)}
                >
                  {item.label}
                </Link>
              ))}
              <Link
                href="/cart"
                className={`m-tile ${pathname === '/cart' ? 'active' : ''}`}
                onClick={() => setOpen(false)}
              >
                购物车
              </Link>
              {user ? (
                <>
                  <div className="m-tile" title={user.username}>
                    你好，{user.username}
                  </div>
                  <form action={logoutAction} style={{ display: 'contents' }}>
                    <button
                      type="submit"
                      className="m-tile m-tile-btn"
                      data-testid="mobile-logout-button"
                    >
                      退出
                    </button>
                  </form>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="m-tile"
                    onClick={() => setOpen(false)}
                  >
                    登录
                  </Link>
                  <Link
                    href="/register"
                    className="m-tile"
                    onClick={() => setOpen(false)}
                  >
                    注册
                  </Link>
                </>
              )}
            </div>
            <div style={{ marginTop: 18, display: 'flex', justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setOpen(false)}
                data-testid="mobile-sheet-close"
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
