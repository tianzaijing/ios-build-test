import { Icon } from './ui';
import type { Page } from './domain';

export function StatsMobileNav({ page, navigate, openQuick }: { page: Page; navigate: (page: Page) => void; openQuick: () => void }) {
  return <nav className="stats-mobile-nav" aria-label="主要导航">
    <button aria-label="礼簿" className={page === 'books' ? 'active' : ''} aria-current={page === 'books' ? 'page' : undefined} onClick={() => navigate('books')}><Icon name="BookHeart" size={21}/><small>礼簿</small></button>
    <button aria-label="统计" className={page === 'stats' ? 'active' : ''} aria-current={page === 'stats' ? 'page' : undefined} onClick={() => navigate('stats')}><Icon name="ChartNoAxesCombined" size={21}/><small>统计</small></button>
    <button className="stats-mobile-add" aria-label="快速记一笔" onClick={openQuick}><Icon name="Plus" size={25}/><small>新增</small></button>
    <button aria-label="联系人" className={page === 'contacts' ? 'active' : ''} aria-current={page === 'contacts' ? 'page' : undefined} onClick={() => navigate('contacts')}><Icon name="Users" size={21}/><small>联系人</small></button>
    <button aria-label="我的" className={page === 'mine' || page === 'family' || page === 'settings' ? 'active' : ''} aria-current={page === 'mine' || page === 'family' || page === 'settings' ? 'page' : undefined} onClick={() => navigate('mine')}><Icon name="UserRound" size={21}/><small>我的</small></button>
  </nav>;
}
